/* The strategies in the dropdown.

   A strategy is { id, name, tf, uses, ready, init(ctx), onBar(ctx) }.
   onBar runs each time a bar of `tf` closes while no trade is open. It may return an order:
     { side: 'BUY' | 'SELL', sl: price, tp: price | rr: number, tag: any,
       type: 'market' | 'limit' | 'stop', entry: price, expires: bars,   // limit and stop only
       beAt: R at which the stop moves to entry, remarks: text for the journal,
       cancelAt: price that drops the order if it is reached before the fill,
       until: time (seconds, UTC) from which the order may no longer fill }
   Returning false cancels an order that is still waiting; null leaves it. ctx.trades holds the closed trades.
   multi: true lets several trades be open at once. onBar then runs on every bar and returns the list of all orders
   that should be waiting, each with its own tag; a tag that has been traded is not traded again.
   trend: true (with multi) offers the Trend only switch, which leaves out the orders marked turned: true.
   risk: the strategy's own risk per trade in %, used until the user picks another in the settings.
   ctx.bars(tf) gives { t, o, h, l, c, v } arrays and ctx.last(tf) the last CLOSED bar in them,
   so a rule that reads up to ctx.last never sees the future.

   ready:false keeps a strategy in the list with empty results. The LC strategies are switched on by lc.js, and jeafx.js, london.js and pullback.js add their own. */
(function (G) {
  function ema(x, n) { const r = new Float64Array(x.length), k = 2 / (n + 1); r[0] = x[0]; for (let i = 1; i < x.length; i++) r[i] = r[i - 1] + (x[i] - r[i - 1]) * k; return r; }
  function atr(b, n) { const r = new Float64Array(b.c.length); r[0] = b.h[0] - b.l[0]; for (let i = 1; i < r.length; i++) { const tr = Math.max(b.h[i], b.c[i - 1]) - Math.min(b.l[i], b.c[i - 1]); r[i] = r[i - 1] + (tr - r[i - 1]) / Math.min(n, i + 1); } return r; }

  G.Strategies = [
    { id: 'lc-2a', name: 'LC-2A', ready: false },
    { id: 'lc-1', name: 'LC-1', ready: false },
    { id: 'lc-1-swing', name: 'LC-1 Swing', tf: 'M15', ready: false },
    { id: 'lc-2a-swing', name: 'LC-2A Swing', tf: 'M15', ready: false },
    { id: 'lc-2b-swing', name: 'LC-2B Swing', tf: 'M15', ready: false },
    {
      id: 'sample-ema', name: 'Sample: EMA 20/50 cross', sample: true, ready: true, tf: 'M15', uses: [],
      init(ctx) { const b = ctx.bars('M15'); ctx.fast = ema(b.c, 20); ctx.slow = ema(b.c, 50); ctx.atr = atr(b, 14); },
      onBar(ctx) {
        const i = ctx.last('M15'), b = ctx.bars('M15');
        if (i < 60) return null;
        const up = ctx.fast[i] > ctx.slow[i], was = ctx.fast[i - 1] > ctx.slow[i - 1];
        if (up === was) return null;
        return { side: up ? 'BUY' : 'SELL', type: 'market', sl: b.c[i] + (up ? -2 : 2) * ctx.atr[i], rr: 2, beAt: 1.2, remarks: up ? 'Cross up' : 'Cross down' };
      }
    }
  ];
  G.Indicators = { ema, atr };
})(globalThis);
