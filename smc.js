/* SMC Tools: order blocks, fair value gaps, breaks of structure and the premium and discount zones shown on the chart.
   Worked out from closed candles only. Every item says at which candle it became known (at), so a replay never shows one early. */
(function (G) {
  const { fractal, structure, pivotZone, mirror } = G.LC;

  // Returns { breaks, blocks, gaps, swings, sw } for the bars of one timeframe.
  // breaks: { at, up, turn, p, from }: turn is a CHoCH, otherwise a BOS; the line runs at price p from candle `from`.
  // blocks and gaps: { at, up, from, hi, lo, end }: end is the candle that finished the zone, or -1.
  // A block with flip set is a flip zone: the demand or supply where the move that made a CHoCH began.
  // swings: { at, k, high, p, name }: the swing high or low at candle k, named HH, HL, LH or LL.
  function compute(b) {
    const n = b.t.length, sw = structure(b, fractal(b), true), neg = mirror(b), breaks = [], blocks = [], gaps = [], swings = [];
    const back = (a, p, i) => { let k = i; while (k > 0 && a[k] !== p) k--; return k; }; // the candle that made a level

    for (const up of [true, false]) for (const e of up ? sw.up : sw.dn) {
      const i = e.i, was = sw.tr[i - 1], start = up ? e.lowI : e.highI, z = up ? pivotZone(b, start, i) : pivotZone(neg, start, i);
      if (was) { const turn = was !== (up ? 1 : -1), p = turn ? sw.s[i - 1] : sw.e[i - 1]; breaks.push({ at: i, up, turn, p, from: back(up ? b.h : b.l, p, i - 1) }); }
      if (was === (up ? 1 : -1)) swings.push({ at: i, k: breaks[breaks.length - 1].from, high: up }); // the far end that was broken
      swings.push({ at: i, k: start, high: !up }); // where the move that broke it began
      if (z) blocks.push({ at: i, up, from: z.z, hi: b.h[z.z], lo: b.l[z.z], end: -1, flip: was === (up ? -1 : 1) });
    }
    breaks.sort((x, y) => x.at - y.at); blocks.sort((x, y) => x.at - y.at);

    // Each swing point is named by the one of its kind before it.
    swings.sort((x, y) => x.at - y.at || x.k - y.k); const prev = {};
    for (const x of swings) { x.p = x.high ? b.h[x.k] : b.l[x.k]; const q = prev[x.high]; x.name = q == null ? '' : (x.p > q ? 'H' : 'L') + (x.high ? 'H' : 'L'); prev[x.high] = x.p; }

    // An order block is finished when a candle closes beyond its far side.
    let open = [], q = 0;
    for (let i = 0; i < n; i++) {
      const c = b.c[i]; if (open.length) { let hit = false; for (const z of open) if (z.up ? c < z.lo : c > z.hi) { z.end = i; hit = true; } if (hit) open = open.filter(z => z.end < 0); }
      while (q < blocks.length && blocks[q].at === i) open.push(blocks[q++]);
    }
    // A gap is finished when price has traded through all of it. The lists stay sorted, the gap nearest to price last.
    const below = [], above = [], add = (a, z, far) => { let k = a.length; while (k && far(a[k - 1], z)) k--; a.splice(k, 0, z); };
    for (let i = 2; i < n; i++) {
      while (below.length && b.l[i] <= below[below.length - 1].lo) below.pop().end = i;
      while (above.length && b.h[i] >= above[above.length - 1].hi) above.pop().end = i;
      let z = null;
      if (b.l[i] > b.h[i - 2]) add(below, z = { at: i, up: true, from: i - 2, hi: b.l[i], lo: b.h[i - 2], end: -1 }, (x, y) => x.lo > y.lo);
      else if (b.h[i] < b.l[i - 2]) add(above, z = { at: i, up: false, from: i - 2, hi: b.l[i - 2], lo: b.h[i], end: -1 }, (x, y) => x.hi < y.hi);
      if (z) gaps.push(z);
    }
    return { breaks, blocks, gaps, swings, sw };
  }

  // The swing range at closed candle k: from the strong low to the high of the move, or the other way round in a downtrend.
  function range(b, r, k) {
    const { tr, s, e } = r.sw; if (k < 0 || !tr[k]) return null;
    const up = tr[k] === 1, hi = up ? e[k] : s[k], lo = up ? s[k] : e[k]; let a = k, z = k;
    while (a > 0 && b.h[a] !== hi) a--; while (z > 0 && b.l[z] !== lo) z--;
    return hi > lo ? { hi, lo, mid: (hi + lo) / 2, from: Math.min(a, z), up, strong: up ? z : a, far: up ? a : z, back: r.sw.bk[k] === 1 } : null;
  }

  G.Smc = {
    compute, range,
    items: [
      ['ms', 'Market structure', 'Swing points: HH, HL, LH and LL'],
      ['strong', 'Strong low and strong high', 'Where the last break of structure began'],
      ['obUp', 'Bullish order block', 'Last down candle before a break up'],
      ['obDn', 'Bearish order block', 'Last up candle before a break down'],
      ['flip', 'Flip zone', 'Zone that caused a CHoCH'],
      ['fvg', 'Fair value gap (FVG)', 'Gap between candle 1 and 3 wicks'],
      ['bos', 'BOS', 'Break in the direction of the trend'],
      ['choch', 'CHoCH', 'First break against the trend'],
      ['pd', 'Premium and discount', 'Upper and lower half of the swing']
    ]
  };
})(globalThis);
