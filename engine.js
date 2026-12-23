/* Runs a strategy over base bars (M1 when available) and works out the statistics.
   Prices in the data are bid prices: a buy opens at bid + spread and a sell closes at bid + spread.
   With cfg.fileSpread the spread comes from each bar of the file (in points), otherwise it is fixed.
   When a bar touches both the stop and the target, the stop is taken as hit first. */
(function (G) {
  const { TF, aggregate } = G.Core;

  // Price at which a waiting limit or stop order fills inside a bar, or null.
  function fillAt(ord, o, h, l, sp) {
    const buy = ord.side === 'BUY', add = buy ? sp : 0, e = ord.entry, down = (ord.type === 'limit') === buy; // down: price has to fall to the entry
    return (down ? l + add <= e : h + add >= e) ? (down ? Math.min(e, o + add) : Math.max(e, o + add)) : null;
  }
  // Price at which an open position leaves inside a bar, or null. `first` marks the bar a waiting order filled in:
  // that bar opened before the fill, so its open is no exit price and its target cannot be trusted.
  function exitAt(pos, o, h, l, sp, first) {
    const x = pos.d > 0 ? 0 : sp, op = first ? pos.entry : o + x;
    if (pos.d > 0 ? l <= pos.sl : h + x >= pos.sl) return pos.d > 0 ? Math.min(pos.sl, op) : Math.max(pos.sl, op);
    if (!first && (pos.d > 0 ? h >= pos.tp : l + x <= pos.tp)) return pos.d > 0 ? Math.max(pos.tp, op) : Math.min(pos.tp, op);
    return null;
  }

  // Follows one order placed by hand after bar `at` closed, to the end of its life.
  // ord: { side, type, entry, sl, tp, events: [{ i, kind: 'close' | 'be' | 'cancel' }] }; an event acts at the close of bar i.
  // Returns { fi, entry, xi, exit, how, sl, ci }: bars where it filled, ended or was cancelled, or null while that has not happened.
  function follow(ord, b, at, cfg) {
    const S = cfg.fileSpread && b.s, spAt = i => S && S[i] >= 0 ? S[i] * cfg.point : cfg.spread * cfg.pip, d = ord.side === 'BUY' ? 1 : -1;
    const r = { fi: null, entry: ord.entry, xi: null, exit: null, how: null, sl: ord.sl, ci: null }, pos = { d, sl: ord.sl, tp: ord.tp, entry: ord.entry };
    if (ord.type === 'market') { r.fi = at; r.entry = pos.entry = b.c[at] + (d > 0 ? spAt(at) : 0); }
    for (let i = at; i < b.t.length; i++) {
      const sp = spAt(i);
      if (i > at) {
        let first = false;
        if (r.fi == null) { const p = fillAt(ord, b.o[i], b.h[i], b.l[i], sp); if (p != null) { r.fi = i; r.entry = pos.entry = p; first = true; } }
        if (r.fi != null) { const p = exitAt(pos, b.o[i], b.h[i], b.l[i], sp, first); if (p != null) return { ...r, xi: i, exit: p, how: 'auto' }; }
      }
      for (const e of ord.events || []) if (e.i === i) {
        if (e.kind === 'cancel' && r.fi == null) return { ...r, ci: i };
        if (e.kind === 'close' && r.fi != null) return { ...r, xi: i, exit: b.c[i] + (d > 0 ? 0 : sp), how: 'hand' };
        if (e.kind === 'be' && r.fi != null) r.sl = pos.sl = r.entry;
      }
    }
    return r;
  }

  function run(data, strat, cfg, cache = {}) {
    const b = data.bars, n = b.t.length;
    if (TF[data.tf] > TF[strat.tf]) throw new Error(`${strat.name} needs ${strat.tf} data or finer. This file has ${data.tf} bars.`);
    const tfs = [...new Set([strat.tf, ...(strat.uses || [])])].filter(t => TF[t] >= TF[data.tf]), bars = {}, last = {};
    for (const t of tfs) { bars[t] = cache[t] || (cache[t] = aggregate(b, t)); last[t] = -1; }
    const trades = [], ctx = { bars: t => bars[t], last: t => last[t], symbol: data.symbol, pip: cfg.pip, trades };
    if (strat.init) strat.init(ctx);
    const fixed = cfg.spread * cfg.pip, S = cfg.fileSpread && b.s;
    const max = strat.multi ? Infinity : 1, taken = new Set(); // multi: several trades at once, one per tag
    let bal = cfg.balance, open = [], wait = [];

    const enter = (o, i, price) => {
      const d = o.side === 'BUY' ? 1 : -1, risk = (price - o.sl) * d;
      if (!(risk > 0)) return; // price already went past the stop
      const tp = o.tp != null ? o.tp : price + d * risk * o.rr;
      if (!((tp - price) * d > 0)) return;
      if (strat.multi) taken.add(o.tag);
      open.push({ side: o.side, d, entry: price, sl: o.sl, sl0: o.sl, tp, risk, i0: i, t0: b.t[i], beAt: o.beAt, remarks: o.remarks || '', tag: o.tag, money: (cfg.basis === 'current' ? bal : cfg.balance) * cfg.risk / 100, pending: o.type && o.type !== 'market' });
    };
    const close = (pos, i, price, end) => {
      const r = (price - pos.entry) * pos.d / pos.risk, pnl = r * pos.money;
      bal += pnl;
      trades.push({ n: trades.length + 1, side: pos.side, entry: pos.entry, sl: pos.sl0, tp: pos.tp, exit: price, i0: pos.i0, i1: i, t0: pos.t0, t1: b.t[i], r, pnl, pct: pnl / cfg.balance * 100, bal, remarks: pos.remarks, tag: pos.tag, result: end ? 'END' : Math.abs(r) < 0.1 ? 'BE' : r > 0 ? 'TP' : 'SL' });
      open = open.filter(p => p !== pos);
    };

    for (let i = 0; i < n && bal > 0; i++) {
      const sp = S && S[i] >= 0 ? S[i] * cfg.point : fixed, o = b.o[i], h = b.h[i], l = b.l[i];
      if (wait.length && open.length < max) wait = wait.filter(ord => {
        const buy = ord.side === 'BUY'; if (ord.until && b.t[i] >= ord.until) return false;
        if (!ord.type || ord.type === 'market') { enter(ord, i, o + (buy ? sp : 0)); return false; }
        const p = fillAt(ord, o, h, l, sp); if (p != null) { enter(ord, i, p); return false; }
        return !(ord.cancelAt != null && (buy ? h >= ord.cancelAt : l <= ord.cancelAt));
      });
      for (const pos of open) {
        const x = pos.d > 0 ? 0 : sp, first = pos.i0 === i && pos.pending;
        const p = exitAt(pos, o, h, l, sp, first);
        if (p != null) close(pos, i, p);
        else if (!first && pos.beAt && (pos.d > 0 ? h - pos.entry : pos.entry - l - x) >= pos.beAt * pos.risk) pos.sl = pos.d > 0 ? Math.max(pos.sl, pos.entry) : Math.min(pos.sl, pos.entry);
      }
      let closed = false;
      for (const t of tfs) { const s = bars[t].i0, k = last[t] + 1; if (k + 1 < s.length && s[k + 1] === i + 1) { last[t] = k; if (t === strat.tf) closed = true; } }
      if (closed && open.length < max) {
        wait = wait.filter(ord => ord.expires == null || --ord.expires > 0);
        const next = strat.onBar(ctx);
        if (strat.multi) wait = next.filter(o => !taken.has(o.tag) && !(cfg.trendOnly && o.turned));
        else if (next) wait = [{ ...next }]; else if (next === false) wait = [];
      }
    }
    for (const pos of open) close(pos, n - 1, b.c[n - 1] + (pos.d > 0 ? 0 : fixed), true);
    return { trades, stats: stats(trades, cfg.balance), balance: cfg.balance };
  }

  function stats(tr, balance) {
    const sum = a => a.reduce((s, x) => s + x.pnl, 0), n = tr.length;
    const flat = x => x.result === 'BE', win = tr.filter(x => !flat(x) && x.pnl > 0), loss = tr.filter(x => !flat(x) && x.pnl < 0);
    const net = sum(tr), gp = tr.reduce((s, x) => s + Math.max(0, x.pnl), 0), gl = tr.reduce((s, x) => s - Math.min(0, x.pnl), 0);
    let peak = balance, dd = 0, ddPct = 0, w = 0, l = 0, mw = 0, ml = 0;
    for (const x of tr) {
      peak = Math.max(peak, x.bal); if (peak - x.bal > dd) dd = peak - x.bal; ddPct = Math.max(ddPct, (peak - x.bal) / peak * 100);
      if (flat(x)) continue; // a break-even trade neither extends nor ends a streak
      if (x.pnl > 0) { w++; l = 0; } else { l++; w = 0; }
      mw = Math.max(mw, w); ml = Math.max(ml, l);
    }
    const side = s => { const a = tr.filter(x => x.side === s); return { n: a.length, win: a.length ? a.filter(x => !flat(x) && x.pnl > 0).length / a.length * 100 : 0 }; };
    return {
      n, wins: win.length, losses: loss.length, be: tr.filter(flat).length, winRate: n ? win.length / n * 100 : 0, net, netPct: net / balance * 100,
      pf: n && gl > 0 ? gp / gl : null, exp: n ? net / n : 0, avgR: n ? tr.reduce((s, x) => s + x.r, 0) / n : null,
      avgWin: win.length ? sum(win) / win.length : 0, avgLoss: loss.length ? sum(loss) / loss.length : 0,
      maxWin: win.reduce((m, x) => Math.max(m, x.pnl), 0), maxLoss: loss.reduce((m, x) => Math.min(m, x.pnl), 0),
      dd, ddPct, mw, ml, long: side('BUY'), short: side('SELL')
    };
  }
  G.Engine = { run, stats, follow };
})(globalThis);
