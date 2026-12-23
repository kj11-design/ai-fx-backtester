/* What this browser remembers: price data and strategy files in IndexedDB, small settings in localStorage. */
(function (G) {
  let dbp;
  const open = () => dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('aifx-backtester', 1);
    r.onupgradeneeded = () => { for (const s of ['meta', 'bars', 'docs']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  async function tx(stores, mode, fn) {
    const db = await open();
    return new Promise((ok, no) => { const t = db.transaction(stores, mode), r = fn(t); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
  }
  G.Store = {
    metas: () => tx(['meta'], 'readonly', t => t.objectStore('meta').getAll()),
    bars: id => tx(['bars'], 'readonly', t => t.objectStore('bars').get(id)).then(r => r?.bars),
    saveData: (meta, bars) => tx(['meta', 'bars'], 'readwrite', t => { t.objectStore('meta').put(meta); if (bars) t.objectStore('bars').put({ id: meta.id, bars }); }),
    dropData: id => tx(['meta', 'bars'], 'readwrite', t => { t.objectStore('meta').delete(id); t.objectStore('bars').delete(id); }),
    docs: () => tx(['docs'], 'readonly', t => t.objectStore('docs').getAll()),
    saveDoc: d => tx(['docs'], 'readwrite', t => { t.objectStore('docs').put(d); }),
    dropDoc: id => tx(['docs'], 'readwrite', t => { t.objectStore('docs').delete(id); }),
    get(k, d) { try { const v = localStorage.getItem('aifx:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('aifx:' + k, JSON.stringify(v)); } catch { } }
  };
})(globalThis);
