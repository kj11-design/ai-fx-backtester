/* The five LC strategies. Loads after strategies.js and fills in the LC entries there.

   Everything is written for buys. Sells run the same code on a mirrored chart (every price times -1).
   Signals are worked out once, bar by bar, from closed bars only. */
(function (G) {
  const { TF, offsetOf } = G.Core, UK = 'Europe/London';
  const mirror = b => { const n = x => Float64Array.from(x, v => -v); return { t: b.t, i0: b.i0, o: n(b.o), h: n(b.l), l: n(b.h), c: n(b.c) }; };
  const lowest = (b, a, z) => { let k = a; for (let i = a + 1; i <= z; i++) if (b.l[i] < b.l[k]) k = i; return k; };
  const highest = (b, a, z) => { let k = a; for (let i = a + 1; i <= z; i++) if (b.h[i] > b.h[k]) k = i; return k; };

  // Fractal highs and lows: a high forms when the next candle fails to break the previous candle's high (equal counts as failing).
  // up[]: wick breaks of the last fractal high, each with the lowest low that caused it. dn: bars that broke the last fractal low
  // while the fractal structure was up. formedH[i]: index of the fractal high that formed at bar i, or -1. lows: fractal lows.
  function fractal(b) {
    const n = b.t.length, up = [], chochDn = new Uint8Array(n), formedH = new Int32Array(n).fill(-1), formedL = new Int32Array(n).fill(-1), lows = [];
    let dir = 1, ext = 0, H = null, L = null, ft = 0;
    const setH = (k, i) => { H = { p: b.h[k], i: k, hit: false }; formedH[i] = k; }, setL = (k, i) => { L = { p: b.l[k], i: k, hit: false }; formedL[i] = k; lows.push({ i: k, at: i, p: b.l[k] }); };
    for (let i = 1; i < n; i++) {
      const brkU = () => { if (H && !H.hit && b.h[i] > H.p) { H.hit = true; const k = lowest(b, H.i, i); up.push({ i, lowI: k, p: b.l[k], choch: ft !== 1 }); ft = 1; } };
      const brkD = () => { if (L && !L.hit && b.l[i] < L.p) { L.hit = true; if (ft !== -1) chochDn[i] = 1; ft = -1; } };
      if (b.c[i] < b.o[i]) { brkU(); brkD(); } else { brkD(); brkU(); }
      if (dir === 1) {
        if (b.h[i] > b.h[ext]) ext = i;
        if (b.h[i] <= b.h[i - 1] || L && b.l[i] < L.p) { const k = ext; setH(k, i); dir = -1; ext = k < i ? lowest(b, k + 1, i) : i; }
      } else {
        if (b.l[i] < b.l[ext]) ext = i;
        if (b.l[i] >= b.l[i - 1] || H && b.h[i] > H.p) { const k = ext; setL(k, i); dir = 1; ext = k < i ? highest(b, k + 1, i) : i; }
      }
    }
    return { up, chochDn, chochUp: up.reduce((a, e) => { if (e.choch) a[e.i] = 1; return a; }, new Uint8Array(n)), formedH, formedL, lows };
  }

  // Swing or internal structure. A break needs a body close. A swing high counts once price has retraced:
  // for the swing, a fractal CHoCH the other way; for the internal structure, a fractal high.
  // Per bar: tr (trend), s (strong point), e (running far end), d (deepest price of the pullback since e), bk (1 once price has retraced from e). up[], dn[]: breaks upward and downward.
  function structure(b, f, swing) {
    const n = b.t.length, tr = new Int8Array(n), s = new Float64Array(n), e = new Float64Array(n), d = new Float64Array(n), bk = new Uint8Array(n), up = [], dn = [];
    let T = 0, S = 0, E = null, back = false, deep = 0, fh = -1, fl = -1;
    for (let i = 0; i < n; i++) {
      const { [i]: h } = b.h, { [i]: l } = b.l, { [i]: c } = b.c;
      if (T === 0) {
        if (fh >= 0 && c > b.h[fh]) { const k = lowest(b, fh, i); T = 1; S = b.l[k]; E = { p: h, i }; deep = l; up.push({ i, lowI: k }); }
        else if (fl >= 0 && c < b.l[fl]) { const k = highest(b, fl, i); T = -1; S = b.h[k]; E = { p: l, i }; deep = h; dn.push({ i, highI: k }); }
        if (fh < 0) fh = f.formedH[i]; if (fl < 0) fl = f.formedL[i];
      } else if (T === 1) {
        if (c < S) { dn.push({ i, highI: highest(b, E.i, i) }); T = -1; S = Math.max(E.p, h); E = { p: l, i }; back = false; deep = h; }
        else if (back && c > E.p) { const k = lowest(b, E.i, i); S = b.l[k]; E = { p: h, i }; back = false; deep = l; up.push({ i, lowI: k }); }
        else {
          if (h > E.p) { if (back) E.p = h; else { E = { p: h, i }; deep = l; } }
          if (l < deep) deep = l;
          if (!back && (swing ? f.chochDn[i] && E.i < i : f.formedH[i] >= E.i)) back = true;
        }
      } else {
        if (c > S) { const k = lowest(b, E.i, i); T = 1; S = b.l[k]; E = { p: h, i }; back = false; deep = l; up.push({ i, lowI: k }); }
        else if (back && c < E.p) { const k = highest(b, E.i, i); S = b.h[k]; E = { p: l, i }; back = false; deep = h; dn.push({ i, highI: k }); }
        else {
          if (l < E.p) { if (back) E.p = l; else { E = { p: l, i }; deep = h; } }
          if (h > deep) deep = h;
          if (!back && (swing ? f.chochUp[i] && E.i < i : f.formedL[i] >= E.i)) back = true;
        }
      }
      tr[i] = T; s[i] = S; e[i] = E ? E.p : 0; d[i] = deep; bk[i] = back ? 1 : 0;
    }
    return { tr, s, e, d, bk, up, dn };
  }

  // Pivot zone: the last down candle before the move up from `low`; the thrust has to close above it by bar `end`.
  function pivotZone(b, low, end) {
    let z = low; while (z >= 0 && z > low - 10 && b.c[z] >= b.o[z]) z--;
    if (z < 0 || b.c[z] >= b.o[z]) return null;
    for (let k = z + 1; k <= end; k++) { if (b.c[k] > b.h[z]) return { z, k, hi: b.h[z], lo: b.l[z] }; if (k > low && b.c[k] < b.o[k]) z = k; }
    return null;
  }

  // Works out the orders for buys on the chart it is given. out[i] lists what may wait after LTF bar i closed.
  function scan(L, M, H, r, pip, d, out) {
    const fl = fractal(L), fm = fractal(M), sw = structure(M, fm, true), inn = structure(M, fm, false), hs = H.map(b => structure(b, fractal(b), true).tr);
    const neg = mirror(L), n = L.t.length, secL = TF[r.ltf], half = pip / 2;
    const breaks = {}; // MTF bar -> what broke upward there
    const note = (list, why, rank) => { for (const e of list) (breaks[e.i] ||= []).push({ low: e.lowI, why, rank }); };
    note(fm.up.filter(e => e.choch), 'CHoCH', 0); note(inn.up, 'i-BOS', 1); note(sw.up, 'BOS', 2);

    // The lows whose sweep is the liquidation, by the bar that makes each one known.
    const known = {}, add = (at, x) => (known[at] ||= []).push(x);
    if (r.sweep === 'PBID') for (const e of fl.up) { if (e.choch) add(e.i, { p: e.p, i: e.lowI, at: e.i }); }
    if (r.sweep === 'LID') for (const e of fl.up) add(e.i, { p: e.p, i: e.lowI, at: e.i });
    if (r.sweep === 'candle') for (let i = 0; i < n; i++) if (L.c[i] < L.o[i]) add(i, { p: L.l[i], i, at: i });
    if (r.sweep === 'equal') for (let q = 1; q < fl.lows.length; q++) for (let w = q - 1; w >= 0 && w > q - 12; w--) {
      const a = fl.lows[w], b = fl.lows[q]; if (Math.abs(a.p - b.p) <= pip * 1.0001) { add(b.at, { p: Math.min(a.p, b.p), i: a.i, at: b.at }); break; } if (a.p < b.p) break; // a lower low sits in between
    }
    let lastHigh = -1; // the nearest fractal high, where the drop that made the sweep began
    let zones = [], stack = [], m = -1, hk = H.map(() => -1), ch = 0, pbid = -1, id = 0;
    const seen = new Set(), bias = () => hk.every((k, q) => k >= 0 && hs[q][k] === 1);
    // Phase from the MTF swing and internal trend. The low of the pullback has to be past 50% for A, the zone itself for B and C.
    const phase = (z, low) => {
      if (m < 0 || !sw.tr[m]) return null; const S = sw.tr[m], I = inn.tr[m], mid = (sw.s[m] + sw.e[m]) / 2;
      if (S === 1 && I === 1) return Math.min(sw.d[m], low) <= mid ? 'A' : null;
      if (S === 1 && I === -1) return z.hi <= mid ? 'B' : null;
      return S === -1 && I === 1 && z.hi <= mid ? 'C' : null;
    };

    for (let i = 1; i < n; i++) {
      const h = L.h[i], l = L.l[i], c = L.c[i];
      const swept = []; while (stack.length && stack[stack.length - 1].p > l) swept.push(stack.pop());
      while (ch < fl.up.length && fl.up[ch].i <= i) { if (fl.up[ch].choch) pbid = Math.max(pbid, fl.up[ch].lowI); ch++; }
      if (fl.formedH[i - 1] >= 0) lastHigh = fl.formedH[i - 1];
      const keep = [], close = L.t[i] + secL;
      for (const z of zones) {
        if (z.ord && h >= z.ord) continue; // the entry has been taken, or came while entries were not allowed
        if (h > z.top) { if (z.touch) continue; z.top = h; z.topI = i; z.liq = null; z.from = -1; }
        const q = z.liq;
        if (q && q.i < i) {
          if (r.check === 'PBL') {
            if (q.back && l < q.low) { z.liq = null; z.from = i; } // back at the supply that caused the sweep, then a new low
            else { if (!q.back && h >= q.pbl) q.back = true; if (l < q.low) q.low = l; }
          } else if (!z.touch && l > z.hi && h > L.h[i - 1]) z.liq = null; // early entry: a candle high broke before the POI
        }
        if (!z.touch || l <= z.hi) for (const x of swept) { // the sweep comes before the POI is touched, or inside it
          const right = x.i >= z.topI, left = x.i > z.origin && x.i < z.topI && x.at <= z.topI;
          if (!(r.sweep === 'PBID' || r.sweep === 'equal' ? right : left) || x.i <= z.from) continue;
          let pbl = Infinity; if (r.check === 'PBL') { const k = lastHigh > Math.max(x.i, z.topI) ? lastHigh : highest(L, Math.max(x.i, z.topI), i), s = pivotZone(neg, k, i); pbl = s ? -s.hi : L.h[k]; }
          if (!z.liq || z.liq.i < i || x.i > z.liq.x) z.liq = { i, x: x.i, low: l, pbl, back: false };
        }
        if (!z.touch && l <= z.hi) {
          z.phase = bias() && phase(z, l); if (!z.phase) continue; z.touch = i;
          z.disc = z.hi <= (sw.s[m] + sw.e[m]) / 2; z.ext = !zones.some(y => y !== z && y.hi < z.hi && !y.touch && y.lo >= Math.min(sw.s[m], sw.e[m]));
        }
        if (c < z.lo) continue; // the POI failed
        z.ord = 0;
        if (z.touch && z.liq && bias()) {
          const ok = !r.bonus || pbid < z.topI && i - z.liq.x <= 120 && z.disc && z.ext;
          if (ok) {
            z.ord = h + half;
            const uk = Math.floor((close + offsetOf(UK, close)) / 60) % 1440;
            if (r.hours.some(([a, b]) => uk >= a && uk < b)) {
              const sl = z.ord - Math.max(z.ord - l + half, 2 * pip);
              (out[i] ||= []).push({ side: d > 0 ? 'BUY' : 'SELL', type: 'stop', entry: z.ord * d, sl: sl * d, rr: r.rr, tag: `${d}:${z.id}`, touch: z.touch, why: { hi: z.hi * d, lo: z.lo * d, zt: L.t[z.origin], liq: L.t[z.liq.i], from: L.t[z.liq.x], tt: L.t[z.touch], top: z.top * d, topT: L.t[z.topI] }, remarks: `Phase ${z.phase}, ${z.why}${z.disc ? ', discount' : ''}${z.ext ? ', extreme' : ''}` });
            }
          }
        }
        keep.push(z);
      }
      zones = keep;
      for (const x of known[i] || []) { let k = x.i + 1; while (k <= i && L.l[k] >= x.p) k++; if (k <= i) continue; let q = stack.length; while (q && stack[q - 1].p > x.p) q--; stack.splice(q, 0, x); } // lowest first

      // Higher bars that closed together with this one.
      const done = i + 1 < n ? L.i0[i + 1] : Infinity;
      H.forEach((b, q) => { while (hk[q] + 2 < b.t.length && b.i0[hk[q] + 2] <= done) hk[q]++; });
      while (m + 2 < M.t.length && M.i0[m + 2] <= done) {
        m++;
        for (const x of (breaks[m] || []).sort((a, b) => b.rank - a.rank)) {
          const z = pivotZone(M, x.low, m); if (!z || seen.has(z.z)) continue;
          let used = false; for (let k = z.k + 1; k <= m; k++) if (M.l[k] <= z.hi) used = true;
          if (used) continue; seen.add(z.z);
          let a = i; while (a > 0 && L.t[a] > M.t[z.z]) a--;
          const top = highest(L, a, i); zones.push({ id: ++id, hi: z.hi, lo: z.lo, why: x.why, origin: a, top: L.h[top], topI: top, liq: null, from: -1, touch: 0, ord: 0 });
        }
      }
      if (zones.length > 300) zones = zones.slice(-300);
    }
  }

  const ukDay = t => Math.floor((t + offsetOf(UK, t)) / 86400);
  function strategy(id, r) {
    const base = G.Strategies.find(s => s.id === id);
    Object.assign(base, {
      ready: true, tf: r.ltf, uses: [r.mtf, ...r.htf],
      init(ctx) {
        const L = ctx.bars(r.ltf), M = ctx.bars(r.mtf), H = r.htf.map(t => ctx.bars(t)); ctx.sig = {};
        scan(L, M, H, r, ctx.pip, 1, ctx.sig); scan(mirror(L), mirror(M), H.map(mirror), r, ctx.pip, -1, ctx.sig);
      },
      onBar(ctx) {
        const i = ctx.last(r.ltf), list = ctx.sig[i]; if (!list) return false;
        const day = ukDay(ctx.bars(r.ltf).t[i] + TF[r.ltf]); let lost = 0;
        for (let k = ctx.trades.length - 1; k >= 0 && ukDay(ctx.trades[k].t1) >= day; k--) if (ctx.trades[k].result === 'SL') lost++;
        if (lost >= r.losses) return false;
        return list.filter(o => !ctx.trades.some(t => t.tag === o.tag)).sort((a, b) => b.touch - a.touch)[0] || false;
      }
    });
  }
  const at = (h, m = 0) => h * 60 + m;
  const day = { ltf: 'M5', mtf: 'M15', htf: ['H4'], rr: 3, losses: 3, check: 'PBL', hours: [[at(7), at(10)], [at(12), at(16)]] };
  const swing = { ltf: 'M15', mtf: 'H1', htf: ['H4', 'D1'], rr: 2, losses: 2, check: 'early', hours: [[at(7), at(10, 30)], [at(12), at(15, 30)]] };
  strategy('lc-2a', { ...day, sweep: 'PBID' });
  strategy('lc-1', { ...day, sweep: 'LID', bonus: true });
  strategy('lc-1-swing', { ...swing, sweep: 'candle' });
  strategy('lc-2a-swing', { ...swing, sweep: 'PBID' });
  strategy('lc-2b-swing', { ...swing, sweep: 'equal' });
  G.LC = { fractal, structure, pivotZone, scan, mirror };
})(globalThis);
