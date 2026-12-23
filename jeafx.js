/* JeaFX HTF (H4, then M15) and JeaFX LTF (H1, then M5). Loads after lc.js and uses its market structure.

   Everything is written for buys. Sells run the same code on a mirrored chart (every price times -1).
   The orders are worked out once, bar by bar, from closed bars only. */
(function (G) {
  const { fractal, structure, mirror } = G.LC, FIB = 0.7, RR = 3;
  const BUFFER = { EURUSD: 2, GBPUSD: 3, USDJPY: 3, GBPJPY: 3, XAUUSD: 30 }; // pips beyond the internal low
  // A fair value gap from bar a to bar z: three candles where the low of the third is above the high of the first.
  const gap = (b, a, z) => { for (let k = a + 2; k <= z; k++) if (b.l[k] > b.h[k - 2]) return true; return false; };

  // out[i] lists every order that should be waiting after LTF bar i closed.
  function scan(L, H, buffer, d, out) {
    const hs = structure(H, fractal(H), true), breaks = new Map(hs.up.map(e => [e.i, e])), fh = fractal(L).formedH, n = L.t.length;
    const highs = []; // fractal highs of the LTF, in the order they formed
    let leg = null, m = -1, id = 0;

    for (let i = 0; i < n; i++) {
      const h = L.h[i], l = L.l[i], c = L.c[i];
      if (fh[i] >= 0) highs.push(fh[i]);
      if (leg) {
        if (!leg.touch) { leg.top = Math.max(leg.top, h); if (l <= leg.top - FIB * (leg.top - leg.low)) leg.touch = true; }
        else if (h >= leg.top) leg = null; // back at the HTF high: the setup is over
      }
      if (leg && c < leg.low) leg = null; // the POI failed
      if (leg && leg.touch) {
        if (!leg.in || l < leg.in.p) { // a new lowest low in the POI, and the last fractal high before it
          let q = highs.length - 1; while (q >= 0 && highs[q] >= i) q--;
          leg.in = { p: l, i, ref: q < 0 ? Infinity : L.h[highs[q]], hi: h, bos: -1, ok: false };
        }
        const s = leg.in; s.hi = Math.max(s.hi, h);
        if (s.bos < 0 && c > s.ref) { s.bos = i; s.id = ++id; }
        if (s.bos >= 0 && !s.ok && i <= s.bos + 1) s.ok = gap(L, s.i, i);
        if (s.ok && leg.ok) {
          const entry = s.hi - FIB * (s.hi - s.p), sl = s.p - buffer;
          (out[i] ||= []).push({ side: d > 0 ? 'BUY' : 'SELL', type: 'limit', entry: entry * d, sl: sl * d, rr: RR, cancelAt: leg.top * d, tag: `${d}:${s.id}`,
            remarks: leg.why, turned: leg.turned, why: { low: leg.low * d, lowT: H.t[leg.lowI], top: leg.top * d, bosT: H.t[leg.bos], inT: L.t[s.i], inP: s.p * d, ref: s.ref * d, ibosT: L.t[s.bos], hi: s.hi * d } });
        }
      }

      // Higher bars that closed together with this one.
      const done = i + 1 < n ? L.i0[i + 1] : Infinity;
      while (m + 2 < H.t.length && H.i0[m + 2] <= done) {
        m++;
        if (leg && !leg.ok) { if (m === leg.bos + 1 && gap(H, leg.lowI, m)) leg.ok = true; else leg = null; }
        const e = breaks.get(m); if (!e) continue;
        let top = H.h[e.lowI]; for (let k = e.lowI; k <= m; k++) top = Math.max(top, H.h[k]);
        leg = { low: H.l[e.lowI], lowI: e.lowI, bos: m, top, touch: false, in: null, ok: gap(H, e.lowI, m), turned: hs.tr[m - 1] !== 1, why: hs.tr[m - 1] === 1 ? 'BOS with the trend' : 'BOS that turned the trend' };
      }
    }
  }

  const strategy = (id, name, htf, ltf) => ({
    id, name, ready: true, multi: true, trend: true, risk: 1, tf: ltf, uses: [htf],
    init(ctx) {
      const L = ctx.bars(ltf), H = ctx.bars(htf), key = Object.keys(BUFFER).find(k => String(ctx.symbol).toUpperCase().includes(k)), buffer = (BUFFER[key] || 2) * ctx.pip; ctx.sig = {};
      scan(L, H, buffer, 1, ctx.sig); scan(mirror(L), mirror(H), buffer, -1, ctx.sig);
    },
    onBar: ctx => ctx.sig[ctx.last(ltf)] || []
  });
  G.Strategies.splice(G.Strategies.findIndex(s => s.sample), 0, strategy('jeafx-htf', 'JeaFX HTF', 'H4', 'M15'), strategy('jeafx-ltf', 'JeaFX LTF', 'H1', 'M5'));
})(globalThis);
