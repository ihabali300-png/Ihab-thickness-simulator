// 📱 Tablet backlight mode: photo file/image → lens outline + sizes. The work is in tablet-trace.js (in a worker).
const REASON = {
  page:'مش شايف صفحة التابلت كاملة — لازم الزوايا الأربعة والمسطرة يبانوا في الصورة',
  frame:'الصفحة واضحة بس مش لاقي نظارة عليها — حطها كلها جوه الزوايا الأربعة',
  error:'حصل خطأ في قراءة الصورة — جرّب تاني'
};
let worker = null, wid = 0, loaded = false; const wait = new Map();
const LOG = []; window.__tabletLog = LOG;   // what the last photos did, for finding faults
/* The phone can stop a background worker without telling anyone (memory, camera on top, app in the background). So the worker reports every stage;
   when it stays silent it is thrown away and the photo goes to a fresh one, and after that to the page itself. The app never waits for ever. */
function drop(why){ const w = worker; worker = null; if (w) try{ w.terminate(); }catch(e){} for (const c of [...wait.values()]) c.rej(new Error(why)); wait.clear(); }
function start(){ const w = worker = new Worker(new URL('./tablet-worker.js', import.meta.url), { type:'module' });
  w.onmessage = e => { const c = wait.get(e.data.id); if (!c) return; if (e.data.stage){ if (e.data.stage === 'net') loaded = true; c.beat(e.data.stage); return; } wait.delete(e.data.id); c.res(e.data.r); };
  w.onerror = w.onmessageerror = () => { if (w === worker) drop('worker'); }; return w; }
function ask(buf, W, H, o, onStage){
  return new Promise((res, rej) => { const fresh = !worker, id = ++wid, w = worker || start(); let t = 0, last = 'start'; const end = f => v => { clearTimeout(t); f(v); },
      beat = st => { last = st; onStage && onStage(st); clearTimeout(t); t = setTimeout(() => drop('silent after ' + last), !loaded ? 45000 : st === 'start' && !fresh ? 3000 : 10000); };   // the very first time the network file is still downloading
    wait.set(id, { res:end(res), rej:end(rej), beat }); beat('start'); w.postMessage({ id, buf:buf.slice(0), W, H, o }); }); }
async function run(buf, W, H, o, onStage){
  for (let k = 0; k < 2; k++) try{ return await ask(buf, W, H, o, onStage); }catch(e){ LOG.push(String(e && e.message)); onStage && onStage('again'); }
  return (await import('./tablet-read.js')).readTablet(buf, W, H, o);
}
// nothing to do and the app goes to the background (the camera opens): give the memory back, the next photo starts fresh
document.addEventListener('visibilitychange', () => { if (document.hidden && worker && !wait.size) drop('idle'); });
export async function measureTablet(img, opts = {}){
  const t0 = performance.now(), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.min(1, 2400 / Math.max(iw, ih));
  const cv = document.createElement('canvas'); cv.width = Math.round(iw * k); cv.height = Math.round(ih * k);
  const g = cv.getContext('2d', { willReadFrequently:true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, cv.width, cv.height);
  const r = await run(g.getImageData(0, 0, cv.width, cv.height).data.buffer, cv.width, cv.height, { turns:opts.turns !== false, mode:opts.mode || 'auto', screenW:opts.screenW || 0 }, opts.onStage);
  if (!r.ok) return { ...r, code:r.reason, reason:REASON[r.reason] || REASON.error };
  const c = document.createElement('canvas'); c.width = r.crop.w; c.height = r.crop.h; c.getContext('2d').putImageData(new ImageData(r.crop.data, r.crop.w, r.crop.h), 0, 0);
  const pv = document.createElement('canvas'), s = (opts.previewW || 560) / c.width; pv.width = Math.round(c.width * s); pv.height = Math.round(c.height * s);
  const p = pv.getContext('2d'); p.imageSmoothingQuality = 'high'; p.drawImage(c, 0, 0, pv.width, pv.height); p.strokeStyle = '#22c55e'; p.lineWidth = 2; p.lineJoin = 'round';
  for (const [set, col] of [[r.outer || [], '#fb923c'], [r.outlines, '#22c55e']]) for (const o of set){ p.strokeStyle = col; p.beginPath(); o.forEach(([x, y], i) => i ? p.lineTo(x * s, y * s) : p.moveTo(x * s, y * s)); p.closePath(); p.stroke(); }
  const xs = r.outlines[0].map(q => q[0]), ys = r.outlines[0].map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), d = Math.min(...ys), e = Math.max(...ys);
  return { ...r, crop:undefined, preview:pv.toDataURL('image/jpeg', .88), rectCv:c, rightLens:{ cx:(a + b) / 2, cy:(d + e) / 2, wPx:b - a, hPx:e - d }, ms:performance.now() - t0 };
}
