/* Reads price files (MetaTrader, Dukascopy, HistData, any CSV/TXT/JSON/Excel/Parquet/ZIP) into bars. */
(function (G) {
  const { toUtc, detectTf } = G.Core;
  const DT = /^\s*(\d{1,4})[.\-\/](\d{1,2})[.\-\/](\d{1,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:[.,]\d+)?)?\s*(am|pm)?\s*(Z|GMT|UTC)?\s*([+-]\d{2}:?\d{2})?/i;
  const COMPACT = /^\s*(\d{4})(\d{2})(\d{2})(?:[ T]?(\d{2}):?(\d{2}):?(\d{2})?\d*)?\s*$/;

  // Returns [seconds, exact]. exact means the text itself named its UTC offset.
  function parseDate(x, order) {
    if (x instanceof Date) return [x.getTime() / 1000, true];
    if (typeof x === 'bigint') x = Number(x);
    const s = String(x).trim();
    let m = DT.exec(s);
    if (m) {
      let y, mo, d;
      if (m[1].length === 4) { y = +m[1]; mo = +m[2]; d = +m[3]; }
      else { y = +m[3]; if (y < 100) y += 2000; if (order === 'mdy') { mo = +m[1]; d = +m[2]; } else { d = +m[1]; mo = +m[2]; } }
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      let H = +(m[4] || 0);
      if (m[7]) H = H % 12 + (/pm/i.test(m[7]) ? 12 : 0);
      let t = Date.UTC(y, mo - 1, d, H, +(m[5] || 0), +(m[6] || 0)) / 1000;
      if (m[9]) { const z = m[9].replace(':', ''); t -= (z[0] === '-' ? -1 : 1) * (+z.slice(1, 3) * 3600 + +z.slice(3, 5) * 60); }
      return [t, !!(m[8] || m[9])];
    }
    m = COMPACT.exec(s);
    if (m && +m[1] > 1950 && +m[1] < 2100 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31)
      return [Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 1000, false];
    const n = Number(s);
    if (!isFinite(n) || s === '') return null;
    if (n > 20000 && n < 80000) return [Math.round((n - 25569) * 86400), false]; // Excel day number
    if (n > 1e17) return [n / 1e9, true];
    if (n > 1e14) return [n / 1e6, true];
    if (n > 1e11) return [n / 1e3, true];
    if (n > 1e8) return [n, true];
    return null;
  }

  class Importer {
    constructor(opts) { this.o = opts; this.buf = []; this.cols = null; this.rows = 0; this.skipped = 0; this.a = { t: [], o: [], h: [], l: [], c: [], v: [], s: [] }; this.bid = NaN; this.digits = 0; }
    add(cells) {
      if (this.cols) return this.take(cells);
      this.buf.push(cells);
      if (this.buf.length >= 300) this.sniff();
    }
    sniff() {
      const rows = this.buf.filter(r => r.some(c => c !== '' && c != null));
      this.buf = [];
      // The first row with a date and a price starts the data; the row above it is the header.
      let f = rows.findIndex(r => r.length > 1 && r.some(c => parseDate(c, 'dmy')) && r.filter(c => c !== '' && c != null && isFinite(num(c))).length > 0 && !r.some(c => /open|close|bid|price|<date>/i.test(c)));
      if (f < 0) throw new Error('No rows with a date and prices were found in this file.');
      const head = f > 0 ? rows[f - 1].map(c => String(c ?? '').toLowerCase().replace(/[<>"]/g, '').trim()) : null;
      const first = rows[f], raw = String(first[0] ?? '');
      let kind = 'Price file', zone = 'utc', c;
      if (head) {
        const find = (...res) => { for (const re of res) { const i = head.findIndex(h => re.test(h)); if (i >= 0) return i; } return -1; };
        const date = find(/^(date|day|dt|dtyyyymmdd)$/), time = find(/^(time|hour)$/);
        c = date >= 0 && time >= 0 ? { dt: date, tm: time } : { dt: find(/^(gmt|local|open|utc|eet|etc).*time/, /date.?time|timestamp/, /date/, /time/, /index/), tm: -1 };
        Object.assign(c, { o: find(/^open$/, /^o$/, /open(?!.*time)/), h: find(/^high$/, /^h$/, /high/), l: find(/^low$/, /^l$/, /low/), c: find(/^close$/, /^c$/, /^(?!.*(adj|time)).*close/), s: find(/^spread$/), v: find(/tick.?vol/, /^vol(ume)?$/, /vol/), bid: find(/^bid$/, /bid.?price/, /^bid/), last: find(/^(price|last)$/, /price/) });
        if (rows[f - 1].some(x => /<date>/i.test(x))) { kind = 'MetaTrader 5'; zone = 'broker'; }
        else if (/^(gmt|local|utc|etc).*time/.test(head[Math.max(0, c.dt)])) kind = 'Dukascopy';
      } else {
        const split = first.length > 2 && /^\d{1,2}:\d{2}/.test(String(first[1]).trim());
        const k = split ? 2 : 1, prices = first.length - k;
        c = { s: -1, dt: 0, tm: split ? 1 : -1, o: -1, h: -1, l: -1, c: -1, v: -1, bid: -1, last: -1 };
        if (prices >= 4) Object.assign(c, { o: k, h: k + 1, l: k + 2, c: k + 3, v: prices > 4 ? k + 4 : -1 }); else c.bid = k;
        if (/^\d{4}\.\d{2}\.\d{2}/.test(raw)) { kind = 'MetaTrader'; zone = 'broker'; }
        else if (/^\d{8} \d{6}/.test(raw)) { kind = 'HistData'; zone = 'est'; }
      }
      const ohlc = c.o >= 0 && c.h >= 0 && c.l >= 0 && c.c >= 0;
      if (c.dt < 0) throw new Error('No date or time column was found. Columns seen: ' + head.join(', '));
      if (!ohlc) { if (c.bid < 0) c.bid = c.last; if (c.bid < 0) throw new Error('No open, high, low and close columns were found. Columns seen: ' + (head || first).join(', ')); }
      this.ohlc = ohlc; this.cols = c;
      this.kind = kind + (ohlc ? '' : ' ticks');
      this.zone = this.o.zone && this.o.zone !== 'auto' ? this.o.zone : zone;
      let order = this.o.order;
      if (!order || order === 'auto') {
        order = this.o.hint || null;
        for (const r of rows.slice(f)) { const m = DT.exec(String(r[c.dt])); if (m && m[1].length < 4) { if (+m[1] > 12) { order = 'dmy'; break; } if (+m[2] > 12) { order = 'mdy'; break; } } }
        if (!order) order = String(first[c.dt]).includes('/') ? 'mdy' : 'dmy';
      }
      this.order = order;
      for (const r of rows.slice(f)) this.take(r);
    }
    take(r) {
      const c = this.cols;
      if (r.length < 2) return;
      this.rows++;
      const raw = r[c.dt];
      const d = raw == null ? null : parseDate(c.tm >= 0 ? `${raw instanceof Date ? raw.toISOString().slice(0, 10) : raw} ${r[c.tm]}` : raw, this.order);
      if (!d) { this.skipped++; return; }
      const t = d[1] ? d[0] : toUtc(d[0], this.zone), a = this.a;
      if (this.ohlc) {
        const o = num(r[c.o]), h = num(r[c.h]), l = num(r[c.l]), cl = num(r[c.c]), v = c.v >= 0 ? num(r[c.v]) : NaN;
        if (!(o > 0 && l > 0 && h >= Math.max(o, cl) - 1e-9 && l <= Math.min(o, cl) + 1e-9)) { this.skipped++; return; }
        if (v === 0 && h === l) { this.flat = (this.flat || 0) + 1; return; } // Dukascopy fills closed hours with empty bars
        if (a.t.length < 400) this.seeDigits(r[c.c]);
        a.t.push(t); a.o.push(o); a.h.push(h); a.l.push(l); a.c.push(cl); a.v.push(v || 0); a.s.push(c.s >= 0 ? num(r[c.s]) : NaN);
      } else {
        const b = num(r[c.bid]);
        if (b > 0) this.bid = b; else if (r[c.bid] !== '' && r[c.bid] != null) { this.skipped++; return; }
        const p = this.bid; if (!(p > 0)) return;
        if (a.t.length < 50) this.seeDigits(r[c.bid]);
        const m = Math.floor(t / 60) * 60, k = a.t.length - 1;
        if (k >= 0 && a.t[k] === m) { if (p > a.h[k]) a.h[k] = p; if (p < a.l[k]) a.l[k] = p; a.c[k] = p; a.v[k]++; }
        else { a.t.push(m); a.o.push(p); a.h.push(p); a.l.push(p); a.c.push(p); a.v.push(1); a.s.push(NaN); }
      }
    }
    seeDigits(x) { const s = typeof x === 'number' ? String(+x.toPrecision(8)) : String(x).replace(',', '.'), i = s.indexOf('.'); if (i >= 0) this.digits = Math.min(8, Math.max(this.digits, s.length - i - 1)); }
    finish() {
      if (!this.cols) this.sniff();
      const q = 10 ** (this.digits || 2); // clears float noise such as 1.0435699999999999
      for (const f of ['o', 'h', 'l', 'c']) for (let i = 0, a = this.a[f]; i < a.length; i++) a[i] = Math.round(a[i] * q) / q;
      const out = pack(this.a);
      if (out.t.length < 2) throw new Error('No usable price rows were found in this file.');
      return { bars: out, tf: detectTf(out.t), digits: this.digits || 2, rows: this.rows, skipped: this.skipped, flat: this.flat || 0, source: this.kind, zone: this.zone, spread: out.s.some(x => x >= 0) };
    }
  }
  const num = x => typeof x === 'number' ? x : x == null || x === '' ? NaN : Number(typeof x === 'string' && x.includes(',') && !x.includes('.') ? x.replace(',', '.') : x);

  // Sorts by time and keeps one bar per time.
  function pack(a) {
    const n = a.t.length;
    let sorted = true;
    for (let i = 1; i < n; i++) if (a.t[i] <= a.t[i - 1]) { sorted = false; break; }
    let idx = null;
    if (!sorted) {
      idx = Array.from({ length: n }, (_, i) => i).sort((x, y) => a.t[x] - a.t[y] || x - y);
      idx = idx.filter((x, i) => i === idx.length - 1 || a.t[idx[i + 1]] !== a.t[x]);
    }
    const r = {};
    for (const f of ['t', 'o', 'h', 'l', 'c', 'v', 's']) r[f] = idx ? Float64Array.from(idx, i => a[f][i]) : Float64Array.from(a[f]);
    return r;
  }
  function merge(list) {
    const a = {};
    for (const f of ['t', 'o', 'h', 'l', 'c', 'v', 's']) { let n = 0; for (const b of list) n += b[f].length; a[f] = new Float64Array(n); n = 0; for (const b of list) { a[f].set(b[f], n); n += b[f].length; } }
    return pack(a);
  }

  function splitter(line) {
    const d = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    return s => { if (s.includes('"')) s = s.replace(/"/g, ''); return s.split(d); };
  }
  async function readText(stream, size, opts, progress) {
    const im = new Importer(opts), reader = stream.getReader();
    let dec = null, rest = '', split = null, done = 0;
    for (;;) {
      const { value, done: end } = await reader.read();
      if (value) {
        if (!dec) dec = new TextDecoder(value[0] === 0xFF && value[1] === 0xFE ? 'utf-16le' : value[0] === 0xFE && value[1] === 0xFF ? 'utf-16be' : 'utf-8');
        rest += dec.decode(value, { stream: true }); done += value.length;
      }
      const lines = rest.split(/\r\n|\n|\r(?!$)/);
      rest = end ? '' : lines.pop();
      for (const ln of lines) { if (!ln.trim()) continue; if (!split && /[\t;,]/.test(ln)) split = splitter(ln); if (split) im.add(split(ln)); }
      if (size) progress(done / size);
      if (end) break;
    }
    return im.finish();
  }
  function readRows(rows, opts) { const im = new Importer(opts); for (const r of rows) im.add(r); return im.finish(); }
  function readObjects(objs, opts) {
    if (!Array.isArray(objs)) objs = Object.values(objs).find(Array.isArray);
    if (!objs || !objs.length) throw new Error('This file holds no list of rows.');
    if (Array.isArray(objs[0])) return readRows(objs, opts);
    const keys = Object.keys(objs[0]), im = new Importer(opts);
    im.add(keys); for (const o of objs) im.add(keys.map(k => o[k]));
    return im.finish();
  }
  function readHst(buf, opts) {
    const d = new DataView(buf), v = d.getInt32(0, true), size = v >= 401 ? 60 : 44, a = { t: [], o: [], h: [], l: [], c: [], v: [], s: [] };
    const zone = opts.zone && opts.zone !== 'auto' ? opts.zone : 'broker';
    for (let p = 148; p + size <= buf.byteLength; p += size) {
      const f = k => d.getFloat64(p + k, true);
      if (size === 60) { a.t.push(Number(d.getBigInt64(p, true))); a.o.push(f(8)); a.h.push(f(16)); a.l.push(f(24)); a.c.push(f(32)); a.v.push(Number(d.getBigInt64(p + 40, true))); a.s.push(d.getInt32(p + 48, true)); }
      else { a.t.push(d.getInt32(p, true)); a.o.push(f(4)); a.l.push(f(12)); a.h.push(f(20)); a.c.push(f(28)); a.v.push(f(36)); a.s.push(NaN); }
    }
    if (a.t.length < 2) throw new Error('This MetaTrader history file is empty.');
    a.t = a.t.map(t => toUtc(t, zone));
    const bars = pack(a);
    return { bars, tf: detectTf(bars.t), digits: d.getInt32(84, true), rows: a.t.length, skipped: 0, flat: 0, source: 'MetaTrader 4 history', zone, spread: size === 60 };
  }
  const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  function xlsxRows(zip, path) {
    const text = n => zip[n] ? new TextDecoder().decode(zip[n]) : '';
    const strings = [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
    const sheet = path || Object.keys(zip).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0];
    const rows = [];
    for (const r of text(sheet).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = [];
      for (const c of (r[1] || '').matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+)/.exec(c[1]), type = /t="(\w+)"/.exec(c[1])?.[1];
        const i = ref ? [...ref[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1];
        while (row.length < i) row.push('');
        row[i] = type === 's' ? strings[+v] : type === 'inlineStr' ? unxml(/<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2])?.[1] || '') : v == null ? '' : type === 'str' || type === 'd' ? unxml(v) : +v;
      }
      rows.push(row);
    }
    if (path) return rows;
    // A separate time column holds a fraction of a day: turn it into text such as 13:45:00.
    const clock = x => { const s = Math.round(x * 86400); return [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':'); };
    const h = rows.findIndex(r => r.some(c => /^<?date>?$/i.test(c)) && r.some(c => /^<?time>?$/i.test(c)));
    if (h >= 0) {
      const di = rows[h].findIndex(c => /^<?date>?$/i.test(c)), ti = rows[h].findIndex(c => /^<?time>?$/i.test(c));
      for (const r of rows.slice(h + 1)) {
        if (typeof r[ti] === 'number' && r[ti] < 1) r[ti] = clock(r[ti]);
        if (typeof r[di] === 'number' && r[di] > 20000 && r[di] < 80000) r[di] = new Date((r[di] - 25569) * 864e5).toISOString().slice(0, 10);
      }
    }
    return rows;
  }

  // Dates such as 01/02/2024 are ambiguous. The end of the file often settles which part is the month.
  async function orderHint(file) {
    const tail = await file.slice(Math.max(0, file.size - 65536)).text(), mid = await file.slice(file.size >> 1, (file.size >> 1) + 65536).text();
    for (const m of (mid + '\n' + tail).matchAll(/(?:^|\n)"?(\d{1,2})[.\-\/](\d{1,2})[.\-\/]\d{4}/g)) { if (+m[1] > 12) return 'dmy'; if (+m[2] > 12) return 'mdy'; }
    return null;
  }

  async function readFile(file, opts = {}, progress = () => { }) {
    const name = file.name.toLowerCase(), head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x41 && head[2] === 0x52 && head[3] === 0x31) return readObjects(await G.readParquet(await file.arrayBuffer()), opts);
    if (head[0] === 0x50 && head[1] === 0x4B) {
      const zip = G.fflate.unzipSync(new Uint8Array(await file.arrayBuffer()));
      if (zip['xl/workbook.xml']) return readRows(xlsxRows(zip), opts);
      const names = Object.keys(zip).filter(n => /\.(csv|txt|tsv|prn|json|hst|parquet|xlsx)$/i.test(n) && !/^__MACOSX/.test(n));
      const data = names.filter(n => !/\.txt$/i.test(n)); // HistData adds a status .txt next to its .csv
      const use = data.length ? data : names;
      if (!use.length) throw new Error('This ZIP holds no price file.');
      const parts = [];
      for (const n of use) parts.push(await readFile(new File([zip[n]], n), opts, progress));
      return { ...parts[0], bars: parts.length > 1 ? merge(parts.map(p => p.bars)) : parts[0].bars, rows: sum(parts, 'rows'), skipped: sum(parts, 'skipped'), flat: sum(parts, 'flat') };
    }
    if (head[0] === 0xD0 && head[1] === 0xCF) throw new Error('This is an old .xls file. Save it as .xlsx or .csv, then add it again.');
    if (name.endsWith('.hst')) return readHst(await file.arrayBuffer(), opts);
    if (name.endsWith('.bi5')) throw new Error('Raw Dukascopy .bi5 files are not supported. Export the data as CSV from Dukascopy.');
    if (name.endsWith('.json')) return readObjects(JSON.parse(await file.text()), opts);
    return readText(file.stream(), file.size, { ...opts, hint: await orderHint(file) }, progress);
  }
  // Every sheet of a workbook, or the one table of a text file, as plain rows of cells.
  async function sheets(file) {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] === 0xD0 && head[1] === 0xCF) throw new Error('This is an old .xls file. Save it as .xlsx or .csv, then add it again.');
    if (head[0] === 0x50 && head[1] === 0x4B) {
      const zip = G.fflate.unzipSync(new Uint8Array(await file.arrayBuffer())), text = n => zip[n] ? new TextDecoder().decode(zip[n]) : ''; if (!zip['xl/workbook.xml']) throw new Error('This is not an Excel workbook. Add an .xlsx or .csv file.');
      const attr = (s, k) => new RegExp(`(?:^|\\s)${k}="([^"]*)"`).exec(s)?.[1] || '', rel = {}; for (const m of text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s([^>]*)>/g)) rel[attr(m[1], 'Id')] = attr(m[1], 'Target').replace(/^\/?(xl\/)?/, 'xl/');
      return [...text('xl/workbook.xml').matchAll(/<sheet\s([^>]*)>/g)].map(m => ({ name: unxml(attr(m[1], 'name')), path: rel[attr(m[1], 'r:id')] })).filter(x => zip[x.path]).map(x => ({ name: x.name, rows: Array.from(xlsxRows(zip, x.path), r => Array.from(r, c => c ?? '')) }));
    }
    const buf = new Uint8Array(await file.arrayBuffer()), s = new TextDecoder(head[0] === 0xFF && head[1] === 0xFE ? 'utf-16le' : 'utf-8').decode(buf), top = s.slice(0, 3000), sep = ['\t', ';', ','].map(d => [top.split(d).length, d]).sort((a, b) => b[0] - a[0])[0][1];
    const rows = [[]]; let cell = '', q = false; // quotes may hold the separator, as in "Jan 3, 2022"
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += c; i++; } else q = false; } else if (c === '"') q = true; else if (c === sep) { rows.at(-1).push(cell); cell = ''; } else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); } else if (c !== '\r') cell += c; }
    rows.at(-1).push(cell); return [{ name: file.name, rows }];
  }
  const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);

  function guessSymbol(name) {
    const s = name.replace(/\.[^.]+$/, '').toUpperCase();
    const pair = /(XAU|XAG|EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY|BTC|ETH)[\/_\-]?(USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|SGD|MXN|ZAR|TRY|SEK|NOK)/.exec(s);
    if (pair) return pair[1] + pair[2];
    return s.replace(/^DAT_[A-Z]+_/, '').split(/[_\-\s.,(]+/).find(x => /[A-Z]/.test(x) && !/^(M|H|D)\d+$/.test(x)) || s.slice(0, 12) || 'DATA';
  }
  G.PriceFiles = { readFile, sheets, merge, guessSymbol, parseDate };
})(globalThis);
