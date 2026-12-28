/* H1 Pullback: with the H1 trend, entries only on the candles that open from 08:00 to 11:00 New York time.
   A pullback candle touches the EMA 20 and closes back on the trend side of it, in the direction of the trend.
   The stop is 3 ATR and the target 1 ATR, so most trades win but one loss costs three wins: it needs over 75% to pay.

   Loads after strategies.js. Everything is read from closed bars only. */
(function (G) {
  const { offsetOf } = G.Core, { ema, atr } = G.Indicators, NY = 'America/New_York';
  const FAST = 20, SLOW = 50, ATR = 14, STOP = 3, TARGET = 1, FROM = 8, TO = 12, WARMUP = 200, MIN_ATR = 3; // hours of the New York day; bars; pips

  G.Strategies.splice(G.Strategies.findIndex(s => s.sample), 0, {
    id: 'h1-pullback', name: 'H1 Pullback', ready: true, tf: 'H1', uses: [],
    init(ctx) { const b = ctx.bars('H1'); ctx.fast = ema(b.c, FAST); ctx.slow = ema(b.c, SLOW); ctx.atr = atr(b, ATR); },
    onBar(ctx) {
      const i = ctx.last('H1'), b = ctx.bars('H1');
      if (i <= WARMUP) return null;
      const hour = Math.floor((b.t[i] + offsetOf(NY, b.t[i])) / 3600) % 24;
      if (hour < FROM || hour >= TO) return null;
      const e = ctx.fast[i], up = e > ctx.slow[i], c = b.c[i], o = b.o[i];
      if (up ? !(b.l[i] <= e && c > e && c > o) : !(b.h[i] >= e && c < e && c < o)) return null;
      const stop = STOP * Math.max(ctx.atr[i], MIN_ATR * ctx.pip);
      return { side: up ? 'BUY' : 'SELL', type: 'market', sl: c + (up ? -stop : stop), rr: TARGET / STOP, remarks: up ? 'Pullback in an uptrend' : 'Pullback in a downtrend' };
    }
  });
})(globalThis);
