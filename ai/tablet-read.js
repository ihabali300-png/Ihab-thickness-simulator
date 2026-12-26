// photo pixels → result. The network file never changes under the same name (it is cached for offline use): a new training = a new number.
import { measure, measureNet } from './tablet-trace.js';
import { NET } from './frame-net.js';
export const MODEL = 'frame-net-1.onnx';
let ready = null;
const net = () => ready = ready || (async () => {
  const ort = await import('./ort/ort.wasm.min.mjs'); ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  const f = await fetch(new URL('../models/' + MODEL, import.meta.url)); if (!f.ok) throw new Error('model ' + f.status);
  const s = await ort.InferenceSession.create(new Uint8Array(await f.arrayBuffer()), { executionProviders:['wasm'], graphOptimizationLevel:'all' }), n = NET.W * NET.H;
  return async X => { const r = await s.run({ x:new ort.Tensor('float32', X, [1, 3, NET.H, NET.W]) }); return { A:r.m.data.slice(0, n), B:r.m.data.slice(n, 2 * n), K:Array.from(r.k.data) }; };
})().catch(e => { ready = null; throw e; });
export async function readTablet(buf, W, H, o, beat){
  try{ const run = await net(); if (beat) beat('net'); const r = await measureNet(new Uint8ClampedArray(buf), W, H, o, run, beat);
    if (r.ok || r.reason === 'page') return r;   // no page: the older reader looks for the page the same way, asking it again only costs time
  }catch(e){ console.warn('net', e); }
  if (beat) beat('lines'); return measure(new Uint8ClampedArray(buf), W, H, o);
}
