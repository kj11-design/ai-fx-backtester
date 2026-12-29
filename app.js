/* The page: data choice, replay, statistics, journal and the two upload pages. */
{
  const { TF, aggregate, lastAtOrBefore, parts, pipOf, toUtc, offsetOf } = Core, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d.replace(/([^|]+)(\||$)/g, (m, p) => `<path d="${p}"${p.endsWith('h.01') ? ' stroke-width="4.5"' : ''}/>`)}</svg>`;
  const I = {
    menu: 'M4 7h16|M4 12h16|M4 17h16', back: 'M19 6l-7 6 7 6z|M12 6l-7 6 7 6z', fwd: 'M5 6l7 6-7 6z|M12 6l7 6-7 6z', play: 'M7 5l12 7-12 7z', pause: 'M8 5v14|M16 5v14',
    palette: 'M12 3a9 9 0 1 0 0 18c1.6 0 2-1 1.6-2.200-.5-1.500.4-2.800 2-2.800H18a3 3 0 0 0 3-3.200C20.700 7 17 3 12 3z|M7.5 12h.01|M12 7.5h.01|M16.5 10h.01',
    gear: 'M4 7h9|M18 7h2|M15.5 4.500v5|M4 17h2|M11 17h9|M8.500 14.500v5', end: 'M4 12h12|M11 7l5 5-5 5|M20 5v14', min: 'M6 18h12', max: 'M6 6h12v12H6z'
  };
  const TOOLS = [
    ['cursor', 'Select and move', 'M6 3l12 9-6 1-3 6z'], 0,
    ['trend', 'Trend line', 'M5 19L19 5|M4 20h.01|M20 4h.01'], ['ray', 'Ray', 'M5 19L21 3|M5 19h.01|M12 12h.01'], ['ext', 'Extended line', 'M3 21L21 3|M9 15h.01|M15 9h.01'], ['arrow', 'Arrow', 'M5 19L19 5|M11 5h8v8'], 0,
    ['hline', 'Horizontal line', 'M3 12h18|M12 12h.01'], ['hray', 'Horizontal ray', 'M6 12h15|M5 10v4'], ['vline', 'Vertical line', 'M12 3v18'], 0,
    ['rect', 'Rectangle', 'M4 7h16v10H4z'], ['channel', 'Parallel channel', 'M3 14L15 4|M9 20L21 10'], ['fib', 'Fibonacci retracement', 'M4 5h16|M4 10h16|M4 14h16|M4 19h16'], 0,
    ['long', 'Long position', 'M4 5h16v8H4z|M4 13h16v6H4z|M12 11V7|M10 8.500L12 6.500l2 2'], ['short', 'Short position', 'M4 5h16v6H4z|M4 11h16v8H4z|M12 13v4|M10 15.500l2 2 2-2'], ['measure', 'Measure price and bars', 'M4 5v14|M20 5v14|M4 12h16|M7 9l-3 3 3 3|M17 9l3 3-3 3'], 0,
    ['text', 'Text', 'M5 6V4h14v2|M12 4v16|M9 20h6'], ['brush', 'Brush', 'M4 19c4 1 5-2 7-6s4-8 8-8|M4 19h.01'], 0,
    ['ema', 'Moving averages 20 and 50', 'M3 16c4 0 5-8 9-8s5 5 9 3|M3 20c5 0 8-5 18-5'], ['vol', 'Volume', 'M6 20v-6|M10 20V8|M14 20v-9|M18 20V4'], 0,
    ['magnet', 'Snap to candle prices', 'M6 4v8a6 6 0 0 0 12 0V4|M6 8h4|M14 8h4|M10 4v8a2 2 0 0 0 4 0V4'], ['undo', 'Undo drawing', 'M8 5L4 9l4 4|M4 9h10a5 5 0 0 1 0 10h-4'], ['del', 'Delete selected drawing', 'M5 7h14|M9 7V4h6v3|M7 7l1 13h8l1-13'], ['clear', 'Remove all drawings', 'M5 5l14 14|M19 5L5 19']
  ];
  const BALANCES = [10000, 50000, 100000, 200000], TFS = Object.keys(TF);
  const ZONES = [['utc', 'UTC'], ['America/New_York', 'New York'], ['Europe/London', 'London']];
  const RENAMED = { 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Rangoon': 'Asia/Yangon', 'Europe/Kiev': 'Europe/Kyiv' };
  let world = []; try { world = [...new Set([...Intl.supportedValuesOf('timeZone').map(z => RENAMED[z] || z), 'Asia/Kathmandu'])].filter(z => z !== 'UTC' && !ZONES.some(q => q[0] === z)).sort(); } catch { world = ['Asia/Kathmandu', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Tokyo', 'Asia/Singapore', 'Australia/Sydney']; }

  const S = { sets: [], set: null, agg: {}, tf: 'M1', pos: 0, playing: 0, result: null, why: '', month: '', page: 0, docs: [], lists: Store.get('trades', []),
    zone: Store.get('zone', 'utc'), mode: Store.get('mode', 'dark'), strategy: Store.get('strategy', ''), balance: Store.get('balancePick', ''), cfg: { risk: 0.5, basis: 'start', fileSpread: true, spread: 1, ...Store.get('cfg', {}) } };
  try { offsetOf(S.zone, 0); } catch { S.zone = 'utc'; }
  document.documentElement.dataset.mode = S.mode;

  // ---------- small helpers ----------
  const zoneName = z => (ZONES.find(q => q[0] === z) || [, z.split('/').pop().replace(/_/g, ' ')])[1];
  const gmt = z => { const o = offsetOf(z, Math.floor(Date.now() / 1000)) / 60, a = Math.abs(o); return `UTC${o < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''}`; };
  const money = (x, sign, d = Math.abs(x) >= 1e4 ? 0 : 2) => (x < 0 ? '−' : sign && x > 0 ? '+' : '') + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const num = (x, d = 2, sign) => (x < 0 ? '−' : sign && x > 0 ? '+' : '') + Math.abs(x).toFixed(d);
  const tone = x => x > 0.004 ? 'up' : x < -0.004 ? 'down' : '';
  const date = t => { const p = parts(t, 'utc'); return `${p.y}-${p.m}-${p.d}`; };
  let toastT; const toast = s => { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 4500); };

  // ---------- popovers ----------
  const pop = $('pop'); let popFor = null;
  function openPop(btn, html, role) { pop.innerHTML = html; pop.hidden = false; popFor = btn; if (role) pop.setAttribute('role', role); else pop.removeAttribute('role'); const r = btn.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - 318, r.left)) + 'px'; pop.style.top = r.bottom + 6 + 'px'; pop.style.maxHeight = Math.min(590, innerHeight - r.bottom - 16) + 'px'; }
  function closePop() { pop.hidden = true; popFor = null; $('symbol').setAttribute('aria-expanded', 'false'); }
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !popFor.contains(e.target)) closePop(); }, true);
  const toggle = (id, fn) => $(id).onclick = () => popFor === $(id) ? closePop() : fn($(id));

  // ---------- chart ----------
  const chart = new Chart($('chart'), {
    legend(p, q) { const d = S.set?.digits ?? 5; $('lgBar').innerHTML = [['Time', `${p.y}-${p.m}-${p.d}` + (S.tf === 'D1' ? '' : ` ${p.H}:${p.M}`)], ['Open', q.o.toFixed(d)], ['High', q.h.toFixed(d)], ['Low', q.l.toFixed(d)], ['Close', q.c.toFixed(d)], ['Volume', Math.round(q.v).toLocaleString('en-US')]].map(x => `<span>${x[0]}: ${x[1]}</span>`).join(''); },
    draws(d) { if (S.set) Store.set('draw:' + S.set.id, d); },
    tool: setTool,
    start(k) { play(false); S.replay = true; chart.hold = true; moveTo(barEnd(S.tf, k)); chart.hold = false; setTool('cursor'); },
    grab() { play(false); },
    frame: () => { ticket(); $('fit').hidden = !chart.manual; },
    slide(k) { moveTo(barEnd(S.tf, Math.max(0, Math.min(agg(S.tf).t.length - 1, k)))); },
    text(m, at) { const f = $('textForm'); f.hidden = false; f.style.left = Math.min(m.x, chart.pw - 215) + 'px'; f.style.top = Math.max(0, m.y - 16) + 'px'; f.at = at; setTimeout(() => $('textIn').focus()); }
  });
  chart.zone = S.zone;
  const endText = keep => { const f = $('textForm'); if (f.hidden) return; f.hidden = true; if (keep) chart.addText(f.at, $('textIn').value.trim()); $('textIn').value = ''; setTool('cursor'); };
  $('textForm').onsubmit = e => { e.preventDefault(); endText(true); }; $('textIn').onblur = () => endText(true); $('textIn').onkeydown = e => { if (e.key === 'Escape') endText(false); };

  $('tools').innerHTML = TOOLS.map(t => t ? `<button data-t="${t[0]}" title="${t[1]}" aria-label="${t[1]}">${svg(t[2])}</button>` : '<i></i>').join('');
  function setTool(t) { chart.setTool(t); marks(); }
  function marks() { for (const b of $('tools').querySelectorAll('button')) { const t = b.dataset.t; if (['undo', 'del', 'clear'].includes(t)) continue; b.setAttribute('aria-pressed', t === 'magnet' ? chart.magnet : t in chart.show ? chart.show[t] : chart.tool === t); } $('replay').setAttribute('aria-pressed', chart.tool === 'replay'); $('sessions').setAttribute('aria-pressed', chart.show.sessions); }
  $('tools').onclick = e => { const t = e.target.closest('button')?.dataset.t; if (!t) return; if (t === 'undo') chart.undo(); else if (t === 'del') { if (chart.sel < 0) toast('Click a drawing to select it first.'); chart.remove(); } else if (t === 'clear') chart.clear(); else if (t === 'magnet') chart.magnet = !chart.magnet; else if (t in chart.show) { chart.show[t] = !chart.show[t]; chart.paint(); } else return setTool(t); marks(); };
  $('tools').addEventListener('click', e => { if (S.replay && /^(long|short)$/.test(e.target.closest('button')?.dataset.t)) play(false); });
  $('sessions').onclick = () => { chart.show.sessions = !chart.show.sessions; if (chart.show.sessions && TF[S.tf] > 3600) toast('Sessions show on H1 and lower timeframes.'); marks(); chart.paint(); };
  setTool('cursor');

  const agg = tf => S.agg[tf] ||= aggregate(S.set.bars, tf);
  function setTf(tf, keepPlace = true) {
    if (!S.set || TF[tf] < TF[S.set.tf]) return;
    const mid = keepPlace && chart.b ? chart.tOf(Math.min(chart.K, chart.right)) : null, atEnd = !chart.b || chart.right >= chart.K;
    S.tf = tf; Store.set('tf', tf); chart.K = null; chart.data(agg(tf), S.set.bars, S.pos, S.set.digits);
    if (mid == null || atEnd) chart.toEnd(); else { chart.right = chart.kOf(mid); chart.manual = null; chart.paint(); }
    head();
  }
  function head() {
    const s = S.set; if (document.activeElement !== $('symbol')) $('symbol').value = s?.symbol || '';
    $('tfs').innerHTML = TFS.map(t => `<button data-tf="${t}" aria-pressed="${t === S.tf}" ${!s || TF[t] < TF[s.tf] ? 'disabled title="The data has no bars this fine"' : ''}>${t}</button>`).join('');
    $('lgName').textContent = s ? `${s.symbol}, ${S.tf}` : ''; $('zoneBtn').textContent = zoneName(S.zone); clock();
  }
  function clock() {
    if (!S.set) return; const t = S.set.bars.t[S.pos], p = parts(t, S.zone); $('now').textContent = `${p.day} ${p.y}-${p.m}-${p.d} ${p.H}:${p.M}`;
    const min = +$('speed').value * TF[stepTf()] / 60; $('rate').textContent = `${$('speed').value}x (${min >= 60 ? +(min / 60).toFixed(1) + 'h' : min + 'm'}/s)`;
  }
  $('tfs').onclick = e => { const t = e.target.closest('button')?.dataset.tf; if (t) setTf(t); };
  $('toEnd').onclick = () => chart.toEnd(); $('fit').onclick = () => { chart.manual = null; chart.paint(); };

  // ---------- replay ----------
  for (const [id, d] of [['menuBtn', I.menu], ['stepBack', I.back], ['play', I.play], ['stepFwd', I.fwd], ['themeBtn', I.palette], ['setBtn', I.gear], ['toEnd', I.end], ['min', I.min], ['max', I.max]]) $(id).innerHTML = svg(d);
  $('speed').innerHTML = [1, 2, 3, 5, 10, 30].map(x => `<option value="${x}">${x}x</option>`).join(''); $('speed').value = 5;
  $('step').innerHTML = '<option value="">Step: chart TF</option>' + TFS.map(t => `<option value="${t}">Step: ${t}</option>`).join('');
  const stepTf = () => { const t = $('step').value || S.tf; return S.set && TF[t] < TF[S.set.tf] ? S.set.tf : t; };
  // quiet: the move shows old candles again and is not time passing in the replay, so open trades stay as they are
  function moveTo(i, quiet) { S.pos = Math.max(0, Math.min(S.set.bars.t.length - 1, i)); if (S.pos < S.set.bars.t.length - 1) S.replay = true; chart.replay = S.replay; chart.at(S.pos); clock(); if (S.replay && !quiet) manualTick(); replayBar(); }
  const barEnd = (tf, k) => { const a = agg(tf).i0; return (k + 1 < a.length ? a[k + 1] : S.set.bars.t.length) - 1; };
  function replayBar() {
    $('replayBar').hidden = !S.replay || !S.set; if (!S.replay || !S.set) return;
    const n = S.set.bars.t.length; $('replayAt').max = n - 1; $('replayAt').value = S.pos; const p = parts(S.set.bars.t[S.pos], S.zone); $('replayTxt').textContent = `${p.y}-${p.m}-${p.d}` + (strat()?.manual && S.result ? `, equity ${money(S.result.equity)}` : ''); $('replayAt').setAttribute('aria-valuetext', $('replayTxt').textContent);
  }
  function endReplay() { play(false); S.replay = false; if (chart.tool === 'replay') setTool('cursor'); if (S.set) { moveTo(S.set.bars.t.length - 1, true); chart.toEnd(); } else replayBar(); }
  function pickStart() { if (!S.set) return; play(false); setTool('replay'); toast('Click the candle to start from. Later candles stay hidden until you press play.'); }
  $('replay').innerHTML = svg('M5 4v16|M9 7l10 5-10 5z') + 'Replay';
  $('replay').onclick = () => chart.tool === 'replay' ? setTool('cursor') : pickStart();
  $('replayExit').onclick = endReplay;
  $('replayAt').oninput = e => { play(false); moveTo(+e.target.value); chart.toEnd(); };
  function step(dir) {
    if (!S.set) return; const a = agg(stepTf()).i0, n = S.set.bars.t.length, k = lastAtOrBefore(a, S.pos), end = j => (j + 1 < a.length ? a[j + 1] : n) - 1;
    if (dir < 0) { if (k > 0) moveTo(end(k - 1)); return; }
    if (S.pos === n - 1) { play(false); toast('This is the end of the data.'); return; }
    moveTo(S.pos < end(k) ? end(k) : end(k + 1));
  }
  function play(on) { clearInterval(S.playing); S.playing = on ? setInterval(() => step(1), 1000 / +$('speed').value) : 0; $('play').innerHTML = svg(on ? I.pause : I.play); $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); if (!on && S.set && M.list.length) Store.set('man:' + S.set.id, M.list); }
  $('play').onclick = () => { if (!S.set) return; if (!S.playing && S.pos === S.set.bars.t.length - 1) return pickStart(); play(!S.playing); if (S.playing) step(1); }; $('stepBack').onclick = () => step(-1); $('stepFwd').onclick = () => step(1);
  $('speed').onchange = () => { if (S.playing) play(true); clock(); }; $('step').onchange = clock;
  $('goto').onchange = e => { const v = e.target.value; if (!v || !S.set) return; const t = toUtc(Date.parse(v + 'Z') / 1000, S.zone), a = S.set.bars.t; if (t < a[0] || t > a.at(-1)) toast(`This data runs from ${date(a[0])} to ${date(a.at(-1))}.`); moveTo(lastAtOrBefore(a, t)); chart.toEnd(); };

  // ---------- symbol box: type to search the data that is loaded ----------
  const sym = $('symbol'); let hits = [], hi = 0;
  const range = s => `${date(s.from)} to ${date(s.to)}`;
  function listSymbols(q) {
    q = q.trim().toUpperCase().replace(/[^A-Z0-9.]/g, ''); hits = S.sets.filter(s => s.symbol.toUpperCase().includes(q)); hi = 0; sym.setAttribute('aria-expanded', 'true');
    openPop(sym, `<div id="symbolList" role="listbox" aria-label="Loaded data">` + (hits.length ? hits.map((s, i) => `<button class="o${i ? '' : ' on'}" role="option" tabindex="-1" data-set="${i}" aria-selected="${s === S.set}"><span>${esc(s.symbol)} ${s.tf}</span><small>${range(s)}</small></button>`).join('') : `<p>No data uploaded${q ? ` for ${esc(q)}` : ' yet'}.</p><a class="o" href="#upload-data">Upload data</a>`) + '</div>');
  }
  const pick = i => { const s = hits[i]; closePop(); sym.blur(); if (s) useSet(s.id); };
  sym.onfocus = () => { sym.select(); listSymbols(''); }; sym.oninput = () => listSymbols(sym.value);
  sym.onblur = () => setTimeout(() => { sym.value = S.set?.symbol || ''; if (popFor === sym && !pop.contains(document.activeElement)) closePop(); }, 180);
  sym.onkeydown = e => { if (e.key === 'Escape') { closePop(); sym.blur(); } else if (e.key === 'Enter') { e.preventDefault(); if (hits.length) pick(hi); } else if (/^Arrow(Up|Down)$/.test(e.key) && hits.length) { e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; pop.querySelectorAll('.o').forEach((b, i) => b.classList.toggle('on', i === hi)); } };
  pop.addEventListener('mousedown', e => { if (e.target.closest('[data-set]')) e.preventDefault(); });
  pop.addEventListener('click', e => {
    const b = e.target.closest('.o'); if (!b) return;
    if (b.dataset.set) pick(+b.dataset.set); else if (b.dataset.zone) setZone(b.dataset.zone); else if (b.dataset.mode) setMode(b.dataset.mode); else if (b.tagName === 'A') closePop();
  });

  // ---------- menu, theme, time zone, settings ----------
  toggle('menuBtn', b => openPop(b, [['chart', 'Chart'], ['journal', 'Journal sheet'], ['upload-data', 'Upload data'], ['upload-strategy', 'Upload strategy'], ['upload-trades', 'Upload my trades']].map(x => `<a class="o" href="#${x[0]}">${x[1]}</a>`).join('')));
  toggle('themeBtn', b => openPop(b, '<h3>Theme</h3>' + [['dark', 'Dark mode'], ['light', 'Light mode']].map(x => `<button class="o" data-mode="${x[0]}" aria-pressed="${S.mode === x[0]}">${x[1]}</button>`).join('')));
  // SMC Tools: ticks for what the chart shows.
  const smc = chart.show.smc = Store.get('smc', {}), smcHead = () => { const n = Smc.items.filter(x => smc[x[0]]).length; $('smcBtn').innerHTML = `<span>SMC<span class="wide"> Tools</span></span>${n ? ` <b>${n}</b>` : ''}<i></i>`; $('smcBtn').setAttribute('aria-pressed', n > 0); };
  smcHead();
  toggle('smcBtn', b => {
    openPop(b, '<h3>Show on the chart</h3>' + Smc.items.map(x => `<label class="c"><input type="checkbox" data-smc="${x[0]}" ${smc[x[0]] ? 'checked' : ''}><span>${x[1]}<small>${x[2]}</small></span></label>`).join(''));
    pop.querySelectorAll('[data-smc]').forEach(x => x.onchange = () => { smc[x.dataset.smc] = x.checked; Store.set('smc', smc); smcHead(); chart.paint(); });
  });
  function setMode(m) { S.mode = m; Store.set('mode', m); document.documentElement.dataset.mode = m; chart.theme(); chart.paint(); drawRun(); closePop(); }
  const zoneRows = q => { const row = z => `<button class="o" data-zone="${z}" aria-pressed="${S.zone === z}"><span>${esc(zoneName(z))}</span><small>${esc(z.includes('/') ? z.split('/')[0].replace(/_/g, ' ') + ', ' : '')}${gmt(z)}</small></button>`; const m = z => (zoneName(z) + ' ' + z).toLowerCase().replace(/_/g, ' ').includes(q); const a = ZONES.map(z => z[0]).filter(m), w = world.filter(m); return a.map(row).join('') + (a.length && w.length ? '<h3>All time zones</h3>' : '') + w.map(row).join('') || '<p>No time zone matches.</p>'; };
  toggle('zoneBtn', b => { openPop(b, `<input id="zoneFind" placeholder="Search a city" aria-label="Search a time zone" autocomplete="off"><div id="zoneRows">${zoneRows('')}</div>`); $('zoneFind').oninput = e => $('zoneRows').innerHTML = zoneRows(e.target.value.trim().toLowerCase()); });
  function setZone(z) { S.zone = chart.zone = z; Store.set('zone', z); $('goto').value = ''; closePop(); head(); chart.paint(); drawRun(); replayBar(); }
  toggle('setBtn', b => {
    const c = S.cfg, own = strat()?.risk ? strat() : null; openPop(b, `<h3>Backtest settings</h3><label>Risk per trade, %<input id="cRisk" type="number" min="0.01" max="100" step="0.1" value="${riskOf(own)}">${own ? `<small>For ${esc(own.name)} only.</small>` : ''}</label>
      <label>Risk is a share of<select id="cBasis"><option value="start">Starting balance</option><option value="current">Current balance</option></select></label>
      <label class="c"><input id="cFile" type="checkbox" ${c.fileSpread ? 'checked' : ''}>Use the spread in the data</label>
      <label>Fixed spread, pips<input id="cSpread" type="number" min="0" max="1000" step="0.1" value="${c.spread}"><small>${S.set?.spread && c.fileSpread ? 'This data has its own spread, so the fixed one is not used.' : 'Used when the data has no spread.'}</small></label>`);
    $('cBasis').value = c.basis;
    pop.querySelectorAll('input,select').forEach(x => x.onchange = () => { const r = +$('cRisk').value, s = +$('cSpread').value; if (r > 0 && r <= 100) { if (own) (c.risks ||= {})[own.id] = r; else c.risk = r; } if (s >= 0) c.spread = s; $('cRisk').value = riskOf(own); $('cSpread').value = c.spread; c.basis = $('cBasis').value; c.fileSpread = $('cFile').checked; Store.set('cfg', c); compute(); });
  });
  $('min').onclick = () => { $('panel').classList.remove('max'); $('panel').classList.toggle('min'); }; $('max').onclick = () => { $('panel').classList.remove('min'); $('panel').classList.toggle('max'); };

  // The line between the chart and the panel drags up and down. A double click puts it back.
  {
    const bar = $('split'), panel = $('panel'); let from = null;
    const size = h => { h = Math.round(Math.max(41, Math.min(innerHeight - 150, h))); panel.classList.remove('max'); panel.classList.toggle('min', h < 70); if (h >= 70) { panel.style.setProperty('--ph', h + 'px'); Store.set('panel', h); } bar.setAttribute('aria-valuenow', h); };
    const saved = Store.get('panel', 0); if (saved) panel.style.setProperty('--ph', saved + 'px');
    bar.onpointerdown = e => { try { bar.setPointerCapture(e.pointerId); } catch { } from = { y: e.clientY, h: panel.offsetHeight }; bar.classList.add('on'); };
    bar.onpointermove = e => { if (from) size(from.h + from.y - e.clientY); };
    bar.onpointerup = bar.onpointercancel = () => { from = null; bar.classList.remove('on'); };
    bar.ondblclick = () => { panel.classList.remove('min', 'max'); panel.style.removeProperty('--ph'); Store.set('panel', 0); };
    bar.onkeydown = e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); size(panel.offsetHeight + (e.key === 'ArrowUp' ? 24 : -24)); } };
  }

  // ---------- backtest and statistics ----------
  const own = Strategies.filter(s => !s.sample), samples = Strategies.filter(s => s.sample), opt = s => `<option value="${s.id}">${esc(s.name)}</option>`;
  $('strategy').innerHTML = '<option value="">Select Strategy</option>' + own.map(opt).join('') + `<optgroup label="To test the app">${samples.map(opt).join('')}</optgroup>`;
  const MANUAL = { id: 'manual', name: 'Manual trades', manual: true, ready: true };
  $('strategy').options[0].insertAdjacentHTML('afterend', '<option value="manual">Manual trades</option><optgroup id="ownTrades" label="Your trade sheets"></optgroup>');
  // Each sheet of trades that was added is a choice of its own, next to the strategies.
  const listStrat = l => ({ id: l.id, name: l.name, list: l, ready: true });
  function listOptions() { const g = $('ownTrades'); g.innerHTML = S.lists.map(opt).join(''); g.hidden = !S.lists.length; }
  listOptions();
  if (!S.balance && +Store.get('balance') > 10000) S.balance = Store.get('balance'); // saved by an earlier version, which also saved 10000 unasked
  $('balance').innerHTML = BALANCES.map(b => `<option value="${b}">$${b.toLocaleString('en-US')}</option>`).join('');
  $('strategy').value = S.strategy === 'manual' || S.lists.some(l => l.id === S.strategy) || Strategies.some(s => s.id === S.strategy) ? S.strategy : ''; $('balance').value = BALANCES.includes(+S.balance) ? S.balance : 100000; // until a balance is picked
  $('strategy').onchange = () => { Store.set('strategy', S.strategy = $('strategy').value); compute(); };
  $('balance').onchange = () => { Store.set('balancePick', S.balance = $('balance').value); compute(); };
  const strat = () => $('strategy').value === 'manual' ? MANUAL : S.lists.some(l => l.id === $('strategy').value) ? listStrat(S.lists.find(l => l.id === $('strategy').value)) : Strategies.find(s => s.id === $('strategy').value);

  // Some strategies come with their own risk. A change in the settings is then kept for that strategy alone.
  const riskOf = st => S.cfg.risks?.[st?.id] ?? st?.risk ?? S.cfg.risk;
  const trendOnly = st => !!(st?.trend && S.cfg.trend?.[st.id]); // kept for each strategy
  $('trend').querySelector('input').onchange = e => { (S.cfg.trend ||= {})[strat().id] = e.target.checked; Store.set('cfg', S.cfg); compute(); };

  function compute() {
    const st = strat(), bal = +$('balance').value; S.result = null; S.month = ''; S.page = 0; chart.focus = null;
    $('trend').hidden = !st?.trend; $('trend').querySelector('input').checked = trendOnly(st);
    if (!S.set) S.why = 'Load some price data to begin.';
    else if (!st) S.why = 'Select a strategy to see its results on this data.';
    else if (!st.ready) S.why = `${st.name} has no rules yet, so there are no results to show.`;
    else if (st.manual) { S.result = manualResult(bal); S.why = ''; }
    else if (st.list) { const r = Trades.place(st.list, S.set, { zone: st.list.pick, also: S.zone, balance: bal, risk: riskOf(st), basis: S.cfg.basis }); S.result = { ...r, stats: Engine.stats(r.trades, bal), balance: bal }; S.why = ''; }
    else try { const c = S.cfg; S.result = Engine.run(S.set, st, { balance: bal, risk: riskOf(st), trendOnly: trendOnly(st), basis: c.basis, spread: c.spread, fileSpread: c.fileSpread, pip: pipOf(S.set.symbol, S.set.bars.c[0]), point: 10 ** -S.set.digits }, S.agg); S.why = ''; } catch (e) { S.why = e.message; }
    chart.trades = st?.manual && S.result ? [...S.result.trades, ...S.result.open.filter(t => t.open)] : S.result?.trades || []; chart.orders = st?.manual && S.result ? S.result.open : []; chart.paint(); drawStats(); replayBar(); if (view === 'journal') journal();
  }
  function drawStats() {
    const s = S.result?.stats || Engine.stats([], 1), t = (k, v, cls = '', tip = '') => `<div class="tile" title="${tip}"><span>${k}</span><b class="${S.result ? cls : ''}">${S.result ? v : '-'}</b></div>`, m = x => num(x);
    $('tiles').innerHTML = [
      t('Total trades', s.n), t('Win rate', s.winRate.toFixed(1) + '%', '', 'Winning trades as a share of all trades, break-even ones included'), t('Net P/L', `${money(s.net)} <span style="display:inline;color:inherit">${num(s.netPct)}%</span>`, tone(s.net)), t('Profit factor', s.pf == null ? '-' : s.pf.toFixed(2), '', 'Money won divided by money lost'),
      t('Expectancy', money(s.exp), tone(s.exp), 'Average result per trade'), t('Avg R', s.avgR == null ? '-' : m(s.avgR), '', 'Average result as a multiple of the amount risked'), t('Avg win', money(s.avgWin), 'up'), t('Avg loss', money(s.avgLoss), 'down'),
      t('Largest win', money(s.maxWin), 'up'), t('Largest loss', money(s.maxLoss), 'down'), t('Max drawdown', `${money(s.dd)} (${s.ddPct.toFixed(1)}%)`, '', 'Largest fall from a balance peak, on closed trades'), t('Win / loss streak', `${s.mw} / ${s.ml}`), t('Long (win %)', `${s.long.n} (${s.long.win.toFixed(0)}%)`), t('Short (win %)', `${s.short.n} (${s.short.win.toFixed(0)}%)`)
    ].join(''); drawRun();
  }
  function about() {
    const c = S.cfg, s = S.set; if (strat().manual) return `<b>Manual trades</b> on <b>${esc(s.symbol)}</b>, placed by hand in replay.`;
    if (strat().list) return `<b>${esc(strat().name)}</b>: your own trades on <b>${esc(s.symbol)}</b>. Risk ${riskOf(strat())}% of ${c.basis === 'start' ? 'starting' : 'current'} balance.`;
    return `<b>${esc(strat().name)}</b> on <b>${esc(s.symbol)} ${s.tf}</b>, ${range(s)}.${trendOnly(strat()) ? ' Trend only.' : ''} Risk ${riskOf(strat())}% of ${c.basis === 'start' ? 'starting' : 'current'} balance, ${s.spread && c.fileSpread ? 'spread from the data' : `spread ${c.spread} pips`}.`;
  }
  function drawRun() {
    const el = $('run'), r = S.result; if (!r) { el.innerHTML = `<p>${esc(S.why)}</p>`; return; }
    if (strat().manual) return drawManual(); if (strat().list) return drawList(el, r);
    const sample = strat().sample ? ' <span class="warn">Sample strategy, only for testing the app</span>' : '';
    if (!r.trades.length) { el.innerHTML = `<p>${about()}${sample}</p><p>No trades matched the rules.</p>`; return; }
    el.innerHTML = `<p>${about()}${sample}</p>`; curve(el, r);
  }
  function drawList(el, r) {
    const l = strat().list, s = S.set, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, left = Object.entries(r.other).map(([k, n]) => `${many(n, 'trade')} on ${esc(k || 'another symbol')}`), check = r.trades.filter(t => t.flags.length).length;
    el.innerHTML = `<p>${about()} ${many(r.trades.length, 'trade')} drawn on the chart.</p><p><label class="zpick">Times in the sheet are<select id="listZone"><option value="auto">Automatic: ${esc(zoneNote(r.zone))}</option>${$('fileZone').innerHTML.replace(/<option value="auto">.*?<\/option>/, '')}</select></label>${r.tested ? ` ${r.hits} of ${r.tested} entry prices match the chart at that time.` : ''}</p>` +
      (r.out.length ? `<p><span class="warn">${many(r.out.length, 'trade')} left out: outside this data (${range(s)}) or without a time.</span></p>` : '') + (left.length ? `<p><span class="warn">Not shown here: ${left.join(', ')}. Open that data to see them.</span></p>` : '') + (check ? `<p>${many(check, 'trade')} had something missing or not matching. The <a href="#journal">journal</a> says what, in the Check column.</p>` : '');
    $('listZone').value = l.pick || 'auto'; $('listZone').onchange = e => { l.pick = e.target.value; Store.set('trades', S.lists); compute(); };
    if (r.trades.length) curve(el, r);
  }
  function curve(el, r) {
    const v = [r.balance, ...r.trades.map(t => t.bal)], lo = Math.min(...v), hi = Math.max(...v), y = x => 100 - (x - lo) / (hi - lo || 1) * 100, step = Math.max(1, Math.ceil(v.length / 1500));
    const pts = v.map((x, i) => [i, x]).filter(([i]) => i % step === 0 || i === v.length - 1);
    el.insertAdjacentHTML('beforeend', `<p id="eqText"></p><div class="eq" id="eq"><svg viewBox="0 0 ${v.length - 1} 100" preserveAspectRatio="none" role="img" aria-label="Balance after each trade"><path stroke="var(--line)" d="M0 ${y(r.balance)}H${v.length - 1}"/><path stroke="var(--accent)" d="M${pts.map(([i, x]) => i + ' ' + y(x).toFixed(2)).join('L')}"/><path id="eqX" stroke="var(--dim)" d=""/></svg></div>`);
    const base = `Balance ${money(r.balance)} to <b>${money(v.at(-1))}</b>`; $('eqText').innerHTML = base;
    const q = $('eq'); q.onpointermove = e => { const b = q.getBoundingClientRect(), i = Math.max(0, Math.min(v.length - 1, Math.round((e.clientX - b.left) / b.width * (v.length - 1)))); $('eqX').setAttribute('d', `M${i} 0V100`); const t = r.trades[i - 1], p = t && parts(t.t1, S.zone); $('eqText').innerHTML = i ? `After trade ${i}, ${p.y}-${p.m}-${p.d}: <b>${money(v[i])}</b>` : `Start: <b>${money(v[0])}</b>`; };
    q.onpointerleave = () => { $('eqText').innerHTML = base; $('eqX').setAttribute('d', ''); };
  }

  // ---------- trades placed by hand in replay ----------
  // Only the orders are kept. What became of each one is worked out from the data, up to the last candle its owner has seen.
  const M = { list: [], memo: new Map(), key: '' }, ix = t => lastAtOrBefore(S.set.bars.t, t);
  const saveManual = () => { M.memo.clear(); Store.set('man:' + S.set.id, M.list); };
  function loadManual() {
    M.list = Store.get('man:' + S.set.id, []); M.memo.clear(); const left = M.list.filter(o => !['closed', 'cancelled'].includes(fate(o).state));
    if (left.length) { S.pos = Math.max(...left.map(o => ix(o.seen))); S.replay = chart.replay = S.pos < S.set.bars.t.length - 1; } // carry on where the replay stopped
  }
  function costs(o) { return { fileSpread: o.fileSpread, spread: o.spread, pip: pipOf(S.set.symbol, S.set.bars.c[0]), point: 10 ** -S.set.digits }; }
  const spreadAt = i => { const c = costs(S.cfg), s = S.set.bars.s; return c.fileSpread && s && s[i] >= 0 ? s[i] * c.point : c.spread * c.pip; };
  function fate(o) {
    let f = M.memo.get(o.id); if (!f) M.memo.set(o.id, f = Engine.follow({ ...o, events: o.ev.map(e => ({ i: ix(e.t), kind: e.kind })) }, S.set.bars, ix(o.t), costs(o)));
    const seen = ix(o.seen), state = f.ci != null && f.ci <= seen ? 'cancelled' : f.fi == null || f.fi > seen ? 'pending' : f.xi != null && f.xi <= seen ? 'closed' : 'open';
    return { ...f, seen, state };
  }
  function manualResult(balance) {
    const b = S.set.bars, all = M.list.map(o => ({ o, f: fate(o) })).filter(x => x.f.state !== 'cancelled'), done = [], open = [];
    for (const { o, f } of all.sort((x, y) => (x.f.state === 'pending') - (y.f.state === 'pending') || x.f.fi - y.f.fi)) {
      const d = o.side === 'BUY' ? 1 : -1, wait = f.state === 'pending', bal = S.cfg.basis === 'current' ? balance + done.filter(t => t.i1 <= (wait ? Infinity : f.fi)).reduce((s, t) => s + t.pnl, 0) : balance;
      const cash = bal * o.risk / 100, risk = Math.abs(f.entry - o.sl), end = f.state === 'closed', px = end ? f.exit : b.c[f.seen] + (d > 0 ? 0 : spreadAt(f.seen)), r = wait ? 0 : (px - f.entry) * d / risk;
      const t = { id: o.id, side: o.side, entry: f.entry, sl: o.sl, tp: o.tp, exit: px, i0: wait ? ix(o.t) : f.fi, i1: end ? f.xi : Infinity, t0: b.t[wait ? ix(o.t) : f.fi], t1: end ? b.t[f.xi] : Infinity, r, cash, pnl: r * cash, pct: r * cash / balance * 100, remarks: '' };
      if (end) done.push({ ...t, result: Math.abs(r) < 0.1 ? 'BE' : f.how === 'hand' ? 'CL' : r > 0 ? 'TP' : 'SL' });
      else open.push({ ...t, sl: f.sl, open: !wait, result: '', label: `${o.side === 'BUY' ? 'Buy' : 'Sell'}${wait ? ' ' + o.type : ''}` });
    }
    let bal = balance; done.sort((x, y) => x.i1 - y.i1 || x.i0 - y.i0).forEach((t, i) => { t.n = i + 1; t.bal = bal += t.pnl; }); open.forEach((t, i) => t.n = done.length + i + 1);
    const float = open.reduce((s, t) => s + t.pnl, 0); return { trades: done, open, stats: Engine.stats(done, balance), balance, now: bal, float, equity: bal + float };
  }
  // Time has moved on in the replay: let the trades that are still running see the new candles.
  function manualTick() {
    const now = S.set.bars.t[S.pos]; let moved = false, changed = false;
    for (const o of M.list) { if (now <= o.seen) continue; const was = fate(o).state; if (was === 'closed' || was === 'cancelled') continue; o.seen = now; moved = true; const is = fate(o).state; if (is !== was) { changed = true; toast(is === 'open' ? `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${o.type} filled at ${fate(o).entry.toFixed(S.set.digits)}.` : `Trade closed at ${fate(o).exit.toFixed(S.set.digits)}.`); } }
    if (!moved) return; if (changed || !S.playing) Store.set('man:' + S.set.id, M.list); if (strat()?.manual) compute();
  }
  function act(id, kind) {
    const o = M.list.find(x => x.id === id), f = fate(o); if (kind === 'be') { const d = o.side === 'BUY' ? 1 : -1, px = S.set.bars.c[f.seen] + (d > 0 ? 0 : spreadAt(f.seen)); if ((px - f.entry) * d <= 0) return toast('The trade has to be in profit before its stop can move to the entry.'); }
    o.ev.push({ t: o.seen, kind }); saveManual(); compute();
  }
  function drawManual() {
    const el = $('run'), r = S.result, d = S.set.digits, key = [S.set.id, S.zone, S.mode, S.cfg.basis, r.balance, ...r.open.map(t => t.id + t.open + t.sl), ...r.trades.map(t => t.id)].join('|');
    const stat = [['Balance', money(r.now)], ['Open P/L', money(r.float, true), tone(r.float)], ['Equity', money(r.equity)]];
    if (key === M.key && $('acct')) { $('acct').querySelectorAll('b').forEach((b, i) => { b.textContent = stat[i][1]; b.className = stat[i][2] || ''; }); r.open.forEach(t => { const c = $('pl-' + t.id); if (c && t.open) { c.textContent = `${money(t.pnl, true)} (${num(t.r, 2, true)}R)`; c.className = tone(t.pnl); } }); return; }
    M.key = key;
    el.innerHTML = `<div class="acct" id="acct">${stat.map(x => `<span>${x[0]} <b class="${x[2] || ''}">${x[1]}</b></span>`).join('')}<span class="grow"></span>${M.list.length ? '<button class="mini" data-act="clear">Clear manual trades</button>' : ''}</div>` +
      (r.open.length ? `<div class="pos"><table><thead><tr>${['Trade', 'Entry', 'Stop', 'Target', 'Risk', 'P/L', ''].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${r.open.map(t => `<tr><td>${t.label}</td><td>${t.entry.toFixed(d)}</td><td>${t.sl.toFixed(d)}</td><td>${t.tp.toFixed(d)}</td><td>${money(t.cash)}</td><td id="pl-${t.id}" class="${tone(t.pnl)}">${t.open ? `${money(t.pnl, true)} (${num(t.r, 2, true)}R)` : 'Waiting for its price'}</td><td>${t.open ? `<button class="mini" data-act="be" data-id="${t.id}">Stop to entry</button> <button class="mini" data-act="close" data-id="${t.id}">Close</button>` : `<button class="mini" data-act="cancel" data-id="${t.id}">Cancel</button>`}</td></tr>`).join('')}</tbody></table></div>` : `<p>${r.trades.length ? 'No open trades.' : 'No trades yet.'} Start a replay, pick Long position or Short position on the left, click the chart, then place the trade.</p>`);
    if (r.trades.length) curve(el, r);
  }
  $('run').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act !== 'clear') return act(b.dataset.id, b.dataset.act); if (b.textContent !== 'Confirm clear') { b.textContent = 'Confirm clear'; setTimeout(() => b.textContent = 'Clear manual trades', 4000); return; } M.list = []; saveManual(); compute(); });

  // The order ticket for the long or short position that is selected on the chart.
  const T = $('ticket'); let tFor = null;
  function ticket() {
    const w = chart.draws[chart.sel], on = !!w && (w.type === 'long' || w.type === 'short') && !!S.set; if (!on) { if (tFor) { tFor = null; T.hidden = true; } return; }
    const buy = w.type === 'long', key = w.type + S.replay, d = S.set.digits, round = x => +x.toFixed(d), [e, tp, sl] = w.pts.map(p => round(p.p));
    if (tFor !== key) {
      tFor = key; T.hidden = false;
      T.innerHTML = !S.replay ? `<h2>${buy ? 'Long' : 'Short'} position</h2><p>Start a replay to trade this position.</p><button class="btn go" id="tReplay">Start replay</button>`
        : `<h2><span>${buy ? 'Long' : 'Short'} ${esc(S.set.symbol)}</span><span id="tRR"></span></h2><p>Stop<b id="tSl"></b></p><p>Target<b id="tTp"></b></p><label>Risk, %<input id="tRisk" type="number" min="0.01" max="100" step="0.1" value="${S.cfg.risk}"></label>` +
        '<p>Amount at risk<b id="tCash"></b></p>' +
        `<button class="btn ${buy ? 'b' : 's'}" id="tNow"></button><button class="btn w" id="tWait"></button>`;
      if (!S.replay) { $('tReplay').onclick = pickStart; return; }
      $('tRisk').onchange = x => { const v = +x.target.value; if (v > 0 && v <= 100) { S.cfg.risk = v; Store.set('cfg', S.cfg); compute(); } x.target.value = S.cfg.risk; };
      $('tNow').onclick = () => place('market'); $('tWait').onclick = () => place('wait');
    }
    if (!S.replay) return;
    const px = round(S.set.bars.c[S.pos] + (buy ? spreadAt(S.pos) : 0)), dir = buy ? 1 : -1, pip = chart.pip, ok = p => (p - sl) * dir > 0 && (tp - p) * dir > 0, bal = +$('balance').value, wait = (e < px) === buy ? 'limit' : 'stop';
    const far = p => `${p.toFixed(d)} (${(Math.abs(p - e) / pip).toFixed(1)} pips)`, put = (id, s) => { if ($(id) && $(id).textContent !== s) $(id).textContent = s; };
    put('tSl', far(sl)); put('tTp', far(tp)); put('tRR', `1:${(Math.abs(tp - e) / (Math.abs(e - sl) || 1e-9)).toFixed(2)}`);
    put('tCash', money((S.cfg.basis === 'current' ? manualResult(bal).now : bal) * S.cfg.risk / 100));
    put('tNow', `${buy ? 'Buy' : 'Sell'} now at ${px.toFixed(d)}`); put('tWait', `${buy ? 'Buy' : 'Sell'} ${wait} at ${e.toFixed(d)}`);
    $('tNow').disabled = !ok(px); $('tWait').disabled = !ok(e) || e === px;
    T.place = { side: buy ? 'BUY' : 'SELL', sl, tp, e, wait };
  }
  function place(how) {
    const q = T.place, t = S.set.bars.t[S.pos], c = S.cfg;
    M.list.push({ id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), side: q.side, type: how === 'market' ? 'market' : q.wait, entry: q.e, sl: q.sl, tp: q.tp, t, seen: t, risk: c.risk, fileSpread: c.fileSpread, spread: c.spread, ev: [] });
    saveManual(); chart.remove(); if (!strat()?.manual) { $('strategy').value = 'manual'; $('strategy').onchange(); } else compute();
    toast(how === 'market' ? 'Trade opened. Press play to see it run.' : 'Order placed. It opens when the price gets there.');
  }

  // ---------- journal ----------
  const F = { result: '', side: '' }, PAGE = 100, noteKey = t => `note:${S.set.id}|${strat().id}|${t.id || t.key || t.t0}`;
  const monthOf = t => { const p = parts(t.t0, S.zone); return `${p.y}-${p.m}`; }, NY = 'America/New_York';
  const filtered = () => S.result.trades.filter(t => (!F.result || t.result === F.result) && (!F.side || t.side === F.side) && (!S.month || monthOf(t) === S.month));
  const pct = x => `<span class="${tone(x)}">${num(x, 2, true)}</span>`;
  // What the journal shows while there are no trades to list. The two boxes work like the ones under the chart.
  function notice(title, text, pick) {
    const el = $('jBody'), copy = (id, label) => `<label>${label}<select data-for="${id}">${$(id).innerHTML}</select></label>`;
    el.innerHTML = `<section class="notice"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><h2>${esc(title)}</h2><p>${esc(text)}</p>${pick ? `<div class="picks">${copy('strategy', 'Strategy')}${copy('balance', 'Balance')}</div>` : ''}<a href="#chart" class="back">Back to the chart</a></section>`;
    el.querySelectorAll('[data-for]').forEach(x => { const to = $(x.dataset.for); x.value = to.value; x.onchange = () => { to.value = x.value; to.onchange(); }; });
  }
  function journal() {
    const el = $('jBody'), r = S.result;
    if (!r) return !S.set ? notice('No price data yet', S.why) : !strat() ? notice('Please select your strategy and balance', 'Every trade of the backtest is then listed here by date.', true) : notice('This backtest could not run', S.why, true);
    if (strat().manual && !r.trades.length) return notice('No closed trades yet', 'Start a replay, draw a long or short position on the chart and place it. The trade is written here when it closes.');
    if (strat().list && !r.trades.length) return notice('None of these trades are in this price data', `Open the data for the right pair and dates. The chart now shows ${S.set.symbol}, ${range(S.set)}.`, true);
    const s = r.stats, hand = strat().manual, own = r.trades.some(t => t.flags?.length), months = {}; for (const t of r.trades) { const m = months[monthOf(t)] ||= { p: 0, n: 0 }; m.p += t.pct; m.n++; }
    const big = Math.max(...Object.values(months).map(m => Math.abs(m.p)), 0.01), MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    el.innerHTML = `<p style="margin-top:16px" class="dim">${about()}${strat().sample ? ' <span class="warn">Sample strategy, only for testing the app</span>' : ''}</p>
      <div class="sum">${[['Trades', s.n], [hand ? 'Won' : 'Target hit', s.wins, 'up'], [hand ? 'Lost' : 'Stop hit', s.losses, 'down'], ['Break even', s.be], ['Win rate', s.winRate.toFixed(1) + '%'], ['Net P/L', num(s.netPct, 2, true) + '%', tone(s.net)]].map(x => `<div><span>${x[0]}</span><b class="${x[2] || ''}">${x[1]}</b></div>`).join('')}</div>
      <div class="months" role="group" aria-label="Result by month, %">${Object.entries(months).map(([k, m]) => `<button data-m="${k}" aria-pressed="${S.month === k}" title="${m.n} trades"><em class="${tone(m.p)}">${num(m.p, 1, true)}</em><i class="${m.p >= 0 ? 'p' : 'l'}" style="height:${Math.abs(m.p) / big * 100}%"></i><u>${MN[+k.slice(5) - 1]} ${k.slice(2, 4)}</u></button>`).join('')}</div>
      <div class="bar"><select id="fRes" aria-label="Result"><option value="">All results</option><option value="TP">TP</option><option value="SL">SL</option><option value="BE">BE</option>${hand ? '<option value="CL">CL, closed by hand</option>' : ''}</select><select id="fSide" aria-label="Bias"><option value="">Buy and sell</option><option value="BUY">Buy</option><option value="SELL">Sell</option></select><span id="jCount" class="dim"></span><span class="grow"></span><button class="btn" id="prev">Previous</button><button class="btn" id="next">Next</button><button class="btn" id="csv" ${downloads ? '' : 'hidden'}>Download CSV</button></div>
      <div class="sheet${own ? ' own' : ''}"><table><thead><tr>${['SN', 'Date', 'Day', 'Asset', 'Result', 'P/L %', 'P/L $', 'R', 'Bias', ...(S.zone === NY || strat().list ? [] : [`Time (${zoneName(S.zone)})`]), 'NY time', 'Remarks', 'Open chart', ...(own ? ['Check'] : [])].map(h => `<th class="${/^(SN|P|R$)/.test(h) ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>`;
    if (!hand && F.result === 'CL') F.result = ''; $('fRes').value = F.result; $('fSide').value = F.side; $('fRes').onchange = e => { F.result = e.target.value; S.page = 0; rows(); }; $('fSide').onchange = e => { F.side = e.target.value; S.page = 0; rows(); };
    el.querySelector('.months').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.month = S.month === b.dataset.m ? '' : b.dataset.m; S.page = 0; el.querySelectorAll('.months button').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === S.month)); rows(); };
    $('prev').onclick = () => { S.page--; rows(); }; $('next').onclick = () => { S.page++; rows(); }; $('csv').onclick = saveCsv; rows();
  }
  function rows() {
    const all = filtered(), a = S.page * PAGE, list = all.slice(a, a + PAGE); $('prev').disabled = !S.page; $('next').disabled = a + PAGE >= all.length;
    $('jCount').textContent = all.length ? `${a + 1} to ${a + list.length} of ${all.length} trades` : 'No trades match';
    $('rows').innerHTML = list.map(t => { const p = parts(t.t0, S.zone), n = parts(t.t0, NY); return `<tr><td class="r dim">${t.n}</td><td>${p.d}-${p.m}-${p.y}</td><td>${p.day}</td><td>${esc(S.set.symbol)}</td><td><span class="pill ${t.result}" ${t.result === 'END' ? 'title="Still open when the data ended"' : t.result === 'CL' ? 'title="Closed by hand"' : ''}>${t.result}</span></td><td class="r">${pct(t.pct)}</td><td class="r">${money(t.pnl, true, 2)}</td><td class="r">${num(t.r)}</td><td>${t.side}</td>${S.zone === NY || strat().list ? '' : `<td>${p.H}:${p.M}</td>`}<td>${n.H}:${n.M}</td><td><input data-n="${t.n}" aria-label="Remarks for trade ${t.n}" value="${esc(Store.get(noteKey(t), t.remarks))}"></td><td>${['D1', 'H1', 'M15'].map(f => `<button class="open" data-n="${t.n}" data-f="${f}" ${TF[f] < TF[S.set.tf] ? 'disabled' : ''}>${f}</button>`).join('')}${t.id ? `<button class="open del" data-id="${t.id}">Delete</button>` : ''}</td>${S.result.trades.some(x => x.flags?.length) ? `<td class="chk">${esc(t.flags.join('. '))}</td>` : ''}</tr>`; }).join('');
  }
  $('jBody').addEventListener('change', e => { if (e.target.matches('td input')) Store.set(noteKey(S.result.trades[e.target.dataset.n - 1]), e.target.value); });
  $('jBody').addEventListener('click', e => { const b = e.target.closest('.open'); if (b?.dataset.id) { if (b.textContent === 'Delete') { b.textContent = 'Confirm'; setTimeout(() => b.textContent = 'Delete', 4000); } else { M.list = M.list.filter(o => o.id !== b.dataset.id); saveManual(); compute(); } return; } if (b) showTrade(S.result.trades[b.dataset.n - 1], b.dataset.f); });
  function showTrade(t, f) {
    play(false); if (!S.replay || S.pos < t.i1) { S.replay = false; moveTo(S.set.bars.t.length - 1, true); }
    chart.focus = t; setTf(f, false); location.hash = 'chart'; show(); chart.size(); chart.bw = Math.max(4, Math.min(14, chart.pw / 100)); chart.center(chart.kOf(t.t0)); }
  async function saveCsv() {
    const q = x => /[",\n]/.test(x) ? '"' + String(x).replace(/"/g, '""') + '"' : x;
    const out = [['SN', 'Date', 'Day', 'Asset', 'Result', 'P/L %', 'P/L $', 'R', 'Bias', `Time (${zoneName(S.zone)})`, 'NY time', 'Entry', 'Stop', 'Target', 'Exit', 'Balance', 'Remarks'], ...filtered().map(t => { const p = parts(t.t0, S.zone), n = parts(t.t0, NY), d = S.set.digits; let note = Store.get(noteKey(t), t.remarks); if (/^[=+\-@]/.test(note)) note = "'" + note; return [t.n, `${p.d}-${p.m}-${p.y}`, p.day, S.set.symbol, t.result, t.pct.toFixed(2), t.pnl.toFixed(2), t.r.toFixed(2), t.side, `${p.H}:${p.M}`, `${n.H}:${n.M}`, ...[t.entry, t.sl, t.tp, t.exit].map(x => x == null ? '' : x.toFixed(d)), t.bal.toFixed(2), note]; })];
    try { await downloads.save({ filename: `journal-${S.set.symbol}-${strat().id}.csv`, data: out.map(r => r.map(q).join(',')).join('\r\n') }); } catch { toast('The file was not saved.'); }
  }
  let downloads = window.claude ? null : { // on an ordinary website the browser saves the file itself
    async save({ filename, data }) { const a = document.createElement('a'); a.href = URL.createObjectURL(typeof data === 'string' ? new Blob(['\ufeff' + data], { type: 'text/csv' }) : data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
  };
  window.claude?.use?.('downloads').then(d => { downloads = d; const b = $('csv'); if (d && b) b.hidden = false; }, () => { });

  // ---------- data ----------
  async function useSet(id) {
    const s = S.sets.find(x => x.id === id); if (!s || s === S.set) return; play(false);
    try {
      if (!s.bars) { $('load').hidden = false; $('loadBar').hidden = false; $('loadUp').hidden = true; $('loadText').textContent = `Loading ${s.symbol}`; s.bars = s.builtin ? await builtin(p => $('loadBar').value = p) : await Store.bars(id); if (!s.bars) throw 0; }
    } catch (e) {
      if (e.message === '404') { S.sets = S.sets.filter(x => x !== s); if (S.sets.length) return useSet(S.sets[0].id); return noData(); } // this copy of the app has no built-in data
      $('loadBar').hidden = true; $('loadText').textContent = `${s.symbol} could not be loaded. Reload the page to try again.`; return;
    }
    if (S.set && S.set !== s && S.set.saved) S.set.bars = null; // keep one large file in memory
    S.set = s; S.agg = {}; S.pos = s.bars.t.length - 1; S.replay = chart.replay = false; loadManual(); s.from = s.bars.t[0]; s.to = s.bars.t.at(-1); Store.set('set', id);
    chart.b = null; chart.pip = pipOf(s.symbol, s.bars.c[0]); chart.baseSec = TF[s.tf]; chart.draws = Store.get('draw:' + id, []); chart.undoStack = []; chart.sel = -1;
    $('load').hidden = true; setTf(TF[S.tf] >= TF[s.tf] ? S.tf : s.tf, false); compute(); dataList();
  }
  function noData() {
    S.set = null; S.agg = {}; chart.b = null; S.replay = chart.replay = false; replayBar(); $('load').hidden = false; $('loadBar').hidden = true; $('loadUp').hidden = false; $('loadText').textContent = 'Add a price file from MetaTrader, Dukascopy or another source to see its chart.';
    $('now').textContent = ''; head(); compute(); dataList();
  }
  // The built-in EURUSD file holds whole-number steps from bar to bar, which makes it small.
  async function builtin(progress) {
    const r = await fetch('data/eurusd-m1.json'); if (!r.ok) throw new Error(r.status);
    const rd = r.body.getReader(), got = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; got.push(value); n += value.length; progress(Math.min(1, n / 3405606)); }
    const text = atob(JSON.parse(await new Blob(got).text()).parquet), raw = await readParquet(Uint8Array.from(text, c => c.charCodeAt(0)).buffer), m = raw.length, b = {}; for (const k of ['t', 'o', 'h', 'l', 'c', 'v', 's']) b[k] = new Float64Array(m);
    let t = 0, pc = 0; for (let i = 0; i < m; i++) { const q = raw[i]; t += q.t; const o = pc + q.o, c = o + q.c; b.t[i] = t * 60; b.o[i] = o / 1e5; b.c[i] = c / 1e5; b.h[i] = (Math.max(o, c) + q.h) / 1e5; b.l[i] = (Math.min(o, c) - q.l) / 1e5; b.v[i] = q.v; b.s[i] = q.s; pc = c; }
    return b;
  }
  $('fileZone').innerHTML = [['auto', 'Detect from the file'], ['utc', 'UTC'], ['broker', 'MetaTrader server, New York + 7 h'], ['est', 'EST without daylight saving'], ['America/New_York', 'New York'], ['Europe/London', 'London'], ...world.map(z => [z, z.replace(/_/g, ' ')])].map(z => `<option value="${z[0]}">${esc(z[1])}</option>`).join('');
  const readInWorker = (file, opts, progress) => new Promise((ok, no) => { const w = new Worker('worker.js'); w.onmessage = ({ data: d }) => { if (d.progress != null) return progress(d.progress); w.terminate(); d.error ? no(new Error(d.error)) : ok(d.result); }; w.onerror = e => { w.terminate(); e.preventDefault(); no(new Error('worker')); }; w.postMessage({ file, opts }); });
  const read = (f, o, p) => readInWorker(f, o, p).catch(e => e.message === 'worker' ? PriceFiles.readFile(f, o, p) : Promise.reject(e));
  const zoneNote = z => ({ utc: 'UTC', ny: 'New York', broker: 'MetaTrader server time', est: 'EST' })[z] || zoneName(z);
  async function addFiles(files) {
    const groups = {}, opts = { zone: $('fileZone').value, order: $('fileOrder').value }; let first = null;
    for (const f of files) {
      const li = document.createElement('li'); $('jobs').prepend(li); li.textContent = `Reading ${f.name}`;
      try { const r = await read(f, opts, p => li.textContent = `Reading ${f.name}, ${Math.round(p * 100)}%`), sy = PriceFiles.guessSymbol(f.name); (groups[sy + r.tf] ||= { symbol: sy, parts: [] }).parts.push(r); li.textContent = `${f.name}: ${r.bars.t.length.toLocaleString('en-US')} ${r.tf} bars read as ${r.source}, ${zoneNote(r.zone)}.` + (r.skipped ? ` ${r.skipped.toLocaleString('en-US')} rows could not be read and were left out.` : '') + (r.flat ? ` ${r.flat.toLocaleString('en-US')} empty closed-market bars were left out.` : ''); }
      catch (e) { li.className = 'err'; li.textContent = `${f.name}: ${e.message}`; }
    }
    for (const g of Object.values(groups)) {
      const p = g.parts, bars = p.length > 1 ? PriceFiles.merge(p.map(x => x.bars)) : p[0].bars, id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const meta = { id, symbol: g.symbol, tf: p[0].tf, digits: Math.max(...p.map(x => x.digits)), source: p[0].source, zone: p[0].zone, spread: p.some(x => x.spread), n: bars.t.length, from: bars.t[0], to: bars.t.at(-1) };
      const s = { ...meta, bars }; S.sets.push(s); first ||= s;
      try { await Store.saveData(meta, bars); s.saved = true; navigator.storage?.persist?.().catch(() => { }); } catch { toast(`${g.symbol} is ready to use, but this browser had no room to keep it after you close the page.`); }
    }
    if (first) await useSet(first.id); dataList();
  }
  function dataList() {
    $('dataList').innerHTML = S.sets.map(s => `<div class="item" data-id="${s.id}"><div>${s.builtin ? `<b style="font-size:16px">${esc(s.symbol)}</b>` : `<input id="n-${s.id}" value="${esc(s.symbol)}" maxlength="20" aria-label="Symbol name">`} <span>${s.tf}</span></div><div class="acts"><button class="btn ${s === S.set ? '' : 'go'}" data-a="open">${s === S.set ? 'On chart' : 'Open'}</button>${s.builtin ? '' : '<button class="btn" data-a="del">Delete</button>'}</div><p>${s.n.toLocaleString('en-US')} bars, ${range(s)}. ${esc(s.source)}, ${esc(zoneNote(s.zone))}.</p></div>`).join('') || '<p class="dim">No data yet.</p>';
  }
  $('dataList').onclick = async e => {
    const a = e.target.dataset.a, id = e.target.closest('.item')?.dataset.id; if (!a) return;
    if (a === 'open') { await useSet(id); location.hash = 'chart'; return; }
    if (e.target.textContent === 'Delete') { e.target.textContent = 'Confirm delete'; setTimeout(() => e.target.textContent = 'Delete', 4000); return; }
    const was = S.set?.id === id; S.sets = S.sets.filter(s => s.id !== id); Store.dropData(id).catch(() => { }); try { localStorage.removeItem('aifx:draw:' + id); localStorage.removeItem('aifx:man:' + id); } catch { } if (was) S.sets.length ? await useSet(S.sets[0].id) : noData(); dataList();
  };
  $('dataList').onchange = e => { const s = S.sets.find(x => x.id === e.target.closest('.item').dataset.id), v = e.target.value.trim().toUpperCase(); if (!v) { e.target.value = s.symbol; return; } s.symbol = v; const { bars, saved, ...meta } = s; Store.saveData(meta).catch(() => { }); if (s === S.set) { chart.pip = pipOf(v, s.bars.c[0]); head(); compute(); } };
  function dropzone(id, input, fn) { const d = $(id), i = $(input); i.onchange = () => { const f = [...i.files]; i.value = ''; if (f.length) fn(f); }; d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over'); d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); const f = [...e.dataTransfer.files]; if (f.length) fn(f); }; }
  dropzone('dataDrop', 'dataFile', addFiles);

  // ---------- trade sheets ----------
  async function addTrades(files) {
    let last = null; for (const f of files) {
      const li = document.createElement('li'); $('tradeJobs').prepend(li);
      try { for (const t of await Trades.read(f)) { S.lists.push(last = { id: 'own' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), ...t }); li.textContent += `${t.name}: ${t.rows.length} trades read.` + (t.bad.length ? ` Rows ${t.bad.slice(0, 12).join(', ')}${t.bad.length > 12 ? ' and more' : ''} had no date or no Buy or Sell and were left out.` : '') + ' '; } }
      catch (e) { li.className = 'err'; li.textContent = `${f.name}: ${e.message}`; }
    }
    if (!last) return; Store.set('trades', S.lists); if (!Store.get('trades', []).some(l => l.id === last.id)) toast('These trades are ready to use, but this browser had no room to keep them after you close the page.');
    listOptions(); tradeList(); $('strategy').value = last.id; $('strategy').onchange();
  }
  dropzone('tradeDrop', 'tradeFile', addTrades);
  $('sheetGet').onclick = async () => { try { const q = await fetch('data/trade-sheet.xlsx'); if (!q.ok || !downloads) throw 0; await downloads.save({ filename: 'my-trades.xlsx', data: await q.blob() }); } catch { toast('The sheet was not saved.'); } };
  function tradeList() { $('tradeList').innerHTML = S.lists.map(l => `<div class="item" data-id="${l.id}"><b>${esc(l.name)}</b><div class="acts"><button class="btn go" data-a="open">Show on chart</button><button class="btn" data-a="del">Delete</button></div><p>${l.rows.length} trades, ${date(Math.min(...l.rows.map(q => q.day)) * 86400)} to ${date(Math.max(...l.rows.map(q => q.day)) * 86400)}.</p></div>`).join('') || '<p class="dim">No trade sheets yet.</p>'; }
  $('tradeList').onclick = e => {
    const a = e.target.dataset.a, id = e.target.closest('.item')?.dataset.id; if (!a) return;
    if (a === 'open') { $('strategy').value = id; $('strategy').onchange(); const t = S.result?.trades?.[0]; if (t) showTrade(t, TF.M15 < TF[S.set.tf] ? S.set.tf : 'M15'); else location.hash = 'chart'; return; }
    if (e.target.textContent === 'Delete') { e.target.textContent = 'Confirm delete'; setTimeout(() => e.target.textContent = 'Delete', 4000); return; }
    const was = $('strategy').value; S.lists = S.lists.filter(l => l.id !== id); Store.set('trades', S.lists); listOptions(); tradeList(); $('strategy').value = was === id ? '' : was; if (was === id) $('strategy').onchange();
  };

  // ---------- strategy documents ----------
  $('docFor').innerHTML = own.map(opt).join('') + '<option value="">Another strategy</option>';
  dropzone('docDrop', 'docFile', async files => {
    $('docMsg').textContent = '';
    for (const f of files) { if (!/\.(pdf|docx?|xlsx?|txt|md|rtf|csv)$/i.test(f.name)) { $('docMsg').textContent = `${f.name} is not a PDF, Word, Excel or text file.`; continue; } const d = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: f.name, size: f.size, at: Date.now(), strategy: $('docFor').value, file: f }; try { await Store.saveDoc(d); S.docs.push(d); } catch { $('docMsg').textContent = `${f.name} could not be kept in this browser.`; } }
    docList();
  });
  function docList() { $('docList').innerHTML = S.docs.map(d => `<div class="item" data-id="${d.id}"><b>${esc(d.name)}</b><div class="acts"><button class="btn">Delete</button></div><p>${esc(own.find(s => s.id === d.strategy)?.name || 'Another strategy')}, ${d.size > 1e6 ? (d.size / 1e6).toFixed(1) + ' MB' : Math.ceil(d.size / 1e3) + ' KB'}, added ${new Date(d.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p></div>`).join('') || '<p class="dim">No documents yet.</p>'; }
  $('docList').onclick = e => { if (e.target.tagName !== 'BUTTON') return; if (e.target.textContent === 'Delete') { e.target.textContent = 'Confirm delete'; setTimeout(() => e.target.textContent = 'Delete', 4000); return; } const id = e.target.closest('.item').dataset.id; S.docs = S.docs.filter(d => d.id !== id); Store.dropDoc(id).catch(() => { }); docList(); };

  // ---------- pages ----------
  const VIEWS = { chart: 'chart', journal: 'journal', 'upload-data': 'data', 'upload-strategy': 'strategy', 'upload-trades': 'trades' }; let view = 'chart';
  function show() { const h = location.hash.slice(1), v = VIEWS[h] || 'chart'; view = v; closePop(); for (const n of Object.values(VIEWS)) $('view-' + n).hidden = n !== v; if (v !== 'chart') play(false); if (v === 'journal') journal(); if (v === 'data') dataList(); if (v === 'trades') tradeList(); if (v === 'strategy') docList(); if (v === 'chart') chart.paint(); }
  addEventListener('hashchange', show);
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { closePop(); if (chart.tool !== 'cursor') setTool('cursor'); return; }
    if (view !== 'chart' || e.target.closest('input,select,textarea') || e.metaKey && e.key !== 'z') return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); chart.undo(); } else if (e.key === 'Delete' || e.key === 'Backspace') chart.remove(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === ' ' && !e.target.closest('button,a')) { e.preventDefault(); $('play').click(); }
  });

  (async () => {
    S.tf = TF[Store.get('tf')] ? Store.get('tf') : 'M1';
    S.sets = [{ id: 'eurusd-m1', symbol: 'EURUSD', tf: 'M1', digits: 5, builtin: true, source: 'Built in', zone: 'utc', spread: true, n: 743502, from: 1734912000, to: 1798017300 }];
    head(); drawStats(); show();
    try { S.sets.push(...(await Store.metas()).map(m => ({ ...m, saved: true }))); S.docs = await Store.docs(); if (view === 'strategy') docList(); } catch { }
    const last = Store.get('set'); await useSet(S.sets.some(s => s.id === last) ? last : 'eurusd-m1'); show();
  })();
}
