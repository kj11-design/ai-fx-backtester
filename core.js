/* Time zones, bar aggregation and helpers. Shared by the page, the import worker and the tests.
   Every time in the app is a UTC epoch in seconds. */
(function (G) {
  const TF = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 };

  // US daylight saving: second Sunday of March 07:00 UTC to first Sunday of November 06:00 UTC.
  const dstCache = {};
  function dstRange(year) {
    if (!dstCache[year]) {
      const nthSunday = (month, n) => 1 + ((7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7) + (n - 1) * 7;
      dstCache[year] = [Date.UTC(year, 2, nthSunday(2, 2), 7) / 1000, Date.UTC(year, 10, nthSunday(10, 1), 6) / 1000];
    }
    return dstCache[year];
  }
  let spanFrom = 0, spanTo = 0, spanOff = 0; // the last answer covers a long stretch, so reuse it
  function nyOffset(utc) {
    if (utc >= spanFrom && utc < spanTo) return spanOff;
    const y = new Date(utc * 1000).getUTCFullYear(), [a, b] = dstRange(y);
    if (utc < a) { spanFrom = Date.UTC(y, 0, 1) / 1000; spanTo = a; spanOff = -18000; }
    else if (utc < b) { spanFrom = a; spanTo = b; spanOff = -14400; }
    else { spanFrom = b; spanTo = Date.UTC(y + 1, 0, 1) / 1000; spanOff = -18000; }
    return spanOff;
  }
  // MetaTrader servers of most brokers run seven hours ahead of New York, so that a day ends at 17:00 New York.
  const brokerOffset = utc => nyOffset(utc) + 25200;
  const offsetOf = (zone, utc) => zone === 'ny' ? nyOffset(utc) : zone === 'broker' ? brokerOffset(utc) : zone === 'est' ? -18000 : zone === 'utc' ? 0 : zoneOffset(zone, utc);

  // Offset of any world time zone, such as Asia/Kathmandu. Worked out once a day per zone, or by the quarter hour on a day the clocks change.
  const zones = {};
  function zoneOffset(zone, utc) {
    const z = zones[zone] ||= { f: new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }), days: new Map() };
    const ask = t => { const q = {}; for (const x of z.f.formatToParts(t * 1000)) q[x.type] = +x.value; return Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) / 1000 - Math.floor(t / 60) * 60; };
    const day = Math.floor(utc / 86400);
    let a = z.days.get(day);
    if (a === undefined) { const x = ask(day * 86400), y = ask(day * 86400 + 86399); z.days.set(day, a = x === y ? x : null); }
    if (a !== null) return a;
    const key = 'q' + Math.floor(utc / 900); let b = z.days.get(key);
    if (b === undefined) z.days.set(key, b = ask(utc));
    return b;
  }  function toUtc(local, zone) {
    if (zone === 'utc') return local;
    if (zone === 'est') return local + 18000;
    if (zone !== 'ny' && zone !== 'broker') { const u = local - zoneOffset(zone, local); return local - zoneOffset(zone, u); }
    const ny = zone === 'broker' ? local - 25200 : local;
    return nyOffset(ny + 14400) === -14400 ? ny + 14400 : ny + 18000;
  }

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const p2 = n => String(n).padStart(2, '0');
  function parts(utc, zone) {
    const d = new Date((utc + offsetOf(zone, utc)) * 1000);
    return { y: d.getUTCFullYear(), m: p2(d.getUTCMonth() + 1), d: p2(d.getUTCDate()), H: p2(d.getUTCHours()), M: p2(d.getUTCMinutes()), day: DAYS[d.getUTCDay()] };
  }
  const fmtTime = (utc, zone) => { const p = parts(utc, zone); return `${p.y}-${p.m}-${p.d} ${p.H}:${p.M}`; };

  // Groups base bars into a higher timeframe. i0[k] is the first base bar of bar k.
  // H4 and D1 bars follow the MetaTrader server day.
  function aggregate(b, tf) {
    const sec = TF[tf], n = b.t.length, starts = [];
    let last = -Infinity;
    const T = [];
    for (let i = 0; i < n; i++) {
      const off = sec > 3600 ? brokerOffset(b.t[i]) : 0;
      const k = Math.floor((b.t[i] + off) / sec);
      if (k !== last) { starts.push(i); T.push(k * sec - off); last = k; }
    }
    const m = starts.length, r = { tf, t: Float64Array.from(T), i0: Int32Array.from(starts) };
    for (const f of ['o', 'h', 'l', 'c', 'v']) r[f] = new Float64Array(m);
    for (let k = 0; k < m; k++) {
      const a = starts[k], z = k + 1 < m ? starts[k + 1] : n;
      let h = -Infinity, l = Infinity, v = 0;
      for (let i = a; i < z; i++) { if (b.h[i] > h) h = b.h[i]; if (b.l[i] < l) l = b.l[i]; v += b.v[i] || 0; }
      r.o[k] = b.o[a]; r.h[k] = h; r.l[k] = l; r.c[k] = b.c[z - 1]; r.v[k] = v;
    }
    return r;
  }

  // Index of the last value <= x, or -1.
  function lastAtOrBefore(arr, x) {
    let lo = 0, hi = arr.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] <= x) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }

  // The commonest gap between bars, matched to a timeframe the app knows.
  function detectTf(t) {
    const count = {};
    for (let i = 1; i < Math.min(t.length, 5000); i++) { const d = t[i] - t[i - 1]; count[d] = (count[d] || 0) + 1; }
    const gap = +Object.keys(count).sort((a, b) => count[b] - count[a])[0] || 60;
    let best = 'M1';
    for (const k in TF) if (TF[k] <= gap + 1) best = k;
    return best;
  }

  function pipOf(symbol, price) {
    if (/JPY/i.test(symbol)) return 0.01;
    if (/XAU|GOLD/i.test(symbol)) return 0.1;
    if (/XAG|SILVER/i.test(symbol)) return 0.01;
    return price > 500 ? 1 : price > 20 ? 0.01 : 0.0001;
  }

  G.Core = { TF, nyOffset, brokerOffset, offsetOf, toUtc, parts, fmtTime, aggregate, lastAtOrBefore, detectTf, pipOf };
})(globalThis);
