// 🔍 Rimless lenses: BiRefNet-lite (fine-edge segmentation) running on the phone with ONNX Runtime Web (wasm).
// Model: BiRefNet general, Swin-tiny, exported at 768×768 with native DeformConv (opset 19), int8 weights (~145 MB).
// Downloaded once in 4 parts from /models/birefnet/ and kept by the service worker.
import { lensesFromMask, maskBox } from './rimless-post.js';
export { lensesFromMask, maskBox };

const BASE = new URL('../models/birefnet/', import.meta.url).href;
const PARTS = [45000000, 45000000, 45000000, 10805534], S = 768;
let loading = null, worker = null, useWorker = true, wid = 0;
const pending = new Map();

// 🔥 warm the model up in the background, but only if it is already downloaded (never spends mobile data by itself)
export async function prewarmRimless(){
  try{
    if (loading || typeof caches === 'undefined') return false;
    const u = new URL('../models/birefnet/part3', import.meta.url).href;
    if (!(await caches.match(u))) return false;
    await loadRimless(null); return true;
  }catch(e){ return false; }
}
export function rimlessLoading(){ return !!loading; }
export function rimlessReady(){ return !!(loading && loading.done); }

function getWorker(){
  if (!useWorker || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try{
    worker = new Worker(new URL('./rimless-worker.js', import.meta.url), { type:'module' });
    worker.onmessage = e => {
      const m = e.data || {}, cb = pending.get(m.id); if (!cb) return;
      if (m.type === 'prog'){ cb.onProg && cb.onProg(m.p, m.phase); return; }
      pending.delete(m.id);
      if (m.type === 'ok') cb.res(m); else cb.rej(new Error(m.msg || 'worker error'));
    };
    worker.onerror = () => {
      useWorker = false; worker = null;
      for (const [, cb] of pending) cb.rej(new Error('worker failed'));
      pending.clear();
    };
    return worker;
  }catch(e){ useWorker = false; worker = null; return null; }
}

function callWorker(cmd, payload, transfer, onProg){
  const w = getWorker(); if (!w) return Promise.reject(new Error('no worker'));
  return new Promise((res, rej) => {
    const id = ++wid; pending.set(id, { res, rej, onProg });
    try{ w.postMessage({ id, cmd, ...payload }, transfer || []); }
    catch(err){ pending.delete(id); rej(err); }
  });
}

async function loadDirect(onProg){
  const ort = await import('./ort/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  const total = PARTS.reduce((a, b) => a + b, 0), buf = new Uint8Array(total); let got = 0, off = 0;
  for (let i = 0; i < PARTS.length; i++){
    const r = await fetch(BASE + 'part' + i); if (!r.ok) throw new Error('model part ' + i + ': ' + r.status);
    const rd = r.body.getReader();
    for (;;){ const { done, value } = await rd.read(); if (done) break; buf.set(value, off); off += value.length; got += value.length; onProg && onProg(got / total, 'dl'); }
  }
  if (off !== total) throw new Error('model size ' + off);
  onProg && onProg(1, 'init');
  const sess = await ort.InferenceSession.create(buf, { executionProviders:['wasm'], graphOptimizationLevel:'all' });
  return { ort, sess };
}

export function loadRimless(onProg){
  if (loading) return loading;
  loading = (async () => {
    if (getWorker()){
      try{
        const r = await callWorker('load', {}, [], onProg);
        const cv = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '?';
        window.__rimlessWorker = { ok:true, threads:r.threads || 1, coi:!!r.coi, cores:r.cores || 0, gpu:r.gpu || 'none', chrome:cv };
        try{ localStorage.setItem('ihabRimDiag', JSON.stringify(window.__rimlessWorker)); }catch(_){}
        loading.done = true; return { worker:true };
      }catch(e){ console.warn('rimless worker fallback:', e); useWorker = false; if (worker){ try{ worker.terminate(); }catch(_){} worker = null; } }
    }
    window.__rimlessWorker = { ok:false };
    const out = await loadDirect(onProg); loading.done = true; return out;
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

// canvas + region (px) → { mask, S, segId, box } (when opts.needMask===false, mask stays in worker for zero-copy extract!)
export async function segment(canvas, roi, opts = {}){
  const eng = await loadRimless();
  const rw = Math.max(1, roi.x1 - roi.x0), rh = Math.max(1, roi.y1 - roi.y0), side = Math.max(rw, rh);
  const dw = Math.max(1, Math.round(rw * S / side)), dh = Math.max(1, Math.round(rh * S / side));
  const ox = Math.floor((S - dw) / 2), oy = Math.floor((S - dh) / 2);
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently:true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, roi.x0, roi.y0, rw, rh, ox, oy, dw, dh);
  // pad bars with the mean border colour of the ROI (dark-zone paper on the mat, or background off the mat)
  if (ox > 0 || oy > 0){
    const d0 = g.getImageData(ox, oy, dw, dh).data; let r = 0, gr = 0, b = 0, cnt = 0;
    const add = (x, y) => { const i = (y * dw + x) * 4; r += d0[i]; gr += d0[i + 1]; b += d0[i + 2]; cnt++; };
    for (let x = 0; x < dw; x += 4){ add(x, 0); add(x, dh - 1); }
    for (let y = 0; y < dh; y += 4){ add(0, y); add(dw - 1, y); }
    g.fillStyle = `rgb(${Math.round(r / cnt)},${Math.round(gr / cnt)},${Math.round(b / cnt)})`;
    if (oy > 0){ g.fillRect(0, 0, S, oy); g.fillRect(0, oy + dh, S, S - oy - dh); }
    if (ox > 0){ g.fillRect(0, 0, ox, S); g.fillRect(ox + dw, 0, S - ox - dw, S); }
  }
  const d = g.getImageData(0, 0, S, S).data, N = S * S, x = new Float32Array(3 * N), M = [0.485, 0.456, 0.406], SD = [0.229, 0.224, 0.225];
  const gray = new Uint8Array(N);
  for (let i = 0; i < N; i++){
    gray[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    for (let k = 0; k < 3; k++) x[k * N + i] = (d[i * 4 + k] / 255 - M[k]) / SD[k];
  }
  const pad = { ox, oy, dw, dh };
  if (eng.worker){
    const needMask = opts.needMask !== false;
    const graySend = needMask ? gray.slice() : gray;
    const xfer = [x.buffer, graySend.buffer];
    const r = await callWorker('run', { x, gray:graySend, pad, roi, needMask }, xfer);
    const mask = r.mask || null;
    if (mask){ mask._pad = pad; mask._gray = gray; }
    return { mask, S, segId:r.segId, box:r.box };
  }
  const out = await eng.sess.run({ input:new eng.ort.Tensor('float32', x, [1, 3, S, S]) });
  const mask = out.mask.data;
  mask._pad = pad; mask._gray = gray;
  return { mask, S, segId:0, box:maskBox(mask, S, roi) };
}

// Run lensesFromMask inside the Web Worker (removes the ~0.6 s main-thread morphology block); falls back seamlessly if no worker.
export async function lensesFromMaskAsync(seg, roi, sPx, opts = {}){
  if (seg && seg.segId && worker){
    const r = await callWorker('extract', { segId:seg.segId, roi, sPx, opts });
    if (typeof window !== 'undefined' && r.dbg) window.__rimlessDbg = r.dbg;
    return r.res;
  }
  return seg && seg.mask ? lensesFromMask(seg.mask, seg.S, roi, sPx, opts) : null;
}
