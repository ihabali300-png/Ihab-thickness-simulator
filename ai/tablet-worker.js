// runs the tablet tracer off the main thread, so the app never freezes
import { measure } from './tablet-trace.js';
self.onmessage = e => {
  const { id, buf, W, H, o } = e.data;
  try{ const r = measure(new Uint8ClampedArray(buf), W, H, o); self.postMessage({ id, r }, r.ok ? [r.crop.data.buffer] : []); }
  catch(err){ self.postMessage({ id, r:{ ok:false, reason:'error', msg:String(err && err.stack || err) } }); }
};
