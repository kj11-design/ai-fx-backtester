/* London M15: only the M15 chart, entries from 02:00 to 05:00 New York time.
   Loads after lc.js and uses its market structure.

   Everything is written for buys. Sells run the same code on a mirrored chart (every price times -1).
   The orders are worked out once, bar by bar, from closed bars only. */
(function (G) {
  const { TF, offsetOf } = G.Core, { fractal, structure, mirror } = G.LC, NY = 'America/New_York';
  const FIB = 0.7, FROM = 2 * 60, TO = 5 * 60, BUFFER = 0, RISK = 1; // minutes of the New York day; pips; %

  // out[i] lists every order that should be waiting after bar i closed.
  function scan(b, buffer, d, out) {
    const s = structure(b, fractal(b), true), breaks = new Map(s.up.map(e => [e.i, e])); let leg = null, id = 0;
    for (let i = 0; i < b.t.length; i++) {
      const h = b.h[i], l = b.l[i], close = b.t[i] + TF.M15, ny = Math.floor((close + offsetOf(NY, close)) / 60) % 1440, open = ny >= FROM && ny < TO;
      if (leg) {
        if (leg.touch && h >= leg.top || l <= leg.low) leg = null; // the setup is over: back at the high, or through the low
        else if (!leg.touch) { leg.top = Math.max(leg.top, h); leg.touch = l <= leg.top - FIB * (leg.top - leg.low); }
        if (leg && !open && (leg.touch || leg.sent)) leg = null; // 0.7 was reached outside the session, or the session ended without a fill
      }
      const e = breaks.get(i);
      if (e) { let top = b.h[e.lowI]; for (let k = e.lowI; k <= i; k++) top = Math.max(top, b.h[k]); leg = { id: ++id, low: b.l[e.lowI], lowI: e.lowI, bos: i, top, touch: false, sent: false, turned: s.tr[i - 1] !== 1, why: s.tr[i - 1] === 1 ? 'BOS with the trend' : 'BOS that turned the trend' }; }
      // 0.7 reached in the candle that closes at 02:00 still counts as before the session.
      if (leg && open && ny < FROM + 15 && leg.touch && !leg.sent) leg = null;
      if (leg && open) {
        leg.sent = true;
        out[i] = [...out[i] || [], { side: d > 0 ? 'BUY' : 'SELL', type: 'limit', entry: (leg.top - FIB * (leg.top - leg.low)) * d, sl: (leg.low - buffer) * d, tp: leg.top * d, cancelAt: leg.touch ? leg.top * d : null, until: close + (TO - ny) * 60, tag: `${d}:${leg.id}`, remarks: leg.why, turned: leg.turned,
          why: { low: leg.low * d, lowT: b.t[leg.lowI], top: leg.top * d, bosT: b.t[leg.bos] } }];
      }
    }
  }

  G.Strategies.splice(G.Strategies.findIndex(s => s.sample), 0, {
    id: 'london-m15', name: 'London M15', ready: true, multi: true, trend: true, risk: RISK, tf: 'M15', uses: [],
    init(ctx) { const b = ctx.bars('M15'), z = BUFFER * ctx.pip; ctx.sig = {}; scan(b, z, 1, ctx.sig); scan(mirror(b), z, -1, ctx.sig); },
    onBar: ctx => ctx.sig[ctx.last('M15')] || []
  });
})(globalThis);
