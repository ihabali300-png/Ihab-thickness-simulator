// runs the tablet reader off the main thread, so the app never freezes: our small network reads the shape, the older line tracer is the safety net
import { readTablet } from './tablet-read.js';
self.onmessage = async e => {
  const { id, buf, W, H, o } = e.data;
  try{ const r = await readTablet(buf, W, H, o); self.postMessage({ id, r }, r.ok ? [r.crop.data.buffer] : []); }
  catch(err){ self.postMessage({ id, r:{ ok:false, reason:'error', msg:String(err && err.stack || err) } }); }
};
