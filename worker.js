importScripts('lib/fflate.js', 'lib/parquet.js', 'core.js', 'importer.js');
onmessage = async ({ data: { file, opts } }) => {
  try {
    const r = await PriceFiles.readFile(file, opts, p => postMessage({ progress: p }));
    postMessage({ result: r }, Object.values(r.bars).map(a => a.buffer));
  } catch (e) { postMessage({ error: e.message || String(e) }); }
};
