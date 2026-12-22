// 🔍 Rimless lenses: BiRefNet-lite (fine-edge segmentation) running on the phone with ONNX Runtime Web (wasm).
// Model: BiRefNet general, Swin-tiny, exported at 768×768 with native DeformConv (opset 19), int8 weights (~145 MB).
// Downloaded once in 4 parts from /models/birefnet/ and kept by the service worker.
const BASE = new URL('../models/birefnet/', import.meta.url).href;
const PARTS = [45000000, 45000000, 45000000, 10805534], S = 768;
let loading = null;

export function rimlessReady(){ return !!(loading && loading.done); }

export function loadRimless(onProg){
  if (loading) return loading;
  loading = (async () => {
    const ort = await import('./ort/ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    const total = PARTS.reduce((a, b) => a + b, 0), buf = new Uint8Array(total); let got = 0, off = 0;
    for (let i = 0; i < PARTS.length; i++){
      const r = await fetch(BASE + 'part' + i); if (!r.ok) throw new Error('model part ' + i + ': ' + r.status);
      const rd = r.body.getReader();
      for (;;){ const { done, value } = await rd.read(); if (done) break; buf.set(value, off); off += value.length; got += value.length; onProg && onProg(got / total); }
    }
    if (off !== total) throw new Error('model size ' + off);
    const sess = await ort.InferenceSession.create(buf, { executionProviders:['wasm'], graphOptimizationLevel:'all' });
    const out = { ort, sess }; loading.done = true; return out;
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

// canvas + region (px) → Float32Array S×S, 0…1 (1 = object: lenses, bridge, temples), letterboxed to keep aspect ratio
export async function segment(canvas, roi){
  const { ort, sess } = await loadRimless();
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
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) x[k * N + i] = (d[i * 4 + k] / 255 - M[k]) / SD[k];
  const out = await sess.run({ input:new ort.Tensor('float32', x, [1, 3, S, S]) });
  const mask = out.mask.data; mask._pad = { ox, oy, dw, dh };
  return { mask, S };
}

/* Mask → the two lens outlines.
   Thin metal (temples, bridge, nose-pad arms) is removed with an opening ~1.6 mm wide; the lens outline itself is
   then read on the ORIGINAL mask (so corners stay sharp), inside the lens blob grown back by that radius.
   Returns { lenses:[{ pts (canvas px), cx, cy, w, h (mm) }], gap (mm, lens to lens) } or null. */
export function lensesFromMask(mask, S, roi, sPx){
  for (const f of [1.6, 2.6, 3.6]){ const r = lensesAt(mask, S, roi, sPx, f); if (r) return r; }   // stronger cut when a temple stays glued to a lens
  return null;
}

// bounding box (canvas px) of everything the model marked — used to zoom in for a second look
export function maskBox(mask, S, roi){
  const { ox, oy, dw, dh } = mask._pad || { ox:0, oy:0, dw:S, dh:S };
  let x0 = S, x1 = -1, y0 = S, y1 = -1;
  for (let y = oy; y < oy + dh; y++) for (let x = ox; x < ox + dw; x++) if (mask[y * S + x] > 0.5){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; const sx = (roi.x1 - roi.x0) / dw, sy = (roi.y1 - roi.y0) / dh;
  return { x0:roi.x0 + (x0 - ox) * sx, x1:roi.x0 + (x1 + 1 - ox) * sx, y0:roi.y0 + (y0 - oy) * sy, y1:roi.y0 + (y1 + 1 - oy) * sy }; }

function lensesAt(mask, S, roi, sPx, rmm){
  const { ox, oy, dw, dh } = mask._pad || { ox:0, oy:0, dw:S, dh:S };
  const sx = (roi.x1 - roi.x0) / dw, sy = (roi.y1 - roi.y0) / dh, N = S * S;
  const B = new Uint8Array(N);
  for (let y = oy; y < oy + dh; y++) for (let x = ox; x < ox + dw; x++){ const i = y * S + x; if (mask[i] > 0.75) B[i] = 1; }
  const r = Math.max(1, Math.round(rmm * sPx / Math.max(sx, sy)));
  const pass = (A, rad, mx, horiz) => { const O = new Uint8Array(N);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++){ let v = mx ? 0 : 1;
      for (let d = -rad; d <= rad; d++){ const xx = horiz ? x + d : x, yy = horiz ? y : y + d; const a = xx < 0 || yy < 0 || xx >= S || yy >= S ? 0 : A[yy * S + xx];
        if (mx && a){ v = 1; break; } if (!mx && !a){ v = 0; break; } }
      O[y * S + x] = v; } return O; };
  const morph = (A, rad, mx) => pass(pass(A, rad, mx, true), rad, mx, false);
  const O = morph(morph(B, r, false), r, true);             // opening: thin metal goes away
  const lab = new Int32Array(N).fill(-1), st = new Int32Array(N), comps = [];
  for (let i = 0; i < N; i++) if (O[i] && lab[i] < 0){ let sp = 0, n = 0, x0 = S, x1 = 0, y0 = S, y1 = 0, cx = 0, cy = 0; const id = comps.length; st[sp++] = i; lab[i] = id;
    while (sp){ const j = st[--sp], x = j % S, y = (j / S) | 0; n++; cx += x; cy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && O[j - 1] && lab[j - 1] < 0){ lab[j - 1] = id; st[sp++] = j - 1; } if (x < S - 1 && O[j + 1] && lab[j + 1] < 0){ lab[j + 1] = id; st[sp++] = j + 1; }
      if (y > 0 && O[j - S] && lab[j - S] < 0){ lab[j - S] = id; st[sp++] = j - S; } if (y < S - 1 && O[j + S] && lab[j + S] < 0){ lab[j + S] = id; st[sp++] = j + S; } }
    const wm = (x1 - x0 + 1) * sx / sPx, hm = (y1 - y0 + 1) * sy / sPx;
    comps.push({ id, n, x0, x1, y0, y1, cx:cx / n, cy:cy / n, wm, hm, fill:n / ((x1 - x0 + 1) * (y1 - y0 + 1)) }); }
  const cand = comps.filter(c => c.wm > 28 && c.wm < 75 && c.hm > 18 && c.hm < 64 && c.fill > 0.55 && c.wm / c.hm > 0.7 && c.wm / c.hm < 2.6);
  window.__rimlessDbg = { r, comps:comps.filter(c => c.n > 200).map(c => [c.wm.toFixed(1), c.hm.toFixed(1), c.fill.toFixed(2)]) };
  if (!cand.length) return null;
  let pair = null;
  for (const a of cand) for (const b of cand){ if (a === b || a.cx > b.cx) continue;
    const gap = (b.x0 - a.x1) * sx / sPx; if (gap < 5 || gap > 32) continue;
    if (Math.abs(a.cy - b.cy) * sy / sPx > 10 || a.wm / b.wm < 0.85 || a.wm / b.wm > 1.18 || a.hm / b.hm < 0.85 || a.hm / b.hm > 1.18) continue;
    const sc = a.n + b.n; if (!pair || sc > pair.sc) pair = { a, b, sc }; }
  const use = pair ? [pair.a, pair.b] : [cand.sort((u, v) => v.n - u.n)[0]];
  // the blob grown back by r (so the outline can reach the true corners, but not run up a temple)
  const grow = c => { const G = new Uint8Array(N); for (let i = 0; i < N; i++) if (lab[i] === c.id) G[i] = 1; return morph(G, r + 1, true); };
  // radius in 1° steps; then cut short outward bumps (an endpiece, a nose pad) and fill thin dips — a lens edge is smooth
  const win = (a, deg, mx) => { const h = deg >> 1; return a.map((_, i) => { let v = a[i]; for (let d = -h; d <= h; d++){ const u = a[(i + d + 360) % 360]; if (mx ? u > v : u < v) v = u; } return v; }); };
  const lenses = use.map(c => { const G = grow(c), rad = [];
    for (let a = 0; a < 360; a++){ const t = a / 180 * Math.PI, ux = Math.cos(t), uy = -Math.sin(t); let last = 0;
      for (let e = 0; e < S; e += 0.5){ const x = Math.round(c.cx + ux * e), y = Math.round(c.cy + uy * e); if (x < 0 || y < 0 || x >= S || y >= S) break;
        const i = y * S + x; if (!G[i]) { if (e - last > 3 * r) break; continue; } if (B[i]) last = e; }
      rad.push(last + 0.5); }
    const sm = win(win(win(win(rad, 6, true), 6, false), 24, false), 24, true), pts = [];
    for (let a = 0; a < 360; a++){ const t = a / 180 * Math.PI; pts.push([roi.x0 + (c.cx + Math.cos(t) * sm[a] - ox) * sx, roi.y0 + (c.cy - Math.sin(t) * sm[a] - oy) * sy]); }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { pts, cx:roi.x0 + (c.cx - ox) * sx, cy:roi.y0 + (c.cy - oy) * sy, w:(Math.max(...xs) - Math.min(...xs)) / sPx, h:(Math.max(...ys) - Math.min(...ys)) / sPx,
      x0:Math.min(...xs), x1:Math.max(...xs) }; });
  let gap = null;
  if (lenses.length === 2){ const [L, Rr] = lenses.slice().sort((u, v) => u.cx - v.cx); gap = (Rr.x0 - L.x1) / sPx; }
  return { lenses, gap };
}
