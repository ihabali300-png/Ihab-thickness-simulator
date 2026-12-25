// 📱 Tablet backlight mode: photo file/image → lens outline + sizes. The work is in tablet-trace.js (in a worker).
const REASON = {
  page:'مش شايف صفحة التابلت كاملة — لازم الزوايا الأربعة والمسطرة يبانوا في الصورة',
  frame:'الصفحة واضحة بس مش لاقي نظارة عليها — حطها كلها جوه الزوايا الأربعة',
  error:'حصل خطأ في قراءة الصورة — جرّب تاني'
};
let worker = null, wid = 0; const wait = new Map();
function run(buf, W, H, o){
  if (worker !== false) try{
    if (!worker){
      worker = new Worker(new URL('./tablet-worker.js', import.meta.url), { type:'module' });
      worker.onmessage = e => { const c = wait.get(e.data.id); wait.delete(e.data.id); c && c.res(e.data.r); };
      worker.onerror = () => { worker = false; for (const c of wait.values()) c.rej(new Error('worker')); wait.clear(); };
    }
    return new Promise((res, rej) => { const id = ++wid; wait.set(id, { res, rej }); worker.postMessage({ id, buf:buf.slice(0), W, H, o }); })
      .catch(async () => (await import('./tablet-trace.js')).measure(new Uint8ClampedArray(buf), W, H, o));
  }catch(e){ worker = false; }
  return import('./tablet-trace.js').then(m => m.measure(new Uint8ClampedArray(buf), W, H, o));
}
export async function measureTablet(img, opts = {}){
  const t0 = performance.now(), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.min(1, 2400 / Math.max(iw, ih));
  const cv = document.createElement('canvas'); cv.width = Math.round(iw * k); cv.height = Math.round(ih * k);
  const g = cv.getContext('2d', { willReadFrequently:true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, cv.width, cv.height);
  const r = await run(g.getImageData(0, 0, cv.width, cv.height).data.buffer, cv.width, cv.height, { turns:opts.turns !== false, mode:opts.mode || 'auto' });
  if (!r.ok) return { ...r, code:r.reason, reason:REASON[r.reason] || REASON.error };
  const c = document.createElement('canvas'); c.width = r.crop.w; c.height = r.crop.h; c.getContext('2d').putImageData(new ImageData(r.crop.data, r.crop.w, r.crop.h), 0, 0);
  const pv = document.createElement('canvas'), s = (opts.previewW || 560) / c.width; pv.width = Math.round(c.width * s); pv.height = Math.round(c.height * s);
  const p = pv.getContext('2d'); p.imageSmoothingQuality = 'high'; p.drawImage(c, 0, 0, pv.width, pv.height); p.strokeStyle = '#22c55e'; p.lineWidth = 2; p.lineJoin = 'round';
  for (const [set, col] of [[r.outer || [], '#fb923c'], [r.outlines, '#22c55e']]) for (const o of set){ p.strokeStyle = col; p.beginPath(); o.forEach(([x, y], i) => i ? p.lineTo(x * s, y * s) : p.moveTo(x * s, y * s)); p.closePath(); p.stroke(); }
  const xs = r.outlines[0].map(q => q[0]), ys = r.outlines[0].map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), d = Math.min(...ys), e = Math.max(...ys);
  return { ...r, crop:undefined, preview:pv.toDataURL('image/jpeg', .88), rectCv:c, rightLens:{ cx:(a + b) / 2, cy:(d + e) / 2, wPx:b - a, hPx:e - d }, ms:performance.now() - t0 };
}
