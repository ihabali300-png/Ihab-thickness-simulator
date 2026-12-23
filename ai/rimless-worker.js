// 🔍 Web Worker for BiRefNet-lite rimless segmentation + post-processing (keeps UI thread responsive)
import { lensesFromMask, maskBox } from './rimless-post.js';
const BASE = new URL('../models/birefnet/', import.meta.url).href;
const PARTS = [45000000, 45000000, 45000000, 10805534], S = 768;
let loading = null, segSeq = 0;
const segCache = new Map();

async function ensureLoaded(onProg){
  if (loading) return loading;
  loading = (async () => {
    const ort = await import('./ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    const total = PARTS.reduce((a, b) => a + b, 0), buf = new Uint8Array(total);
    let got = 0, off = 0;
    for (let i = 0; i < PARTS.length; i++){
      const r = await fetch(BASE + 'part' + i);
      if (!r.ok) throw new Error('model part ' + i + ': ' + r.status);
      const rd = r.body.getReader();
      for (;;){
        const { done, value } = await rd.read();
        if (done) break;
        buf.set(value, off); off += value.length; got += value.length;
        onProg && onProg(got / total, 'dl');
      }
    }
    if (off !== total) throw new Error('model size ' + off);
    onProg && onProg(1, 'init');
    const sess = await ort.InferenceSession.create(buf, { executionProviders:['wasm'], graphOptimizationLevel:'all' });
    return { ort, sess };
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

self.onmessage = async e => {
  const { id, cmd, x, gray, pad, roi, sPx, opts, segId, needMask } = e.data || {};
  try{
    if (cmd === 'load'){
      await ensureLoaded((p, phase) => self.postMessage({ id, type:'prog', p, phase }));
      let gpu = 'none';   // 🩺 diagnostic only: can this WebView run WebGPU inside a worker? (the model still runs on CPU/wasm)
      try{ if (self.navigator && navigator.gpu){ const ad = await navigator.gpu.requestAdapter(); gpu = ad ? 'ok' : 'no-adapter'; } }catch(_){ gpu = 'error'; }
      self.postMessage({ id, type:'ok', threads:self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1, coi:!!self.crossOriginIsolated, cores:navigator.hardwareConcurrency || 0, gpu });
    } else if (cmd === 'run'){
      const { ort, sess } = await ensureLoaded();
      const out = await sess.run({ input:new ort.Tensor('float32', x, [1, 3, S, S]) });
      const mask = new Float32Array(out.mask.data);
      mask._pad = pad; mask._gray = gray;
      const sid = ++segSeq;
      segCache.set(sid, { mask, S });
      if (segCache.size > 3) segCache.delete(segCache.keys().next().value);
      const box = roi ? maskBox(mask, S, roi) : null;
      if (needMask === false){
        self.postMessage({ id, type:'ok', segId:sid, box });
      } else {
        const copy = new Float32Array(mask);
        self.postMessage({ id, type:'ok', segId:sid, box, mask:copy }, [copy.buffer]);
      }
    } else if (cmd === 'extract'){
      const entry = segCache.get(segId);
      if (!entry) throw new Error('seg expired');
      const dbgOut = { val:null };
      const res = lensesFromMask(entry.mask, entry.S, roi, sPx, opts || {}, dbgOut);
      self.postMessage({ id, type:'ok', res, dbg:dbgOut.val });
    }
  }catch(err){
    self.postMessage({ id, type:'err', msg:String(err && err.message || err) });
  }
};
