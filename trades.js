/* Reads a sheet of trades that a person took in their own backtest, and finds each trade in the price data.
   read(file) returns [{ name, rows, unread, cols }]: one list per sheet, with times still as written in the file.
   place(list, set, opts) returns the trades of one symbol in the shape the engine uses, plus `flags` for what had to be worked out. */
(function (G) {
  const { toUtc, lastAtOrBefore, pipOf, TF } = G.Core;
  const empty = x => x == null || String(x).trim() === '';
  const num = x => { if (typeof x === 'number') return x; if (empty(x)) return NaN; const s = String(x).replace(/[−–]/g, '-').replace(/[$%\s]|pips?|r$/gi, ''); return s === '' ? NaN : Number(/^-?\d+,\d+$/.test(s) && !/^-?\d{1,3},\d{3}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '')); };

  // What each column holds, by its heading. The first rule that fits wins.
  const COLS = [
    ['', /link|url|screenshot|image|^be\b|^(sn|no|#|id|s\.n\.?|day|month|year|session|volume|lots?|size|balance|commission|swap|risk ?(%|amount)?)$/],
    ['slPips', /(\bsl\b|stop).*pip|pips?.*(\bsl\b|stop)/], ['tpPips', /(\btp\b|target|take).*pip|pips?.*(\btp\b|target)/],
    ['exitAt', /(exit|clos|\bend\b|\bout\b).*(time|date)|(time|date).*(exit|clos|\bend\b|\bout\b)/],
    ['at', /date.*time|(entry|open|start|\bin\b).*(date|time)|(date|time).*(entry|open|start)|timestamp/],
    ['date', /^date|date$/], ['time', /time|^hour/],
    ['symbol', /^(asset|pair|symbol|instrument|market|currency|ticker)s?( pair)?$/],
    ['side', /^(bias|side|type|direction|position|action|trade|order( type)?|trade type|(buy|long) ?(\/|or|-)? ?(sell|short))$/],
    ['result', /^(results?|outcome|status|win ?(\/|or) ?loss?|w\/l)$/],
    ['sl', /^(initial |original )?(s\/?l|stop([ -]?loss)?)( price| level)?$/], ['tp', /^(initial |max |original )?(t\/?p|take[ -]?profit|target)( ?1)?( price| level)?$/],
    ['exit', /^(exit|clos(e|ing)|out)( price| level)?$/], ['entry', /^(entry|open|in)( price| level)?$|^price$/],
    ['r', /^(r|rr|r:r|r\/r|rrr|r[ -]?multiple|risk ?(:|\/|to)? ?reward( ratio)?)$/], ['pl', /^(p ?(\/|&|n)? ?l|pnl|profit|net|gain)\b/],
    ['strat', /^(strategy|setup|model)$/], ['remarks', /^(remarks?|notes?|comments?|reason)$/]
  ];
  const zoneIn = s => /\bny\b|new ?york/i.test(s) ? 'ny' : /\b(utc|gmt)\b/i.test(s) ? 'utc' : /london/i.test(s) ? 'Europe/London' : /nepal|npt|kathmandu/i.test(s) ? 'Asia/Kathmandu' : /broker|server/i.test(s) ? 'broker' : '';
  function columns(row) {
    const c = {}; let zone = '';
    row.forEach((h, i) => {
      const s = String(h ?? '').toLowerCase().replace(/[._\n]+/g, ' ').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/ *\/ */g, '/').replace(/\s+/g, ' ').trim(); if (!s || s.length > 40) return;
      let k = COLS.find(q => q[1].test(s))?.[0]; if (!k) return;
      if (k === 'side' && c.side != null && /^position$/i.test(String(row[c.side]).trim())) delete c.side; // there, Position is a number and Type says buy or sell
      if (c[k] != null) k = k === 'time' ? 'exitAt' : k === 'entry' ? 'exit' : ''; // a MetaTrader report has Time and Price twice, for the entry and the exit
      if (!k || c[k] != null) return; c[k] = i; if (/^(time|at|date)$/.test(k)) zone ||= zoneIn(String(h));
    });
    return { c, zone };
  }

  const PAIR = /(XAU|XAG|EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY|BTC|ETH)[\/_\- ]?(USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD)/, SHORT = { EU: 'EURUSD', GU: 'GBPUSD', GJ: 'GBPJPY', UJ: 'USDJPY', EJ: 'EURJPY', AU: 'AUDUSD', NU: 'NZDUSD', UC: 'USDCAD', EG: 'EURGBP', XAU: 'XAUUSD', GOLD: 'XAUUSD', SILVER: 'XAGUSD' };
  const symbolIn = s => { s = String(s ?? '').trim().toUpperCase(); const m = PAIR.exec(s); return m ? m[1] + m[2] : SHORT[s] || ''; };
  const symbolOf = s => symbolIn(s) || String(s ?? '').trim().toUpperCase().replace(/[^A-Z0-9.]/g, '');

  const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), DAY = 'sun mon tue wed thu fri sat'.split(' ');
  // Whole days since 1970 plus, when the cell also names one, the second of the day.
  function dateOf(x, order) {
    if (empty(x)) return null;
    if (typeof x === 'number') return x > 20000 && x < 80000 ? { day: Math.floor(x + 1e-9) - 25569, sec: x % 1 > 1e-6 ? Math.round(x % 1 * 1440) * 60 : null } : null;
    const s = String(x).trim(), w = /([a-z]{3})[a-z]*\.?[\s\-\/,]*(\d{1,2})(?:st|nd|rd|th)?[\s\-\/,]+(\d{4}|\d{2}\b)|(\d{1,2})(?:st|nd|rd|th)?[\s\-\/,]+([a-z]{3})[a-z]*\.?[\s\-\/,]+(\d{4}|\d{2}\b)/ig;
    for (const m of s.matchAll(w)) { const mo = MON.indexOf((m[1] || m[5]).toLowerCase()); if (mo < 0) continue; let y = +(m[3] || m[6]); if (y < 100) y += 2000; return { day: Date.UTC(y, mo, +(m[2] || m[4])) / 864e5, sec: clockOf(s.slice(m.index + m[0].length)) }; }
    if (/^\d+(\.\d+)?$/.test(s)) { const n = +s; if (n > 20000 && n < 80000) return dateOf(n); }
    const p = G.PriceFiles.parseDate(s, order); if (!p) return null;
    const day = Math.floor(p[0] / 86400), sec = p[0] - day * 86400; return { day, sec: /\d:\d\d|\d{6}/.test(s.slice(8)) ? sec : null, exact: p[1] };
  }
  // Second of the day. 4.28 means 04:28 and 11.3 means 11:30; `share` says that the column holds shares of a day, the way Excel keeps times.
  function clockOf(x, share) {
    if (empty(x)) return null;
    if (typeof x === 'number' || /^\s*0?\.\d+\s*$/.test(x) && share) { const n = +x; if (share && n < 1) return Math.round(n * 1440) * 60; x = String(+n.toFixed(2)).replace(/\.(\d)$/, '.$10'); }
    const m = /(?:^|[^\d:.])(\d{1,2})(?:\s*[:.]\s*(\d{1,2}))?(?::\d{2})?\s*(am|pm)?(?![\d:])/i.exec(' ' + x); if (!m || m[2] == null && !m[3] && !/^\s*\d{1,2}\s*$/.test(x)) return null;
    let H = +m[1]; const M = m[2] == null ? 0 : m[2].length === 1 ? +m[2] * 10 : +m[2]; if (m[3]) H = H % 12 + (/pm/i.test(m[3]) ? 12 : 0);
    return H < 24 && M < 60 ? H * 3600 + M * 60 : null;
  }
  const sideOf = x => /\b(buy|long|bull(ish)?)\b/i.test(x) ? 'BUY' : /\b(sell|short|bear(ish)?)\b/i.test(x) ? 'SELL' : /^\s*b\s*$/i.test(x) ? 'BUY' : /^\s*s\s*$/i.test(x) ? 'SELL' : '';
  const resultOf = x => /\bbe\b|break/i.test(x) ? 'BE' : /\btp|\bwin|\bwon|profit|target/i.test(x) ? 'TP' : /\bsl|loss|\blos|stop/i.test(x) ? 'SL' : '';
  const rrOf = x => { const m = /^\s*1\s*[:\/]\s*(\d+(\.\d+)?)/.exec(x) || /^\s*(\d+(?:\.\d+)?)\s*:\s*1\s*$/.exec(x); return m ? +m[1] : num(x); };

  function table(rows, name) {
    let best = null; rows.slice(0, 40).forEach((r, i) => { const { c, zone } = columns(r), n = Object.keys(c).length; if ((c.date != null || c.at != null || c.time != null) && n >= 3 && n > (best?.n || 0)) best = { c, zone, i, n }; });
    if (!best) return null;
    if (best.c.at == null && best.c.date == null) { best.c.at = best.c.time; delete best.c.time; } // one column may hold both
    const { c, i: hi } = best, body = rows.slice(hi + 1).filter(r => ['entry', 'side', 'result', 'pl', 'exit', 'sl', 'at', 'time'].some(k => c[k] != null && !empty(r[c[k]]))), cell = (r, k) => c[k] == null ? undefined : r[c[k]];
    // 04/06/2024: a part above 12 settles which one is the month, then the weekday column, then the day comes first.
    const dc = c.at ?? c.date, vote = { dmy: 0, mdy: 0 }, dayCol = rows[hi].findIndex(h => /^\s*day\s*$/i.test(h)); let order = '';
    for (const r of body) { const m = /^\s*(\d{1,2})[.\-\/](\d{1,2})[.\-\/]\d{2,4}/.exec(r[dc] ?? ''); if (!m) continue; if (+m[1] > 12) order = 'dmy'; else if (+m[2] > 12) order = 'mdy'; if (order) break; const w = DAY.indexOf(String(r[dayCol] ?? '').trim().slice(0, 3).toLowerCase()); if (w >= 0) for (const o of ['dmy', 'mdy']) if (((dateOf(r[dc], o)?.day ?? 0) + 4) % 7 === w) vote[o]++; }
    order ||= vote.mdy > vote.dmy ? 'mdy' : 'dmy';
    const shares = k => body.map(r => cell(r, k)).filter(x => typeof x === 'number').every(x => x < 1), tShare = shares('time'), xShare = shares('exitAt');
    let title = ''; for (const r of rows.slice(0, hi)) for (const x of r) title ||= symbolIn(x); title ||= symbolIn(name);
    const out = [], bad = []; let last = null;
    for (const r of body) {
      const line = rows.indexOf(r) + 1, raw = cell(r, 'at') ?? cell(r, 'date'), d = dateOf(raw, order) || (c.at != null && c.date != null ? dateOf(cell(r, 'date'), order) : null), day = d ? d.day : empty(raw) || c.at != null && c.date == null ? last : null;
      if (d) last = d.day; if (day == null) { bad.push(line); continue; }
      const two = String(cell(r, 'time') ?? '').split(/\s*(?:-|–|to)\s*(?=\d)/), tm = clockOf(typeof cell(r, 'time') === 'number' ? cell(r, 'time') : two[0], tShare), sec = tm ?? d?.sec ?? clockOf(cell(r, 'at'), true);
      const xr = cell(r, 'exitAt') ?? two[1], xd = dateOf(xr, order), xs = xd ? xd.sec : clockOf(xr, xShare); let x = xs == null ? null : (xd ? xd.day : day) * 86400 + xs; if (x != null && !xd && sec != null && xs < sec) x += 86400;
      const q = { line, day, sec, x, exact: !!d?.exact && tm == null, sym: symbolOf(cell(r, 'symbol')) || title, side: sideOf(cell(r, 'side') ?? ''), res: resultOf(cell(r, 'result') ?? ''), note: [cell(r, 'strat'), cell(r, 'remarks')].map(x => String(x ?? '').trim()).filter(Boolean).join(': ') };
      for (const k of ['entry', 'sl', 'tp', 'exit', 'slPips', 'tpPips', 'pl']) { const v = num(cell(r, k)); if (isFinite(v) && (v || k === 'pl')) q[k] = v; } const rr = rrOf(cell(r, 'r') ?? ''); if (isFinite(rr)) q.r = rr;
      // "7" under SL is a distance in pips, not a price
      if (q.entry) for (const k of ['sl', 'tp']) if (q[k] && Math.abs(q[k] / q.entry - 1) > 0.3) { q[k + 'Pips'] ??= Math.abs(q[k]); delete q[k]; }
      if (!q.entry) for (const k of ['sl', 'tp']) if (q[k] && Number.isInteger(q[k]) && q[k] < 500) { q[k + 'Pips'] ??= q[k]; delete q[k]; }
      const to = q.sl ?? q.tp; if (!q.side && q.entry && to) q.side = (q.sl != null ? q.sl < q.entry : q.tp > q.entry) ? 'BUY' : 'SELL';
      if (!q.side) { bad.push(line); continue; } out.push(q);
    }
    return { name, zone: best.zone, rows: out, bad, cols: Object.keys(c) };
  }

  async function read(file) {
    const sheets = await G.PriceFiles.sheets(file), base = file.name.replace(/\.[^.]+$/, ''), lists = sheets.map(s => table(s.rows, s.name)).filter(t => t?.rows.length);
    for (const l of lists) l.name = lists.length > 1 ? `${base}, ${l.name}` : base;
    if (!lists.length) throw new Error('No trades were found. The sheet needs a heading row with at least a date, a time and Buy or Sell.');
    return lists;
  }

  // Bars from the written time to the end of that chart candle, and the first of them that trades at the entry price.
  const SPAN = 900;
  function touch(b, t, span, price, tol) { let i = lastAtOrBefore(b.t, t); if (i < 0 || b.t[i] + 60 <= t && i + 1 < b.t.length && b.t[i + 1] < t + span) i++; for (; i < b.t.length && b.t[i] < t + span; i++) if (b.l[i] - tol <= price && b.h[i] + tol >= price) return i; return -1; }

  function place(list, set, o) {
    const b = set.bars, n = b.t.length, pip = pipOf(set.symbol, b.c[0]), sym = symbolOf(set.symbol), span = Math.max(SPAN, TF[set.tf]), tol = 0.5 * pip;
    const mine = list.rows.filter(q => !q.sym || sym.startsWith(q.sym) || q.sym.startsWith(sym)), other = {}; for (const q of list.rows) if (!mine.includes(q)) other[q.sym] = (other[q.sym] || 0) + 1;
    // The time zone: as chosen, else the one in which the entries match the prices, else the one the heading names, else New York.
    const test = mine.filter(q => q.entry && q.sec != null && !q.exact), fit = z => test.filter(q => touch(b, toUtc(q.day * 86400 + q.sec, z), span, q.entry, tol) >= 0).length;
    let zone = o.zone && o.zone !== 'auto' ? o.zone : '', hits = null;
    if (!zone) { zone = list.zone || 'ny'; hits = fit(zone); if (test.length >= 3) for (const z of ['ny', 'utc', 'Europe/London', 'Asia/Kathmandu', 'broker', ...(o.also ? [o.also] : [])]) { const k = fit(z); if (k > hits + (z === zone ? 0 : test.length * 0.15)) { zone = z; hits = k; } } } else hits = fit(zone);
    const losses = mine.filter(q => q.res === 'SL' && q.pl).map(q => Math.abs(q.pl)).sort((x, y) => x - y), unit = losses.length ? losses[losses.length >> 1] : mine.every(q => q.pl == null || Math.abs(q.pl) < 30) ? 1 : 0;
    const trades = [], out = []; // out: rows outside the data
    for (const q of mine) {
      const d = q.side === 'BUY' ? 1 : -1, flags = [], t = q.exact ? q.day * 86400 + q.sec : toUtc(q.day * 86400 + (q.sec ?? 0), zone);
      let i; if (t < b.t[0] - 86400 || t > b.t[n - 1]) { out.push(q.line); continue; }
      if (q.sec == null) { i = q.entry ? touch(b, t, 86400, q.entry, tol) : -1; if (i < 0) { out.push(q.line); continue; } flags.push('No entry time: first touch of the entry price that day'); }
      else { i = q.entry ? touch(b, t, span, q.entry, tol) : -1; if (i < 0) { if (q.entry) flags.push('Entry price is not in this candle'); i = lastAtOrBefore(b.t, t); if (i < 0 || b.t[i] + span <= t) i++; if (i >= n) { out.push(q.line); continue; } } }
      let entry = q.entry; if (!entry) { entry = b.o[i]; flags.push('No entry price: candle open used'); }
      let sl = q.sl ?? (q.slPips ? entry - d * q.slPips * pip : null), res = q.res, plR = q.pl != null && unit ? q.pl / unit : null;
      if (sl != null && (entry - sl) * d <= 0) { flags.push('Stop is on the wrong side of the entry'); sl = null; }
      const risk = sl == null ? null : (entry - sl) * d, want = Math.abs(q.r ?? (res === 'TP' || !res && plR > 0 ? plR : 0) ?? 0); let tp = q.tp ?? (q.tpPips ? entry + d * q.tpPips * pip : risk && want ? entry + d * risk * want : null);
      if (tp != null && (tp - entry) * d <= 0) { flags.push('Target is on the wrong side of the entry'); tp = null; }
      if (sl == null) flags.push('No stop'); if (tp == null) flags.push('No target');
      if (!res && plR != null && q.exit == null) res = Math.abs(plR) < 0.1 ? 'BE' : plR > 0 ? 'TP' : 'SL';

      // Where it ended: as written, else the first bar that reaches the level the result names.
      const xt = q.x == null ? null : toUtc(q.x, zone), level = q.exit ?? (res === 'TP' ? tp : res === 'SL' ? sl : res === 'BE' ? entry : null); let j = xt != null && xt >= b.t[i] ? lastAtOrBefore(b.t, xt) : -1, exit = level, how = res, first = '';
      // Another broker's prices differ a little, so a stop that is only just brushed does not contradict a target written in the file.
      const g = res === 'TP' ? tol : 0, hitS = k => sl != null && (d > 0 ? b.l[k] + g <= sl : b.h[k] - g >= sl), hitT = k => tp != null && (d > 0 ? b.h[k] >= tp : b.l[k] <= tp); let ran = false, fk = -1;
      for (let k = i + 1; k < n && (j < 0 || !first && k <= j); k++) {
        if (!first) { first = hitS(k) ? 'SL' : hitT(k) ? 'TP' : ''; if (first) fk = k; }
        if (j < 0) {
          if (level == null) { if (first) { j = k; exit = first === 'SL' ? sl : tp; how = first; } }
          else if (res === 'BE' && q.exit == null) { if (ran && b.l[k] <= entry && b.h[k] >= entry) j = k; else if (first) { j = k; flags.push(`Break even in the file, but price reaches the ${first === 'SL' ? 'stop' : 'target'} first`); } ran ||= risk ? (d > 0 ? b.h[k] - entry : entry - b.l[k]) >= risk : false; }
          else if (d * (level - entry) > 0 ? (d > 0 ? b.h[k] + tol >= level : b.l[k] - tol <= level) : (d > 0 ? b.l[k] - tol <= level : b.h[k] + tol >= level)) j = k;
        }
      }
      const clash = first && (res === 'TP' || res === 'SL') && first !== res; if (clash && q.x == null) j = fk; // the box ends where the chart ends the trade
      if (j < 0) { j = n - 1; if (sl != null && tp != null) flags.push('Price never reaches the exit in this data'); if (exit == null) { exit = b.c[j]; how ||= 'END'; } }
      else if (exit == null) exit = b.c[j];
      if (clash) flags.push(`${res} in the file, but price reaches the ${first === 'SL' ? 'stop' : 'target'} first`);
      let r = risk ? (exit - entry) * d / risk : plR ?? (how === 'SL' ? -1 : 0); if (how === 'BE' && q.exit == null) r = 0;
      if (!how) how = Math.abs(r) < 0.1 ? 'BE' : r > 0 ? 'TP' : 'SL';
      trades.push({ key: 'r' + q.line, side: q.side, d, entry, sl, tp, exit, i0: i, i1: j, t0: b.t[i], t1: b.t[j], r, result: how, remarks: q.note, flags, box: true });
    }
    trades.sort((x, y) => x.t0 - y.t0); let bal = o.balance;
    trades.forEach((t, k) => { const pnl = t.r * (o.basis === 'current' ? bal : o.balance) * o.risk / 100; bal += pnl; Object.assign(t, { n: k + 1, pnl, pct: pnl / o.balance * 100, bal }); });
    return { trades, zone, hits, tested: test.length, out, other };
  }
  G.Trades = { read, place, table };
})(globalThis);
