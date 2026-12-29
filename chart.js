/* Candle chart on a canvas: pan, zoom, crosshair, replay, trade marks and drawing tools. */
(function (G) {
  const { TF, lastAtOrBefore, parts, nyOffset, brokerOffset } = G.Core;
  const AXW = 62, AXH = 24, FONT = '12px Inter, system-ui, sans-serif';
  const NEED = { trend: 2, ray: 2, ext: 2, arrow: 2, hline: 1, hray: 1, vline: 1, rect: 2, channel: 3, fib: 2, long: 1, short: 1, measure: 2, text: 1 };
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

  class Chart {
    constructor(box, hooks) {
      this.box = box; this.hooks = hooks; this.cv = box.querySelector('canvas'); this.g = this.cv.getContext('2d');
      this.bw = 6; this.right = 0; this.manual = null; this.tool = 'cursor'; this.draws = []; this.undoStack = []; this.sel = -1; this.magnet = false;
      this.trades = []; this.orders = []; this.focus = null; this.show = { ema: false, vol: false, sessions: false, smc: {} }; this.zone = 'utc'; this.cross = null; this.ptr = new Map();
      this.theme();
      this.ro = new ResizeObserver(() => { const w = this.w; this.size(); if (!this.b || this.w <= 80) return; if (!w) this.toEnd(); this.draw(); }); // drawn at once, so a resize never flashes empty
      this.ro.observe(box);
      this.size(); this.bind();
    }
    size() { const d = devicePixelRatio || 1, r = this.box.getBoundingClientRect(); this.w = r.width; this.h = r.height; this.cv.width = Math.max(1, r.width * d); this.cv.height = Math.max(1, r.height * d); this.dpr = d; this.pw = this.w - AXW; this.ph = this.h - AXH; }
    theme() { const s = getComputedStyle(document.documentElement), c = this.c = {}; for (const k of ['chart', 'grid', 'ink', 'dim', 'line', 'up', 'down', 'accent', 'tag', 'tagink', 'panel']) c[k] = s.getPropertyValue('--' + k).trim(); }
    data(agg, base, pos, digits) { this.b = agg; this.base = base; this.digits = digits; this.ema = null; this.at(pos); }
    at(pos) {
      const old = this.K; this.pos = pos; const b = this.b, k = this.K = Math.max(0, lastAtOrBefore(b.i0, pos));
      let h = -Infinity, l = Infinity, v = 0; for (let i = b.i0[k]; i <= pos; i++) { h = Math.max(h, this.base.h[i]); l = Math.min(l, this.base.l[i]); v += this.base.v[i]; }
      this.tail = { o: b.o[k], h, l, c: this.base.c[pos], v };
      // New candles fill the space on the right first, then the chart scrolls to follow them.
      if (old != null && old !== k && !this.hold && this.x(old) >= 0 && this.x(old) <= this.pw) {
        const span = this.pw / this.bw;
        if (k > old) this.right = Math.max(this.right, k + span * 0.18); else if (this.x(k) < this.pw * 0.1) this.right = k + span * 0.5;
      }
      this.paint();
    }
    bar(k) { const b = this.b; return k === this.K ? this.tail : { o: b.o[k], h: b.h[k], l: b.l[k], c: b.c[k], v: b.v[k] }; }
    // Free price scale: any range around any price, also far from the candles.
    scale(hi, lo) { const top = this.tail.c * 100, r = Math.max(10 ** -this.digits * 4, Math.min(top, hi - lo)), mid = Math.max(-top, Math.min(top, (hi + lo) / 2)); this.manual = { hi: mid + r / 2, lo: mid - r / 2 }; }
    // Stretches the price scale by f around the price at height y.
    stretch(f, y, hi, lo) { const p = lo + (1 - y / this.ph) * (hi - lo); this.scale(p + (hi - p) * f, p - (p - lo) * f); }
    toEnd() { this.right = this.K + Math.min(60, this.pw / this.bw * 0.22); this.manual = null; this.paint(); }
    center(k) { this.right = k + this.pw / this.bw / 2; this.manual = null; this.paint(); }
    x(k) { return this.pw - (this.right - k) * this.bw; }
    k(x) { return this.right - (this.pw - x) / this.bw; }
    y(p) { return this.ph * (1 - (p - this.lo) / (this.hi - this.lo)); }
    p(y) { return this.lo + (1 - y / this.ph) * (this.hi - this.lo); }
    tOf(k) { const b = this.b, n = b.t.length, s = TF[b.tf], i = Math.floor(k); if (i < 0) return b.t[0] + k * s; if (i >= n - 1) return b.t[n - 1] + (k - n + 1) * s; return b.t[i] + (k - i) * Math.min(s, b.t[i + 1] - b.t[i]); }
    kOf(t) { const b = this.b, n = b.t.length, s = TF[b.tf]; if (t < b.t[0]) return (t - b.t[0]) / s; const i = lastAtOrBefore(b.t, t); return i >= n - 1 ? n - 1 + (t - b.t[n - 1]) / s : i + Math.min(0.999, (t - b.t[i]) / s); }
    // A daily bar starts the evening before, so it is named after the server day it belongs to.
    when(t) { return TF[this.b.tf] >= 86400 ? parts(t + brokerOffset(t), 'utc') : parts(t, this.zone); }
    fmt(p) { return p.toFixed(this.digits); }
    fmtAxis(p) { return Math.abs(p) > this.tail.c * 5 ? p.toFixed(Math.max(0, Math.min(this.digits, 5 - Math.floor(Math.log10(Math.abs(p)))))) : this.fmt(p); } // a price far away has more digits, so fewer decimals fit
    paint() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.b && this.w > 80) this.draw(); }); }

    draw() {
      const { g, c, pw, ph, w, h, bw } = this;
      this.right = Math.max(Math.min(5, this.K), Math.min(this.K + pw / bw - 3, this.right));
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.font = FONT; g.textBaseline = 'middle'; g.fillStyle = c.chart; g.fillRect(0, 0, w, h);
      const a = Math.max(0, Math.floor(this.k(0))), z = Math.min(this.K, Math.ceil(this.right));
      let hi = -Infinity, lo = Infinity, hk = 0, lk = 0, mv = 0;
      for (let k = a; k <= z; k++) { const q = this.bar(k); if (q.h > hi) { hi = q.h; hk = k; } if (q.l < lo) { lo = q.l; lk = k; } if (q.v > mv) mv = q.v; }
      if (hi < lo) { hi = this.tail.h; lo = this.tail.l; }
      const vh = hi, vl = lo;
      if (this.manual) { hi = this.manual.hi; lo = this.manual.lo; }
      else { for (const o of this.orders) if (o.t0 <= this.base.t[this.pos]) for (const p of [o.sl, o.tp, o.entry]) if (p < vh + (vh - vl) * 1.5 && p > vl - (vh - vl) * 1.5) { hi = Math.max(hi, p); lo = Math.min(lo, p); }
        const f = this.focus; if (f && f.t1 >= this.tOf(a) && f.t0 <= this.tOf(z)) { const q = [f.tp, f.sl, f.entry].filter(x => x != null); hi = Math.max(hi, ...q); lo = Math.min(lo, ...q); } const pad = (hi - lo) * 0.1 || hi * 0.0005; hi += pad * Math.max(1, 480 / ph); lo -= pad + (this.replay ? (hi - lo) * 46 / ph : 0); /* room for the replay slider */ }
      this.hi = hi; this.lo = lo;
      g.save(); g.beginPath(); g.rect(0, 0, pw, ph); g.clip();

      // grid
      const raw = (hi - lo) / Math.max(2, ph / 48), mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find(m => m * mag >= raw) * mag;
      const ys = []; for (let p = Math.ceil(lo / step) * step; p < hi; p += step) ys.push(p);
      const every = Math.max(1, Math.ceil(120 / bw)), xs = []; for (let k = Math.ceil(this.k(0) / every) * every; this.x(k) < pw; k += every) xs.push(k);
      g.strokeStyle = c.grid; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath();
      for (const p of ys) { const y = Math.round(this.y(p)) + .5; g.moveTo(0, y); g.lineTo(pw, y); }
      for (const k of xs) { const x = Math.round(this.x(k)) + .5; g.moveTo(x, 0); g.lineTo(x, ph); }
      g.stroke(); g.setLineDash([]);
      if (this.show.sessions && TF[this.b.tf] <= 3600) this.sessions(a, z);

      if (this.show.vol && mv > 0) { g.globalAlpha = .35; for (let k = a; k <= z; k++) { const q = this.bar(k), vh2 = q.v / mv * ph * .18; g.fillStyle = q.c >= q.o ? c.up : c.down; g.fillRect(this.x(k) - bw * .35, ph - vh2, Math.max(1, bw * .7), vh2); } g.globalAlpha = 1; }
      const smc = this.smc(a, z, hk, lk); smc?.zones();
      // candles
      const body = Math.max(1, Math.floor(bw * .7));
      for (const up of [true, false]) {
        g.fillStyle = up ? c.up : c.down;
        for (let k = a; k <= z; k++) {
          const q = this.bar(k); if ((q.c >= q.o) !== up) continue;
          const x = Math.round(this.x(k)), y1 = this.y(q.h), y2 = this.y(q.l), t = this.y(Math.max(q.o, q.c)), b = this.y(Math.min(q.o, q.c));
          g.fillRect(x, y1, 1, Math.max(1, y2 - y1)); if (bw > 2) g.fillRect(x - (body >> 1), t, body, Math.max(1, b - t));
        }
      }
      if (this.show.ema) { this.ema ||= [20, 50].map(n => G.Indicators.ema(this.b.c, n)); this.ema.forEach((e, i) => { g.strokeStyle = i ? '#c58af0' : '#e0a83a'; g.lineWidth = 1.4; g.beginPath(); for (let k = a; k <= z; k++) { const v = k === this.K && k ? e[k - 1] + (this.tail.c - e[k - 1]) * 2 / ((i ? 50 : 20) + 1) : e[k]; g[k === a ? 'moveTo' : 'lineTo'](this.x(k), this.y(v)); } g.stroke(); }); }
      smc?.lines();
      // highest and lowest price on screen
      g.fillStyle = c.dim;
      for (const [k, p, d] of [[hk, vh, -1], [lk, vl, 1]]) { const x = this.x(k), y = this.y(p) + d * 8, left = x > pw - 90; g.textAlign = left ? 'right' : 'left'; g.fillText(left ? this.fmt(p) + ' –' : '– ' + this.fmt(p), x, y); }
      this.live(); this.marks();
      this.draws.forEach((d, i) => this.shape(d, i === this.sel));
      if (this.draft) this.shape(this.draft, true);
      // last price
      const lp = this.tail.c, ly = Math.round(this.y(lp)) + .5, lc = this.tail.c >= this.tail.o ? c.up : c.down;
      g.strokeStyle = lc; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, ly); g.lineTo(pw, ly); g.stroke();
      const cr = this.cross;
      if (this.replay && this.tool !== 'replay') { // the line at the newest candle shown; its handle drags
        const x = Math.round(this.x(this.K) + bw / 2 + 3) + .5; this.lineX = x; g.strokeStyle = c.accent; g.lineWidth = 2; g.setLineDash([]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ph); g.stroke();
        g.fillStyle = c.accent; g.beginPath(); g.roundRect(x - 7, ph * .5 - 17, 14, 34, 5); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); for (const d of [-2, 2]) { g.moveTo(x + d, ph * .5 - 7); g.lineTo(x + d, ph * .5 + 7); } g.stroke(); g.lineWidth = 1; g.setLineDash([4, 4]);
      } else this.lineX = null;
      if (cr && this.tool === 'replay') {
        const k = Math.max(0, Math.min(this.K, Math.round(this.k(cr.x)))), x = this.x(k) + bw / 2; g.globalAlpha = .72; g.fillStyle = c.chart; g.fillRect(x, 0, pw - x, ph); g.globalAlpha = 1;
        g.setLineDash([]); g.strokeStyle = c.accent; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ph); g.stroke(); g.lineWidth = 1; g.setLineDash([4, 4]);
        g.fillStyle = c.ink; const left = x > pw - 170; g.textAlign = left ? 'right' : 'left'; this.halo('Click to start replay here', x + (left ? -10 : 10), Math.max(60, cr.y - 14));
      }
      if (cr) { g.strokeStyle = c.dim; g.beginPath(); const cx = Math.round(this.x(Math.round(this.k(cr.x)))) + .5; g.moveTo(cx, 0); g.lineTo(cx, ph); g.moveTo(0, Math.round(cr.y) + .5); g.lineTo(pw, Math.round(cr.y) + .5); g.stroke(); }
      g.setLineDash([]); g.restore();

      // axes
      g.fillStyle = c.chart; g.fillRect(pw, 0, AXW, h); g.fillRect(0, ph, w, AXH); g.strokeStyle = c.line; g.beginPath(); g.moveTo(pw + .5, 0); g.lineTo(pw + .5, h); g.moveTo(0, ph + .5); g.lineTo(w, ph + .5); g.stroke();
      g.fillStyle = c.dim; g.textAlign = 'left'; for (const p of ys) { const y = this.y(p); if (y > 8 && y < ph - 6) g.fillText(this.fmtAxis(p), pw + 7, y); }
      g.textAlign = 'center'; let day = '';
      for (const k of xs) { const x = this.x(k); if (x < 24 || x > pw - 24) continue; const q = this.when(this.tOf(k)), d = q.m + '-' + q.d; const txt = TF[this.b.tf] >= 86400 ? `${q.y}-${d}` : d !== day && day ? d : `${q.H}:${q.M}`; day = d; g.fillText(txt, x, ph + AXH / 2 + 1); }
      const tag = (y, s, bg, ink) => { g.fillStyle = bg; g.fillRect(pw + 1, y - 9, AXW - 1, 18); g.fillStyle = ink; g.textAlign = 'left'; g.fillText(s, pw + 7, y); };
      if (ly > 0 && ly < ph) { tag(ly, this.fmt(lp), lc, '#fff'); const left = this.b.t[this.K] + TF[this.b.tf] - this.base.t[this.pos] - (this.baseSec || 60); if (left > 0 && left < 86400) tag(ly + 18, [left / 3600, left / 60 % 60, left % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':').replace(/^00:/, ''), lc, '#fff'); }
      if (cr) {
        tag(Math.max(9, Math.min(ph - 9, cr.y)), this.fmtAxis(this.p(cr.y)), c.tag, c.tagink);
        const k = Math.round(this.k(cr.x)), q = this.when(this.tOf(k)), s = `${q.day} ${q.y}-${q.m}-${q.d}` + (TF[this.b.tf] >= 86400 ? '' : ` ${q.H}:${q.M}`), tw = g.measureText(s).width + 14, x = Math.max(tw / 2, Math.min(pw - tw / 2, this.x(k)));
        g.fillStyle = c.tag; g.fillRect(x - tw / 2, ph + 2, tw, 19); g.fillStyle = c.tagink; g.textAlign = 'center'; g.fillText(s, x, ph + 12);
      }
      const hk2 = cr ? Math.max(0, Math.min(this.K, Math.round(this.k(cr.x)))) : this.K;
      this.hooks.frame?.();
      this.hooks.legend?.(this.when(this.b.t[hk2]), this.bar(hk2));
    }
    // The SMC Tools that are ticked, for the candles from a to z.
    smc(a, z, hk, lk) {
      const on = this.show.smc, { g, c, pw, ph, bw, b, K } = this; if (!Object.values(on).some(Boolean)) return null;
      const r = b.smc ||= G.Smc.compute(b), now = this.base.t[this.pos], done = b.i0[K + 1] === this.pos + 1 || now + (this.baseSec || 60) >= b.t[K] + TF[b.tf], last = done ? K : K - 1; // last closed candle
      const small = '600 10px Inter, system-ui, sans-serif', half = bw / 2;
      const box = (q, col, name) => {
        if (q.at > last || q.from > z || q.from < a - 14 - 24 / bw) return; // a short box at the candles it marks
        const live = q.end < 0 || q.end > last, x = this.x(q.from) - half, full = x + Math.max(24, bw * 14), x2 = live ? full : Math.min(full, this.x(q.end)), y = this.y(q.hi), h = Math.max(1, this.y(q.lo) - y);
        g.fillStyle = col; g.globalAlpha = live ? .2 : .1; g.fillRect(x, y, x2 - x, h); g.strokeStyle = col; g.globalAlpha = live ? .75 : .35; g.lineWidth = 1; g.strokeRect(x, y, x2 - x, h); g.globalAlpha = 1;
        if (live && h >= 11 && bw >= 3 && x > -bw) { g.fillStyle = col; g.font = small; g.textAlign = 'left'; this.halo(name, x + bw * 2 + 6, y + h / 2); g.font = FONT; }
      };
      return {
        zones: () => {
          const q = on.pd && G.Smc.range(b, r, last);
          if (q) {
            const x = this.x(q.from) - half, w = this.x(K) + half - x, [t, m, l] = [q.hi, q.mid, q.lo].map(p => this.y(p));
            g.globalAlpha = .1; g.fillStyle = c.down; g.fillRect(x, t, w, m - t); g.fillStyle = c.up; g.fillRect(x, m, w, l - m); g.globalAlpha = 1;
            g.strokeStyle = c.dim; g.lineWidth = 1; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x, m); g.lineTo(x + w, m); g.stroke(); g.setLineDash([]);
          }
          if (on.fvg) for (const e of r.gaps) box(e, e.up ? '#3f8de0' : '#d98a3d', 'FVG');
          for (const e of r.blocks) if (e.flip && on.flip) box(e, '#a77be0', e.up ? 'Bullish flip' : 'Bearish flip'); else if (e.up ? on.obUp : on.obDn) box(e, e.up ? c.up : c.down, e.up ? 'Bullish OB' : 'Bearish OB');
        },
        lines: () => {
          g.font = small;
          for (const e of r.breaks) {
            if (!(e.turn ? on.choch : on.bos) || e.at > last || e.at < a || e.from > z) continue;
            const x = this.x(e.from), x2 = this.x(e.at), y = Math.round(this.y(e.p)) + .5, name = e.turn ? 'CHoCH' : 'BOS', mid = (Math.max(x, 0) + Math.min(x2, pw)) / 2;
            g.strokeStyle = g.fillStyle = e.up ? c.up : c.down; g.lineWidth = 1.3; g.setLineDash(e.turn ? [5, 3] : []); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y); g.stroke(); g.setLineDash([]);
            if (x2 - x > 16) { g.textAlign = 'center'; this.halo(name, mid, y + (e.up ? -8 : 8)); }
          }
          const q = G.Smc.range(b, r, last), point = (k, p, high, s) => { if (k < a || k > z) return; g.textAlign = 'center'; g.fillStyle = c.ink; const y = this.y(p) + (k === hk || k === lk ? 2.4 : 1) * (high ? -9 : 10); if (y > -20 && y < ph + 20) this.halo(s, this.x(k), Math.max(7, Math.min(ph - 7, y))); }; // clear of the highest and lowest price
          if (on.ms) { for (const e of r.swings) if (e.at <= last && e.name) point(e.k, e.p, e.high, e.name); if (q && q.back) point(q.far, q.up ? q.hi : q.lo, q.up, q.up ? 'HH' : 'LL'); }
          if (q && on.strong) {
            const p = q.up ? q.lo : q.hi, x = this.x(q.strong), x2 = x + Math.max(50, bw * 20), y = Math.round(this.y(p)) + .5, col = q.up ? c.up : c.down;
            g.strokeStyle = g.fillStyle = col; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y); g.stroke(); g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); g.textAlign = 'left'; this.halo(q.up ? 'Strong low' : 'Strong high', x2 + 5, y);
          }
          if (q && on.pd) { const [t, m, l] = [q.hi, q.mid, q.lo].map(p => this.y(p)), R = Math.min(pw - 6, this.x(K) + half - 5), top = Math.max(t, 0) + 9, low = Math.min(l, ph) - 9; g.textAlign = 'right'; g.fillStyle = c.dim; this.halo('50%', R, m - 8); if (top < m - 16) { g.fillStyle = c.down; this.halo('Premium', R, top); } if (low > m + 8) { g.fillStyle = c.up; this.halo('Discount', R, low); } }
          g.font = FONT;
        }
      };
    }
    sessions(a, z) {
      const { g, ph } = this;
      // Session hours in New York time.
      [['Asia', 19, 28, '#8a7be0'], ['London', 3, 12, '#3f8de0'], ['New York', 8, 17, '#d98a3d']].forEach(([name, s, e, col], row) => {
        let from = null; const y = ph - 8 - (2 - row) * 12;
        for (let k = a; k <= z + 1; k++) {
          const t = this.b.t[Math.min(k, this.K)], hr = ((t + nyOffset(t)) / 3600) % 24, on = k <= z && (hr >= s && hr < e || hr + 24 < e);
          if (on && from == null) from = k;
          if (!on && from != null) { const x = this.x(from) - this.bw / 2, w = this.x(k) - this.bw / 2 - x; g.fillStyle = col; g.globalAlpha = .85; g.fillRect(x, y - 5, w, 10); g.globalAlpha = 1; if (w > 60) { g.fillStyle = '#fff'; g.font = '600 10px Inter, system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(name, x + 5, y + .5); g.font = FONT; } from = null; }
        }
      });
    }
    marks() {
      const { g, c } = this, now = this.base.t[this.pos], t0 = this.tOf(this.k(0)), t1 = this.tOf(this.right), f = this.focus;
      // The long or short position of the trade that was opened from the journal, and of every trade from a person's own file.
      const box = f => {
        const x = this.x(Math.floor(this.kOf(f.t0))), x2 = Math.max(x + 14, this.x(Math.floor(this.kOf(f.t1)))), e = this.y(f.entry);
        for (const [p, col] of [[f.tp, c.up], [f.sl, c.down]]) if (p != null) { g.globalAlpha = .18; g.fillStyle = col; g.fillRect(x, Math.min(e, this.y(p)), x2 - x, Math.abs(e - this.y(p))); } g.globalAlpha = 1;
      };
      for (const t of this.trades) if (t.box && t !== f && t.t0 <= now && t.t1 >= t0 && t.t0 <= t1) box(t);
      if (f) box(f);
      for (const t of this.trades) {
        if (t.t0 > now || t.t1 < t0 || t.t0 > t1) continue;
        const x = this.x(Math.floor(this.kOf(t.t0))), y = this.y(t.entry), buy = t.side === 'BUY', d = buy ? 1 : -1, col = t.result === 'BE' || t.result === 'END' ? c.dim : t.pnl > 0 ? c.up : c.down;
        if (t.t1 <= now) { const x2 = this.x(Math.floor(this.kOf(t.t1))), y2 = this.y(t.exit); g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.beginPath(); g.arc(x2, y2, 3.5, 0, 7); g.fill(); }
        g.fillStyle = c.accent; g.beginPath(); g.moveTo(x, y + d * 3); g.lineTo(x - 6, y + d * 13); g.lineTo(x + 6, y + d * 13); g.fill();
        if (this.bw > 3 || t === f) { g.fillStyle = c.ink; g.textAlign = 'center'; this.halo(`${buy ? 'Buy' : 'Sell'} ${t.n}`, x, y + d * 22); }
      }
    }
    // Entry, stop and target of the orders and positions that are still running.
    live() {
      const { g, c, pw } = this, now = this.base.t[this.pos];
      for (const o of this.orders) {
        if (o.t0 > now) continue; const x = Math.max(0, this.x(Math.floor(this.kOf(o.t0)))), e = this.y(o.entry);
        g.globalAlpha = o.open ? .13 : .06; g.fillStyle = c.up; g.fillRect(x, Math.min(e, this.y(o.tp)), pw - x, Math.abs(e - this.y(o.tp))); g.fillStyle = c.down; g.fillRect(x, Math.min(e, this.y(o.sl)), pw - x, Math.abs(e - this.y(o.sl))); g.globalAlpha = 1;
        for (const [p, s, col] of [[o.tp, 'Target', c.up], [o.sl, 'Stop', c.down], [o.entry, o.label, c.accent]]) { const y = Math.round(this.y(p)) + .5; g.strokeStyle = col; g.lineWidth = 1.2; g.setLineDash(o.open ? [] : [5, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(pw, y); g.stroke(); g.setLineDash([]); g.fillStyle = c.ink; g.textAlign = 'right'; this.halo(`${s} ${this.fmt(p)}`, pw - 8, y - 8); }
      }
    }
    halo(s, x, y) { const g = this.g; g.save(); g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = this.c.chart; g.strokeText(s, x, y); g.restore(); g.fillText(s, x, y); }
    pts(d) { return d.pts.map(q => ({ x: this.x(this.kOf(q.t)), y: this.y(q.p) })); }
    shape(d, sel) {
      const { g, c, pw, ph } = this, q = this.pts(d), [a, b, e] = q, L = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
      const label = (s, x, y, al = 'left') => { g.fillStyle = c.ink; g.textAlign = al; this.halo(s, x, y); };
      g.strokeStyle = c.accent; g.lineWidth = sel ? 2 : 1.5; g.lineJoin = 'round';
      const far = (p, r, s) => { const m = 4 * (pw + ph) / (Math.hypot(r.x - p.x, r.y - p.y) || 1); return { x: p.x + (r.x - p.x) * m * s, y: p.y + (r.y - p.y) * m * s }; };
      switch (d.type) {
        case 'trend': if (b) L(a.x, a.y, b.x, b.y); break;
        case 'ray': if (b) { const f = far(a, b, 1); L(a.x, a.y, f.x, f.y); } break;
        case 'ext': if (b) { const f = far(a, b, 1), r = far(a, b, -1); L(r.x, r.y, f.x, f.y); } break;
        case 'arrow': if (b) { L(a.x, a.y, b.x, b.y); const an = Math.atan2(b.y - a.y, b.x - a.x); L(b.x, b.y, b.x - 11 * Math.cos(an - .5), b.y - 11 * Math.sin(an - .5)); L(b.x, b.y, b.x - 11 * Math.cos(an + .5), b.y - 11 * Math.sin(an + .5)); } break;
        case 'hline': L(0, a.y, pw, a.y); label(this.fmt(d.pts[0].p), pw - 8, a.y - 9, 'right'); break;
        case 'hray': L(a.x, a.y, pw, a.y); label(this.fmt(d.pts[0].p), pw - 8, a.y - 9, 'right'); break;
        case 'vline': L(a.x, 0, a.x, ph); break;
        case 'rect': if (b) { g.fillStyle = c.accent; g.globalAlpha = .14; g.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); g.globalAlpha = 1; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); } break;
        case 'channel': if (b) { L(a.x, a.y, b.x, b.y); if (e) { const s = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x), dy = e.y - (a.y + s * (e.x - a.x)); g.fillStyle = c.accent; g.globalAlpha = .1; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + dy); g.lineTo(a.x, a.y + dy); g.fill(); g.globalAlpha = 1; L(a.x, a.y + dy, b.x, b.y + dy); } } break;
        case 'fib': if (b) { const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x); for (const f of FIB) { const p = d.pts[1].p + (d.pts[0].p - d.pts[1].p) * f, y = this.y(p); g.globalAlpha = f === .5 || f === 0 || f === 1 ? 1 : .6; L(x1, y, x2, y); g.globalAlpha = 1; label(`${f}  ${this.fmt(p)}`, x2 + 6, y); } } break;
        case 'measure': if (b) { const up = d.pts[1].p >= d.pts[0].p; g.fillStyle = g.strokeStyle = up ? c.up : c.down; g.globalAlpha = .15; g.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); g.globalAlpha = 1; const df = d.pts[1].p - d.pts[0].p, n = Math.round(this.kOf(d.pts[1].t) - this.kOf(d.pts[0].t)), mx = (a.x + b.x) / 2; L(mx, a.y, mx, b.y); label(`${this.fmt(df)} (${(df / d.pts[0].p * 100).toFixed(2)}%), ${(df / this.pip).toFixed(1)} pips, ${n} bars`, mx, b.y + (up ? -11 : 11), 'center'); } break;
        case 'long': case 'short': if (e) { const x = a.x, wd = b.x - a.x; g.globalAlpha = .2; g.fillStyle = c.up; g.fillRect(x, a.y, wd, b.y - a.y); g.fillStyle = c.down; g.fillRect(x, a.y, wd, e.y - a.y); g.globalAlpha = 1; g.strokeStyle = c.dim; L(x, a.y, b.x, a.y); const rr = Math.abs((d.pts[1].p - d.pts[0].p) / (d.pts[0].p - d.pts[2].p || 1e-9)); const m = x + wd / 2; label(`Target ${this.fmt(d.pts[1].p)}`, m, b.y + (b.y < a.y ? -9 : 9), 'center'); label(`Stop ${this.fmt(d.pts[2].p)}`, m, e.y + (e.y < a.y ? -9 : 9), 'center'); label(`${d.type === 'long' ? 'Long' : 'Short'} 1:${rr.toFixed(2)}`, m, a.y - 9, 'center'); } break;
        case 'text': g.font = '600 14px Inter, system-ui, sans-serif'; label(d.text || '', a.x, a.y); d.tw = g.measureText(d.text || '').width; g.font = FONT; break;
        case 'brush': g.beginPath(); q.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y)); g.stroke(); break;
      }
      if (sel && d.type !== 'brush') for (const p of q) { g.fillStyle = c.chart; g.strokeStyle = c.accent; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 4.5, 0, 7); g.fill(); g.stroke(); }
    }
    hit(d, x, y) {
      const q = this.pts(d), [a, b, e] = q, seg = (p, r, lo = 0, hi = 1) => { const dx = r.x - p.x, dy = r.y - p.y, t = Math.max(lo, Math.min(hi, ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - p.x - t * dx, y - p.y - t * dy) < 7; };
      const box = (p, r) => x > Math.min(p.x, r.x) - 4 && x < Math.max(p.x, r.x) + 4 && y > Math.min(p.y, r.y) - 4 && y < Math.max(p.y, r.y) + 4;
      switch (d.type) {
        case 'hline': return Math.abs(y - a.y) < 6; case 'hray': return Math.abs(y - a.y) < 6 && x > a.x - 6; case 'vline': return Math.abs(x - a.x) < 6;
        case 'ray': return seg(a, b, 0, 1e4); case 'ext': return seg(a, b, -1e4, 1e4); case 'text': return x > a.x - 5 && x < a.x + (d.tw || 40) + 5 && Math.abs(y - a.y) < 12;
        case 'rect': case 'fib': case 'measure': return box(a, b); case 'long': case 'short': return box(a, b) || box(a, { x: b.x, y: e.y });
        case 'channel': { const s = (b.y - a.y) / (b.x - a.x || 1), dy = e.y - a.y - s * (e.x - a.x); return seg(a, b) || seg({ x: a.x, y: a.y + dy }, { x: b.x, y: b.y + dy }); }
        case 'brush': return q.some((p, i) => i && seg(q[i - 1], p)); default: return seg(a, b);
      }
    }
    snap(x, y) {
      let p = this.p(y); const k = this.k(x), r = Math.round(k);
      if (this.magnet && r >= 0 && r <= this.K) { const q = this.bar(r); p = [q.o, q.h, q.l, q.c].sort((m, n) => Math.abs(m - p) - Math.abs(n - p))[0]; return { t: this.tOf(r), p }; }
      return { t: this.tOf(k), p };
    }
    keep() { this.undoStack.push(JSON.stringify(this.draws)); if (this.undoStack.length > 60) this.undoStack.shift(); }
    saved() { this.hooks.draws?.(this.draws); this.paint(); }
    undo() { if (!this.undoStack.length) return; this.draws = JSON.parse(this.undoStack.pop()); this.sel = -1; this.saved(); }
    remove() { if (this.sel < 0) return; this.keep(); this.draws.splice(this.sel, 1); this.sel = -1; this.saved(); }
    clear() { if (!this.draws.length) return; this.keep(); this.draws = []; this.sel = -1; this.saved(); }
    setTool(t) { this.tool = t; this.draft = null; this.sel = -1; this.box.dataset.tool = t; this.paint(); }
    done() { const d = this.draft; this.draft = null; this.keep(); this.draws.push(d); this.hooks.tool?.('cursor'); this.sel = this.draws.length - 1; this.saved(); }
    addText(at, text) { if (!text) return; this.keep(); this.draws.push({ type: 'text', pts: [at], text }); this.saved(); }

    bind() {
      const cv = this.cv, at = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      cv.addEventListener('pointerdown', e => {
        if (!this.b) return;
        const m = at(e); try { cv.setPointerCapture(e.pointerId); } catch { } this.ptr.set(e.pointerId, m); cv.focus({ preventScroll: true });
        if (this.ptr.size === 2) { const [p, q] = [...this.ptr.values()]; this.drag = { pinch: Math.abs(p.x - q.x) || 1, bw: this.bw, mid: this.k((p.x + q.x) / 2), dy: Math.abs(p.y - q.y), y: (p.y + q.y) / 2, hi: this.hi, lo: this.lo, free: !!this.manual }; return; }
        if (m.x > this.pw) { this.drag = { axis: m.y, hi: this.hi, lo: this.lo }; return; }
        if (this.tool === 'replay') { this.hooks.start?.(Math.max(0, Math.min(this.K, Math.round(this.k(m.x))))); return; }
        if (this.lineX != null && this.tool === 'cursor' && Math.abs(m.x - this.lineX) < (e.pointerType === 'mouse' ? 8 : 20)) { this.drag = { line: m.x, k: this.K }; this.hold = true; this.hooks.grab?.(); return; }
        if (this.tool === 'brush') { this.draft = { type: 'brush', pts: [this.snap(m.x, m.y)] }; return; }
        if (this.tool !== 'cursor') {
          const p = this.snap(m.x, m.y), n = NEED[this.tool];
          if (this.tool === 'text') { this.hooks.text?.(m, p); return; }
          if (this.tool === 'long' || this.tool === 'short') { const s = (this.hi - this.lo) * .1 * (this.tool === 'long' ? 1 : -1), t = this.tOf(this.k(m.x) + 160 / this.bw); this.draft = { type: this.tool, pts: [p, { t, p: p.p + 2 * s }, { t, p: p.p - s }] }; this.done(); return; }
          if (!this.draft) { this.draft = { type: this.tool, pts: [p] }; if (n === 1) { this.done(); return; } this.draft.pts.push({ ...p }); this.press = m; }
          else if (this.draft.pts.length >= n) this.done(); else { this.draft.pts.push({ ...p }); this.press = null; }
          this.paint(); return;
        }
        if (this.sel >= 0) { const d = this.draws[this.sel], i = this.pts(d).findIndex(p => Math.hypot(p.x - m.x, p.y - m.y) < 11); if (i >= 0 && d.type !== 'brush') { this.keep(); this.drag = { handle: i, d }; return; } }
        let s = -1; for (let i = this.draws.length - 1; i >= 0; i--) if (this.hit(this.draws[i], m.x, m.y)) { s = i; break; }
        this.sel = s;
        if (s >= 0) { this.keep(); this.drag = { move: this.draws[s], m, from: this.pts(this.draws[s]) }; } else this.drag = { x: m.x, y: m.y, right: this.right, hi: this.hi, lo: this.lo };
        this.paint();
      });
      cv.addEventListener('pointermove', e => {
        if (!this.b) return;
        const m = at(e), d = this.drag; if (this.ptr.has(e.pointerId)) this.ptr.set(e.pointerId, m);
        this.cross = m.x < this.pw && m.y < this.ph && m.x > 0 && m.y > 0 ? m : null;
        if (d?.pinch && this.ptr.size === 2) { const [p, q] = [...this.ptr.values()]; 
          // Two fingers: sideways spread zooms time, upright spread zooms price, and moving both fingers moves the chart.
          const dy = Math.abs(p.y - q.y), y = (p.y + q.y) / 2, big = v => Math.max(60, v); this.zoomTo(d.bw * big(Math.abs(p.x - q.x)) / big(d.pinch), d.mid, (p.x + q.x) / 2);
          if (d.free ||= Math.abs(dy - d.dy) > 24 || Math.abs(y - d.y) > 24) { const f = big(d.dy) / big(dy), pr = d.lo + (1 - d.y / this.ph) * (d.hi - d.lo), r = (d.hi - d.lo) * f, lo = pr - (1 - y / this.ph) * r; this.scale(lo + r, lo); }
        }
        else if (d?.line != null) this.hooks.slide?.(d.k + Math.round((m.x - d.line) / this.bw));
        else if (d?.axis != null) { this.stretch(Math.exp((m.y - d.axis) / 120), this.ph / 2, d.hi, d.lo); }
        else if (d?.handle != null) { const p = this.snap(m.x, m.y), a = d.d.pts; a[d.handle] = p; if (d.d.type === 'long' || d.d.type === 'short') { if (d.handle === 1) a[2].t = p.t; if (d.handle === 2) a[1].t = p.t; } }
        else if (d?.move) d.move.pts = d.from.map(p => ({ t: this.tOf(this.k(p.x + m.x - d.m.x)), p: this.p(p.y + m.y - d.m.y) }));
        else if (d) { this.right = d.right - (m.x - d.x) / this.bw; const dy = m.y - d.y; if (this.manual || Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(m.x - d.x) * .5) { const s = dy / this.ph * (d.hi - d.lo); this.scale(d.hi + s, d.lo + s); } }
        else if (this.draft) { if (this.draft.type === 'brush') this.draft.pts.push(this.snap(m.x, m.y)); else this.draft.pts[this.draft.pts.length - 1] = this.snap(m.x, m.y); }
        cv.style.cursor = m.x > this.pw ? 'ns-resize' : d?.line != null || !d && this.tool === 'cursor' && this.lineX != null && Math.abs(m.x - this.lineX) < 8 ? 'ew-resize' : ''; this.paint();
      });
      const up = e => {
        const m = at(e); this.ptr.delete(e.pointerId);
        if (this.draft?.type === 'brush') { if (this.draft.pts.length > 1) this.done(); else this.draft = null; }
        else if (this.draft && this.press && Math.hypot(m.x - this.press.x, m.y - this.press.y) > 8 && this.draft.pts.length === 2) { this.press = null; if (NEED[this.draft.type] === 2) this.done(); else this.draft.pts.push({ ...this.draft.pts[1] }); } // drawn with one drag
        if (this.drag?.handle != null || this.drag?.move) this.saved();
        this.drag = null; this.hold = false; if (e.pointerType !== 'mouse') this.cross = null; this.paint();
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', () => { if (!this.drag) { this.cross = null; this.paint(); } });
      cv.addEventListener('dblclick', e => { if (at(e).x > this.pw) { this.manual = null; this.paint(); } });
      cv.addEventListener('wheel', e => { if (!this.b) return; e.preventDefault(); const m = at(e); if (m.x > this.pw) { this.stretch(Math.exp(e.deltaY * .0015), m.y, this.hi, this.lo); this.paint(); } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.right += e.deltaX / this.bw; this.paint(); } else this.zoomTo(this.bw * Math.exp(-e.deltaY * .0015), this.k(m.x), m.x); }, { passive: false });
    }
    zoomTo(bw, k, x) { this.bw = Math.max(.6, Math.min(60, bw)); this.right = k + (this.pw - x) / this.bw; this.paint(); }
  }
  G.Chart = Chart;
})(globalThis);
