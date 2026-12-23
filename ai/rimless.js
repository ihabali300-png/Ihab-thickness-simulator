// 🔍 Rimless lenses: BiRefNet-lite (fine-edge segmentation) running on the phone with ONNX Runtime Web (wasm).
// Model: BiRefNet general, Swin-tiny, exported at 768×768 with native DeformConv (opset 19), int8 weights (~145 MB).
// Downloaded once in 4 parts from /models/birefnet/ and kept by the service worker.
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

// canvas + region (px) → Float32Array S×S, 0…1 (1 = object: lenses, bridge, temples), letterboxed to keep aspect ratio
export async function segment(canvas, roi){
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
  let mask;
  if (eng.worker){
    const r = await callWorker('run', { x }, [x.buffer]);
    mask = r.mask;
  } else {
    const out = await eng.sess.run({ input:new eng.ort.Tensor('float32', x, [1, 3, S, S]) });
    mask = out.mask.data;
  }
  mask._pad = { ox, oy, dw, dh }; mask._gray = gray;
  return { mask, S };
}

/* Mask → the two lens outlines.
   Thin metal (temples, bridge, nose-pad arms) is removed with an opening ~1.6 mm wide; the lens outline itself is
   then read on the ORIGINAL mask (so corners stay sharp), inside the lens blob grown back by that radius.
   Returns { lenses:[{ pts (canvas px), cx, cy, w, h (mm) }], gap (mm, lens to lens) } or null. */
export function lensesFromMask(mask, S, roi, sPx, opts = {}){
  let bestSingle = null;
  for (const f of [1.6, 2.6, 3.6]){
    const r = lensesAt(mask, S, roi, sPx, f, opts);
    if (!r) continue;
    if (r.bad) return null;          // pair found but failed symmetry gate → stop (don't escalate opening to bypass gate)
    if (r.lenses.length === 2) return r;
    if (!bestSingle) bestSingle = r; // remember earliest clean single lens (least erosion), keep checking if a pair separates
  }
  return bestSingle;
}

// bounding box (canvas px) of everything the model marked — used to zoom in for a second look
export function maskBox(mask, S, roi){
  const { ox, oy, dw, dh } = mask._pad || { ox:0, oy:0, dw:S, dh:S };
  let x0 = S, x1 = -1, y0 = S, y1 = -1;
  for (let y = oy; y < oy + dh; y++) for (let x = ox; x < ox + dw; x++) if (mask[y * S + x] > 0.5){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; const sx = (roi.x1 - roi.x0) / dw, sy = (roi.y1 - roi.y0) / dh;
  return { x0:roi.x0 + (x0 - ox) * sx, x1:roi.x0 + (x1 + 1 - ox) * sx, y0:roi.y0 + (y0 - oy) * sy, y1:roi.y0 + (y1 + 1 - oy) * sy }; }

function lensesAt(mask, S, roi, sPx, rmm, opts = {}){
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
    if (Math.abs(a.cy - b.cy) * sy / sPx > (opts.mat ? 10 : 14) || a.wm / b.wm < 0.85 || a.wm / b.wm > 1.18 || a.hm / b.hm < 0.85 || a.hm / b.hm > 1.18) continue;
    const sc = a.n + b.n; if (!pair || sc > pair.sc) pair = { a, b, sc }; }
  const use = pair ? [pair.a, pair.b] : [cand.sort((u, v) => v.n - u.n)[0]];
  // the blob grown back by r (so the outline can reach the true corners, but not run up a temple)
  const grow = c => { const G = new Uint8Array(N); for (let i = 0; i < N; i++) if (lab[i] === c.id) G[i] = 1; return morph(G, r + 1, true); };
  // radius in 1° steps; then cut short outward bumps (an endpiece, a nose pad) and fill thin dips — a lens edge is smooth
  const win = (a, deg, mx) => { const h = deg >> 1; return a.map((_, i) => { let v = a[i]; for (let d = -h; d <= h; d++){ const u = a[(i + d + 360) % 360]; if (mx ? u > v : u < v) v = u; } return v; }); };
  // convex hull + dent stats + arc-length uniform smoothing (rimless lenses are convex & smooth — fills temple/pad dents and kills polygon facets)
  const hull2D = P => {
    const Q = P.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of Q){ while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = Q.length - 1; i >= 0; i--){ const p = Q[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const rayPoly = (Q, cx, cy, t) => {
    const ux = Math.cos(t), uy = -Math.sin(t); let best = 0;
    for (let i = 0, j = Q.length - 1; i < Q.length; j = i++){
      const ax = Q[j][0] - cx, ay = Q[j][1] - cy, ex = Q[i][0] - Q[j][0], ey = Q[i][1] - Q[j][1], den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const sR = (ax * ey - ay * ex) / den, u = (ax * uy - ay * ux) / den;
      if (sR > 0 && u >= 0 && u <= 1 && sR > best) best = sR;
    }
    return best;
  };
  // Selective dent filling (hull ONLY where a real inward dent exists, keeping the true curved edge elsewhere)
  // + Fourier descriptor low-pass (K = 12 harmonics, cosine taper 6..12) so curves are silky-smooth with zero polygonal flat chords.
  const fillRealDents = (sm, cx, cy, Hh) => {
    const Rh = Array.from({ length:360 }, (_, a) => rayPoly(Hh, cx, cy, a / 180 * Math.PI));
    const gap = Rh.map((rh, a) => Math.max(0, rh - sm[a]));
    const out = sm.slice(), p = ppm || 1, thr = 0.45 * p, minDeep = 2.0 * p, maxDeep = 16 * p;
    let i = 0; while (i < 360 && gap[i] > thr) i++;
    for (let k = 0; k < 360; k++){
      const a = (i + k) % 360; if (gap[a] <= thr) continue;
      let e = k; while (e < 360 && gap[(i + e) % 360] > thr) e++;
      let deep = 0; for (let q = k; q < e; q++) deep = Math.max(deep, gap[(i + q) % 360]);
      if (deep >= minDeep && deep <= maxDeep){
        for (let q = k; q < e; q++) out[(i + q) % 360] = Rh[(i + q) % 360];
      }
      k = e;
    }
    return out;
  };
  const fourierSmooth = (P, nPts = 360, K = 12, kTaper = 6) => {
    const cum = [0];
    for (let i = 0; i < P.length; i++){ const a = P[i], b = P[(i + 1) % P.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const perim = cum[P.length] || 1, Q = []; let j = 0;
    for (let k = 0; k < nPts; k++){
      const d = k * perim / nPts;
      while (j < P.length - 1 && cum[j + 1] < d) j++;
      const seg = Math.max(1e-6, cum[j + 1] - cum[j]), f = (d - cum[j]) / seg;
      const a = P[j], b = P[(j + 1) % P.length];
      Q.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    const N = Q.length, outX = new Float64Array(N), outY = new Float64Array(N);
    for (let h = 0; h <= K; h++){
      let rx = 0, ix = 0, ry = 0, iy = 0;
      for (let m = 0; m < N; m++){
        const th = 2 * Math.PI * h * m / N, cs = Math.cos(th), sn = Math.sin(th);
        rx += Q[m][0] * cs; ix += Q[m][0] * sn;
        ry += Q[m][1] * cs; iy += Q[m][1] * sn;
      }
      const tap = h <= kTaper ? 1 : 0.5 * (1 + Math.cos(Math.PI * (h - kTaper) / (K - kTaper + 1)));
      const w = (h ? 2 : 1) / N * tap;
      for (let m = 0; m < N; m++){
        const th = 2 * Math.PI * h * m / N, cs = Math.cos(th), sn = Math.sin(th);
        outX[m] += w * (rx * cs + ix * sn);
        outY[m] += w * (ry * cs + iy * sn);
      }
    }
    return Array.from({ length:N }, (_, m) => [outX[m], outY[m]]);
  };
  // P1: snap BiRefNet's rough outline onto the thin bright glass edge (cuts nasal nose-pad & temporal hinge leaks)
  const gray = mask._gray, ppm = sPx / sx;
  const gAt = (x, y) => {
    if (!gray || x < ox || y < oy || x >= ox + dw - 1 || y >= oy + dh - 1) return 60;
    const x0 = x | 0, y0 = y | 0, u = x - x0, v = y - y0, i0 = y0 * S + x0;
    return gray[i0] * (1 - u) * (1 - v) + gray[i0 + 1] * u * (1 - v) + gray[i0 + S] * (1 - u) * v + gray[i0 + S + 1] * u * v;
  };
  const interiorMed = (cx, cy, r0) => {
    if (!gray) return 90;
    const vals = [];
    for (let a = 0; a < 360; a += 10){
      const t = a / 180 * Math.PI, ux = Math.cos(t), uy = -Math.sin(t);
      vals.push(gAt(cx + ux * r0[a] * 0.38, cy + uy * r0[a] * 0.38));
    }
    vals.sort((a, b) => a - b);
    return vals[vals.length >> 1] || 90;
  };
  const snapRidge = (cx, cy, r0, bgMed, nasalAng) => {
    if (!gray || !(ppm > 1)) return r0;
    const dr = 0.25, loMM = -7.0, hiMM = 1.0, J = Math.round((hiMM - loMM) / dr) + 1;
    const E = new Array(360);
    for (let a = 0; a < 360; a++){
      const t = a / 180 * Math.PI, ux = Math.cos(t), uy = -Math.sin(t);
      const side = Math.abs(ux);   // 1 on nasal/temporal sides, 0 on top/bottom
      const dN = Math.abs(((a - nasalAng + 540) % 360) - 180);
      const isNasal = dN <= 58;
      // nasal searches up to -6 mm (cut silicone pad), temporal up to -1.7 mm (trim endpiece without snapping onto inner silver drill-mount lug)
      const minOff = isNasal ? -(1.5 + 4.5 * side * side) : -(0.9 + 0.8 * side * side);
      const e = new Float32Array(J).fill(-1e6);
      for (let j = 0; j < J; j++){
        const off = loMM + j * dr;
        if (off < minOff) continue;
        const rad = r0[a] + off * ppm;
        if (rad < 8 * ppm) continue;
        // thin bright glass edge: brighter right at rad than both 1.5–2.4 mm inside AND 1.3–2.2 mm outside
        const g0 = gAt(cx + ux * rad, cy + uy * rad);
        const gm = gAt(cx + ux * (rad - 0.3 * ppm), cy + uy * (rad - 0.3 * ppm));
        const gp = gAt(cx + ux * (rad + 0.3 * ppm), cy + uy * (rad + 0.3 * ppm));
        const gi8 = gAt(cx + ux * (rad - 0.8 * ppm), cy + uy * (rad - 0.8 * ppm));
        const go8 = gAt(cx + ux * (rad + 0.8 * ppm), cy + uy * (rad + 0.8 * ppm));
        // ignore saturated ceiling-lamp glare dots & dark metal pad-arm/screw shadows (0 reward → DP glides smoothly past)
        const glare = Math.max(g0, gm, gp, gi8, go8) > 195;
        const metalDark = Math.min(g0, gm, gp, gi8, go8) < bgMed - 26;
        let ridge = 0, step = 0;
        if (!glare && !metalDark){
          const on = (g0 + gm + gp) / 3;
          const inn = (gAt(cx + ux * (rad - 1.5 * ppm), cy + uy * (rad - 1.5 * ppm)) + gAt(cx + ux * (rad - 2.4 * ppm), cy + uy * (rad - 2.4 * ppm))) / 2;
          const outv = (gAt(cx + ux * (rad + 1.3 * ppm), cy + uy * (rad + 1.3 * ppm)) + gAt(cx + ux * (rad + 2.2 * ppm), cy + uy * (rad + 2.2 * ppm))) / 2;
          ridge = Math.min(30, Math.max(0, Math.min(on - inn, on - outv)));
          step = Math.min(25, Math.max(0, on - outv));
        }
        e[j] = ridge * 1.4 + step * 0.25 - Math.abs(off) * (side > 0.6 ? 0.5 : 1.4);
      }
      E[a] = e;
    }
    // DP on actual radius smoothness (not relative to bumpy r0, so smooth glass arc cuts cleanly behind nose pads)
    const winK = 4;   // ±1.0 mm/deg max radial slope
    let prev = E[0].slice(); const back = [];
    for (let a = 1; a < 720; a++){
      const aCur = a % 360, aPrev = (a - 1) % 360, dR0 = (r0[aCur] - r0[aPrev]) / ppm;
      const e = E[aCur], cur = new Float32Array(J).fill(-1e9), bk = new Int16Array(J);
      for (let j = 0; j < J; j++){
        if (e[j] < -1e5) continue;
        const kCenter = Math.round(j + dR0 / dr);
        let kLo = Math.max(0, kCenter - winK), kHi = Math.min(J - 1, kCenter + winK);
        if (kLo > kHi){ kLo = Math.max(0, j - winK); kHi = Math.min(J - 1, j + winK); }
        let best = -1e9, bj = kLo;
        for (let k2 = kLo; k2 <= kHi; k2++){
          const drad = Math.abs(dR0 + (j - k2) * dr);
          const pen = Math.max(0, drad - 0.35) * 6.0 + drad * 0.6;
          const v = prev[k2] - pen;
          if (v > best){ best = v; bj = k2; }
        }
        cur[j] = best + e[j]; bk[j] = bj;
      }
      back.push(bk); prev = cur;
    }
    let j = 0; for (let k2 = 1; k2 < J; k2++) if (prev[k2] > prev[j]) j = k2;
    const path = new Array(720); path[719] = j;
    for (let a = 719; a > 0; a--){ j = back[a - 1][j]; path[a - 1] = j; }
    return Array.from({ length:360 }, (_, a) => r0[a] + (loMM + path[360 + a] * dr) * ppm);
  };
  // Detect occluded nasal angles (metal pad arm, silicone pad, bridge mount/screws) and reconstruct smoothly OUTWARD
  // using a superellipse fitted to the clean unoccluded boundary (top, bottom, temporal, nasal shoulders).
  const repairNasalOcclusion = (cx, cy, sm, r0, bgMed, nasalAng, upsideDown = true) => {
    const p = ppm || 1;
    const angD = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    const onBridgeHalf = t => upsideDown ? Math.sin(t) <= 0.15 : Math.sin(t) >= -0.15;
    const occ = new Uint8Array(360), brightPad = new Uint8Array(360);
    let maxInPull = 0, brightPadCnt = 0;
    const pinXs = [], pinXsAll = [];
    const sgnN = nasalAng === 0 ? 1 : -1;   // +1 if nasal is +x (left lens), -1 if nasal is -x (right lens)
    if (gray && ppm > 1){
      for (let a = 0; a < 360; a++){
        const dN = angD(a, nasalAng);
        if (dN > 52) continue;
        const t = a / 180 * Math.PI, ux = Math.cos(t), uy = -Math.sin(t);
        let gMin = 255, gMax = 0;
        for (let off = -4.2; off <= 1.4; off += 0.6){
          const r1 = sm[a] + off * p; if (r1 < 6 * p) continue;
          const v = gAt(cx + ux * r1, cy + uy * r1);
          if (v < gMin) gMin = v; if (v > gMax) gMax = v;
        }
        // Locate the nasal bridge drill-mount pin/screw (high-contrast metal sitting 1.2–5.5 mm inside the lens edge near bridge height)
        if (dN <= 24){
          const rRef = Math.min(r0[a], sm[a] + 2.5 * p);
          let bestC = 0, bestR = 0;
          for (let off = -5.5; off <= -1.2; off += 0.5){
            const r1 = rRef + off * p; if (r1 < 6 * p) continue;
            let lo = 255, hi = 0;
            for (const dx of [-0.7, 0, 0.7]) for (const dy of [-0.7, 0, 0.7]){
              const v = gAt(cx + ux * r1 + dx * p, cy + uy * r1 + dy * p);
              if (v < lo) lo = v; if (v > hi) hi = v;
            }
            const c2 = hi - lo;
            if (c2 > bestC && (hi > bgMed + 40 || lo < bgMed - 26)){ bestC = c2; bestR = r1; }
          }
          if (bestC > 55 && bestR > 0){
            const pxVal = Math.abs(Math.cos(t) * bestR);
            pinXsAll.push(pxVal);
            if (onBridgeHalf(t)) pinXs.push(pxVal);
          }
        }
        const inPull = r0[a] - sm[a];
        if (inPull > maxInPull) maxInPull = inPull;
        if (gMax > bgMed + 50){ brightPad[a] = 1; brightPadCnt++; }
        if (gMin < bgMed - 24 || gMax > bgMed + 50 || inPull > 1.5 * p) occ[a] = 1;
      }
    }
    // Median radial-x of the nasal bridge drill-mount pin
    const pinUse = pinXs.length >= 3 ? pinXs : pinXsAll;
    pinUse.sort((u, v) => u - v);
    const pinX = pinUse.length >= 3 ? pinUse[pinUse.length >> 1] : null;
    // Check if the nasal edge actually has a real defect (inward cut, notch, or outward silicone pad) — don't disturb clean edges like r9!
    const rawP0 = Array.from({ length:360 }, (_, a) => { const t = a / 180 * Math.PI; return [cx + Math.cos(t) * sm[a], cy - Math.sin(t) * sm[a]]; });
    const H0 = hull2D(rawP0);
    let nasalDent = 0;
    for (let a = 0; a < 360; a++) if (angD(a, nasalAng) <= 58){
      const d = Math.max(0, rayPoly(H0, cx, cy, a / 180 * Math.PI) - sm[a]);
      if (d > nasalDent) nasalDent = d;
    }
    // Only repair if the nasal edge actually has a real inward cut or dent — never disturb clean edges like r9!
    if (maxInPull < 1.5 * p && nasalDent < 1.4 * p) return { rad:sm.slice(), occ:new Uint8Array(360), occFrac:0 };
    // dilate occluded mask by ±6° and bridge short (≤ 20°) shadowed gaps between nose pad & bridge mount
    const occ2 = new Uint8Array(360);
    for (let a = 0; a < 360; a++) if (occ[a]) for (let d = -6; d <= 6; d++){ const aa = (a + d + 360) % 360; if (angD(aa, nasalAng) <= 56) occ2[aa] = 1; }
    for (let a = 0; a < 360; a++){
      if (occ2[a] || angD(a, nasalAng) > 56) continue;
      let lb = 1, lf = 1;
      while (lb <= 20 && !occ2[(a - lb + 360) % 360]) lb++;
      while (lf <= 20 && !occ2[(a + lf) % 360]) lf++;
      if (lb <= 20 && lf <= 20 && lb + lf <= 22) occ2[a] = 1;
    }
    let occCnt = 0; for (let a = 0; a < 360; a++) if (occ2[a]) occCnt++;
    if (occCnt < 8) return { rad:sm.slice(), occ:occ2, occFrac:0 };
    // Gather clean (unoccluded) points in local coords around (cx, cy)
    const clean = [];
    let xMin = 1e9, xMax = -1e9, yMin = 1e9, yMax = -1e9;
    for (let a = 0; a < 360; a++){
      const t = a / 180 * Math.PI, x = Math.cos(t) * sm[a], y = -Math.sin(t) * sm[a];
      if (!occ2[a]){
        const nearShoulder = angD(a, nasalAng) <= 85;
        clean.push({ a, x, y, w:nearShoulder ? 2.2 : 1.0 });
      }
      if (x < xMin) xMin = x; if (x > xMax) xMax = x; if (y < yMin) yMin = y; if (y > yMax) yMax = y;
    }
    if (clean.length < 120) return { rad:sm.slice(), occ:occ2, occFrac:occCnt / 112 };
    // Fit superellipse (xc, yc, rx, ry, n) to clean points via fast coordinate descent (< 1 ms)
    let xc0 = (xMin + xMax) / 2, yc0 = (yMin + yMax) / 2, rx0 = Math.max(10 * p, (xMax - xMin) / 2), ry0 = Math.max(8 * p, (yMax - yMin) / 2);
    // Anchor temporal extreme (clean!) and top/bottom midpoint so xc/rx never collapse inward
    const xTemp = sgnN > 0 ? xMin : xMax;
    const par = [xc0, yc0, rx0, ry0, 3.0];
    const evalErr = pr => {
      const [xc, yc, rx, ry, n] = pr;
      if (rx < rx0 - 2.0 * p || rx > rx0 + 3.5 * p || ry < ry0 - 2.0 * p || ry > ry0 + 2.5 * p || n < 2.0 || n > 5.5) return 1e18;
      if (Math.abs(xc - xc0) > 4.0 * p || Math.abs(yc - yc0) > 2.0 * p) return 1e18;
      // temporal extreme of superellipse should stay close to clean xTemp
      const xTempFit = xc - sgnN * rx;
      let err = (xTempFit - xTemp) * (xTempFit - xTemp) * 18, wSum = 18;
      for (let i = 0; i < clean.length; i++){
        const q = clean[i], dx = q.x - xc, dy = q.y - yc;
        const u = Math.abs(dx) / rx, v = Math.abs(dy) / ry;
        const f = Math.pow(Math.pow(u, n) + Math.pow(v, n), 1 / n);
        const rEst = (f - 1) * Math.hypot(dx, dy);
        err += q.w * rEst * rEst; wSum += q.w;
      }
      return err / wSum;
    };
    const steps = [1.5 * p, 1.0 * p, 1.5 * p, 1.0 * p, 0.5];
    let bestE = evalErr(par);
    for (let it = 0; it < 16; it++){
      for (let k = 0; k < 5; k++){
        const st = steps[k] * Math.pow(0.78, it);
        for (const dir of [-1, 1]){
          par[k] += dir * st;
          const e2 = evalErr(par);
          if (e2 < bestE) bestE = e2; else par[k] -= dir * st;
        }
      }
    }
    const [xc, yc, rx, ry, n] = par;
    // Ray from lens origin (0,0) to fitted superellipse at angle a (binary search on radius — exact & fast)
    const rSuper = a => {
      const t = a / 180 * Math.PI, ux = Math.cos(t), uy = -Math.sin(t);
      let lo = 4 * p, hi = Math.max(rx, ry) * 1.8;
      for (let it = 0; it < 18; it++){
        const mid = (lo + hi) * 0.5, dx = ux * mid - xc, dy = uy * mid - yc;
        const f = Math.pow(Math.abs(dx) / rx, n) + Math.pow(Math.abs(dy) / ry, n);
        if (f < 1) lo = mid; else hi = mid;
      }
      return (lo + hi) * 0.5;
    };
    // Reconstruct every contiguous occluded run on the nasal side with C0/smooth outward superellipse arc
    const out = sm.slice();
    let i0 = 0; while (i0 < 360 && occ2[i0]) i0++;
    for (let k = 0; k < 360; k++){
      const a0 = (i0 + k) % 360; if (!occ2[a0]) continue;
      let e = k; while (e < 360 && occ2[(i0 + e) % 360]) e++;
      const aStart = (i0 + k - 1 + 360) % 360, aEnd = (i0 + e) % 360, span = e - k + 1;
      const rS0 = rSuper(aStart), rS1 = rSuper(aEnd);
      const d0 = sm[aStart] - rS0, d1 = sm[aEnd] - rS1;
      // Straight chord endpoints (to guarantee outward convex bulge, never concave inward)
      const t0 = aStart / 180 * Math.PI, t1 = aEnd / 180 * Math.PI;
      const p0x = Math.cos(t0) * sm[aStart], p0y = -Math.sin(t0) * sm[aStart];
      const p1x = Math.cos(t1) * sm[aEnd], p1y = -Math.sin(t1) * sm[aEnd];
      const ex = p1x - p0x, ey = p1y - p0y;
      for (let q = k; q < e; q++){
        const a = (i0 + q) % 360, u = (q - k + 1) / span;
        let rRep = rSuper(a) + (1 - u) * d0 + u * d1;
        // Chord radius along ray a
        const ta = a / 180 * Math.PI, ux = Math.cos(ta), uy = -Math.sin(ta), den = ux * ey - uy * ex;
        if (Math.abs(den) > 1e-6){
          const rCh = (p0x * ey - p0y * ex) / den;
          if (rCh > 0) rRep = Math.max(rRep, rCh + 0.35 * p * Math.sin(Math.PI * u));
        }
        // Physical mount-pin constraint: rimless glass edge sits 1.0–3.0 mm outside the nasal drill-mount pin.
        // rMaxPin caps outward overshoot onto pad arms; rMinPin guards against inward cuts right at the bridge screw.
        if (pinX !== null && Math.abs(ux) > 0.80){
          const rMaxPin = (pinX + 3.0 * p) / Math.abs(ux);
          rRep = Math.min(rMaxPin, rRep);
          if (Math.abs(ux) > 0.93 && onBridgeHalf(ta) && !brightPad[a]){
            const rMinPin = (pinX + 1.0 * p) / Math.abs(ux);
            rRep = Math.max(rMinPin, rRep);
          }
        }
        // Outward-first on dark metal occlusions, gentle trim allowed on bright outward silicone pads (never force outward toward bloated r0!)
        const minAllow = brightPad[a] ? sm[a] - 2.5 * p : sm[a] - 0.5 * p;
        out[a] = Math.min(r0[a] + 0.5 * p, Math.max(minAllow, rRep));
      }
      k = e;
    }
    return { rad:out, occ:occ2, occFrac:occCnt / 112 };
  };
  // Detect which side is nasal for a single lens using mat centerline + physical cues (ignoring bright white price tags!)
  const detectSingleNasal = (c, sm0, bgMed) => {
    const cxFull = roi.x0 + (c.cx - ox) * sx;
    const midX = opts.matW ? opts.matW * 0.5 : (roi.x0 + roi.x1) * 0.5;
    // On the printed measuring mat the user centers the bridge on the '+' line (0.50 * matW, never 0.45):
    // if a single lens sits clearly (> 12 mm) left or right of center, the bridge is guaranteed toward midX (immune to white price tags on the temple!)
    if (opts.matW && Math.abs(cxFull - midX) > 12 * sPx) return cxFull < midX ? 0 : 180;
    const p = ppm || 1, hPx = (c.y1 - c.y0 + 1);
    const sideScore = sgn => {
      const edgeX = sgn > 0 ? c.x1 : c.x0;
      let maskMass = 0, padCnt = 0, bridgeSig = 0, tagPenalty = 0;
      const xa = Math.max(0, Math.min(S - 1, Math.round(edgeX + sgn * 6 * p)));
      const xb = Math.max(0, Math.min(S - 1, Math.round(edgeX + sgn * 36 * p)));
      const xLo = Math.min(xa, xb), xHi = Math.max(xa, xb);
      const yLo = Math.max(0, Math.round(c.cy - 0.48 * hPx)), yHi = Math.min(S - 1, Math.round(c.cy + 0.48 * hPx));
      for (let y = yLo; y <= yHi; y += 2) for (let x = xLo; x <= xHi; x += 2) if (B[y * S + x]) maskMass++;
      if (gray && p > 1){
        for (let dy = -0.40 * hPx; dy <= 0.40 * hPx; dy += 1.2 * p){
          for (let off = -1; off <= 6; off += 1.2){
            const v = gAt(edgeX + sgn * off * p, c.cy + dy);
            if (v > bgMed + 45 && v < 190) padCnt++;
          }
          for (let off = 3; off <= 14; off += 1.5){
            const v = gAt(edgeX + sgn * off * p, c.cy + dy);
            if (v > 195) tagPenalty++;   // bright white paper/plastic price tag on temporal arm
            else if (Math.abs(v - bgMed) > 26) bridgeSig++;
          }
        }
      }
      return maskMass * 0.2 + padCnt * 2.5 + bridgeSig * 0.8 - tagPenalty * 3.0;
    };
    const sRight = sideScore(1), sLeft = sideScore(-1);
    if (Math.abs(sRight - sLeft) > 12) return sRight > sLeft ? 0 : 180;
    return cxFull < midX ? 0 : 180;
  };
  // Detect whether the rimless frame was placed upside-down on the mat (brow/bridge in lower half, nose pads pointing up)
  const detectUpsideDown = entries => {
    if (!gray || !(ppm > 1)) return false;
    const p = ppm;
    let sumDy = 0, wSum = 0;
    for (const { c, nasalAng, bgMed } of entries){
      const sgnN = nasalAng === 0 ? 1 : -1, hPx = (c.y1 - c.y0 + 1);
      const edgeN = sgnN > 0 ? c.x1 : c.x0, edgeT = sgnN > 0 ? c.x0 : c.x1;
      // Bridge wire strip 4..12 mm outside the nasal edge (past the silicone pad, right on the metal bridge arch — never has a price tag!)
      // Use the strip's own median (mat background, NOT interior bgMed which can be dark on tinted sunglass lenses like r10!)
      const bgVals = [];
      for (let dy = -0.44 * hPx; dy <= 0.44 * hPx; dy += 2.0 * p) for (let off = 4; off <= 12; off += 2.0) bgVals.push(gAt(edgeN + sgnN * off * p, c.cy + dy));
      bgVals.sort((u, v) => u - v);
      const stripMed = bgVals.length ? bgVals[bgVals.length >> 1] : bgMed;
      let bWy = 0, bW = 0, padWy = 0, padW = 0;
      for (let dy = -0.44 * hPx; dy <= 0.44 * hPx; dy += 1.0 * p){
        const y = c.cy + dy;
        for (let off = 4; off <= 12; off += 1.2){
          const x = edgeN + sgnN * off * p;
          const v = gAt(x, y), vt = gAt(x, y - 0.8 * p), vb = gAt(x, y + 0.8 * p);
          if (v > 195) continue;
          const sig = Math.max(0, Math.abs(v - stripMed) - 20) + Math.max(0, Math.abs(vt - vb) - 18);
          if (sig > 0){ bWy += dy * sig; bW += sig; }
        }
        // Silicone nose pad sits right on/outside the nasal edge (-1..+4 mm) and is moderately bright (not saturated glare)
        for (let off = -1; off <= 4; off += 1.0){
          const v = gAt(edgeN + sgnN * off * p, y);
          if (v > stripMed + 38 && v < 195){ const w = v - (stripMed + 38); padWy += dy * w; padW += w; }
        }
      }
      if (bW > 40){
        sumDy += (bWy / bW) / hPx * 1.8; wSum += 1.8;
        // Nose pad hangs toward the cheek (opposite side of bridge): if pad is above bridge (padY < bridgeY) → upside-down!
        if (padW > 30){
          const padRel = ((bWy / bW) - (padWy / padW)) / hPx;
          sumDy += padRel * 1.4; wSum += 1.4;
        }
      } else {
        // Fallback to temporal mount strip ONLY when bridge strip has no signal (avoid price tags on temple!)
        let tWy = 0, tW = 0;
        for (let dy = -0.40 * hPx; dy <= 0.40 * hPx; dy += 1.0 * p){
          const y = c.cy + dy;
          for (let off = 2; off <= 9; off += 1.2){
            const x = edgeT - sgnN * off * p;
            const v = gAt(x, y), vt = gAt(x, y - 0.8 * p), vb = gAt(x, y + 0.8 * p);
            if (v > 185) continue;
            const sig = Math.max(0, Math.abs(v - bgMed) - 22) + Math.max(0, Math.abs(vt - vb) - 20);
            if (sig > 0){ tWy += dy * sig; tW += sig; }
          }
        }
        if (tW > 50){ sumDy += (tWy / tW) / hPx * 0.8; wSum += 0.8; }
      }
    }
    return wSum > 0 ? (sumDy / wSum) > 0.04 : false;
  };
  // Minimum-area bounding rectangle angle (in radians, [-pi/4..pi/4], longer side = horizontal) for single-lens leveling
  const minAreaRect = pts => {
    const H = hull2D(pts);
    if (H.length < 3) return { ang:0, asp:1 };
    let bestA = 1e18, bestAng = 0, bestAsp = 1;
    for (let i = 0; i < H.length; i++){
      const p0 = H[i], p1 = H[(i + 1) % H.length];
      let ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      const cs = Math.cos(-ang), sn = Math.sin(-ang);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of H){ const u = q[0] * cs - q[1] * sn, v = q[0] * sn + q[1] * cs; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
      let w = x1 - x0, h = y1 - y0;
      const area = w * h;
      if (area < bestA){
        bestA = area;
        if (h > w){ ang += Math.PI / 2; const tmp = w; w = h; h = tmp; }
        while (ang > Math.PI / 2) ang -= Math.PI;
        while (ang <= -Math.PI / 2) ang += Math.PI;
        bestAng = ang; bestAsp = w / Math.max(1e-6, h);
      }
    }
    return { ang:bestAng, asp:bestAsp };
  };
  const preLenses = use.map((c, idx) => { const G = grow(c), rad = [];
    for (let a = 0; a < 360; a++){ const t = a / 180 * Math.PI, ux = Math.cos(t), uy = -Math.sin(t); let last = 0;
      for (let e = 0; e < S; e += 0.5){ const x = Math.round(c.cx + ux * e), y = Math.round(c.cy + uy * e); if (x < 0 || y < 0 || x >= S || y >= S) break;
        const i = y * S + x; if (!G[i]) { if (e - last > 3 * r) break; continue; } if (B[i]) last = e; }
      rad.push(last + 0.5); }
    const sm0 = win(win(win(win(rad, 6, true), 6, false), 24, false), 24, true);
    const bgMed = interiorMed(c.cx, c.cy, sm0);
    const nasalAng = use.length === 2 ? (idx === 0 ? 0 : 180) : detectSingleNasal(c, sm0, bgMed);
    return { c, sm0, bgMed, nasalAng };
  });
  const upsideDown = detectUpsideDown(preLenses);
  const rawLenses = preLenses.map(({ c, sm0, bgMed, nasalAng }) => {
    const smSnap = snapRidge(c.cx, c.cy, sm0, bgMed, nasalAng);
    const rep = repairNasalOcclusion(c.cx, c.cy, smSnap, sm0, bgMed, nasalAng, upsideDown);
    return { c, nasalAng, smSnap, rad:rep.rad, occ:rep.occ, occFrac:rep.occFrac };
  });
  // Symmetry fusion between L and R: if one lens's nasal side was occluded/pinched while the other mirrored lens was cleaner, blend outward
  if (rawLenses.length === 2){
    const [L0, R0] = rawLenses[0].c.cx < rawLenses[1].c.cx ? [rawLenses[0], rawLenses[1]] : [rawLenses[1], rawLenses[0]];
    const p = ppm || 1;
    const fuseSide = (dst, src) => {
      for (let a = 0; a < 360; a++){
        const dN = Math.abs(((a - dst.nasalAng + 540) % 360) - 180);
        if (dN > 55) continue;
        const ma = (180 - a + 360) % 360;   // horizontal mirror angle on the other lens
        // if dst was occluded here and src was clean (or dst is > 1.2 mm shorter than src on nasal), pull smoothly toward src
        if ((dst.occ[a] && !src.occ[ma]) || (dst.occ[a] && src.rad[ma] > dst.rad[a] + 1.0 * p)){
          const w = !src.occ[ma] ? 0.65 : 0.45;
          dst.rad[a] = dst.rad[a] * (1 - w) + src.rad[ma] * w;
        }
      }
    };
    const rLcopy = L0.rad.slice(), rRcopy = R0.rad.slice();
    fuseSide(L0, { rad:rRcopy, occ:R0.occ });
    fuseSide(R0, { rad:rLcopy, occ:L0.occ });
  }
  const lenses = rawLenses.map(({ c, nasalAng, rad:sm, occFrac }) => {
    const rawPts = Array.from({ length:360 }, (_, a) => { const t = a / 180 * Math.PI; return [c.cx + Math.cos(t) * sm[a], c.cy - Math.sin(t) * sm[a]]; });
    // measure inward dents BEFORE dent-fill (used to pick the cleaner lens between L and R)
    const Hh = hull2D(rawPts);
    let dentMax = 0, dentSum = 0;
    for (let a = 0; a < 360; a++){
      const rh = rayPoly(Hh, c.cx, c.cy, a / 180 * Math.PI), d = Math.max(0, rh - sm[a]) / (ppm || 1);
      if (d > dentMax) dentMax = d; dentSum += d;
    }
    // Fill only genuine inward dents using the hull, keep the true curved edge everywhere else, then Fourier smooth (K = 10, taper 4..10)
    const smFill = fillRealDents(sm, c.cx, c.cy, Hh);
    const fillPts = Array.from({ length:360 }, (_, a) => { const t = a / 180 * Math.PI; return [c.cx + Math.cos(t) * smFill[a], c.cy - Math.sin(t) * smFill[a]]; });
    const cleanS = fourierSmooth(fillPts, 360, 10, 4);
    const pts = cleanS.map(([x, y]) => [roi.x0 + (x - ox) * sx, roi.y0 + (y - oy) * sy]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { pts, cx:roi.x0 + (c.cx - ox) * sx, cy:roi.y0 + (c.cy - oy) * sy, w:(Math.max(...xs) - Math.min(...xs)) / sPx, h:(Math.max(...ys) - Math.min(...ys)) / sPx,
      x0:Math.min(...xs), x1:Math.max(...xs), fill:c.fill, dentMax, dentMean:dentSum / 360, occFrac, nasalAng, mirror:nasalAng === 0, upsideDown }; });
  // Frame horizontal-axis de-rotation angle (radians, clockwise in image-Y-down coords)
  let rot = 0;
  if (lenses.length === 2){
    const [L, Rr] = lenses.slice().sort((u, v) => u.cx - v.cx);
    const a2 = Math.atan2(Rr.cy - L.cy, Rr.cx - L.cx);
    if (Math.abs(a2) <= 15 * Math.PI / 180) rot = a2;
  } else if (lenses.length === 1){
    const l = lenses[0], mr = minAreaRect(l.pts);
    // Only auto-level single lenses that have clear rectangular/elongated geometry (never round ovals or asymmetric teardrops)
    if (mr.asp >= 1.22 && l.fill >= 0.78 && Math.abs(mr.ang) <= 12 * Math.PI / 180) rot = mr.ang;
  }
  // Compute boxing A, B, DBL AFTER de-rotating to the frame horizontal axis!
  const csR = Math.cos(-rot), snR = Math.sin(-rot);
  const pivX = lenses.length === 2 ? (lenses[0].cx + lenses[1].cx) / 2 : lenses[0].cx;
  const pivY = lenses.length === 2 ? (lenses[0].cy + lenses[1].cy) / 2 : lenses[0].cy;
  for (const l of lenses){
    const rPts = l.pts.map(([x, y]) => { const dx = x - pivX, dy = y - pivY; return [pivX + dx * csR - dy * snR, pivY + dx * snR + dy * csR]; });
    const xs = rPts.map(p => p[0]), ys = rPts.map(p => p[1]);
    l.w = (Math.max(...xs) - Math.min(...xs)) / sPx;
    l.h = (Math.max(...ys) - Math.min(...ys)) / sPx;
    l.x0Lvl = Math.min(...xs); l.x1Lvl = Math.max(...xs);
    l.rot = rot;
  }
  let gap = null, pick = lenses[0];
  if (lenses.length === 2){
    const [L, Rr] = lenses.slice().sort((u, v) => u.cx - v.cx);
    // symmetry gate on the mat (height & tilt strict; width allows up to 4.5 mm when one lens absorbed a nose pad and the other is cleaner)
    if (opts.mat && (Math.abs(L.w - Rr.w) > 4.5 || Math.abs(L.h - Rr.h) > 2.5 || Math.abs(rot) > 15 * Math.PI / 180)) return { bad:true };
    // pick the cleaner lens (fewer dents/notches, less nasal occlusion, less outward inflation); index.html mirrors the left lens automatically
    const minW = Math.min(L.w, Rr.w);
    const bad = l => l.dentMax * 2.0 + l.dentMean * 8.0 + (l.occFrac || 0) * 1.2 + (l.w - minW) * 0.6;
    pick = bad(L) < bad(Rr) - 0.15 ? L : Rr;
    gap = (Rr.x0Lvl - L.x1Lvl) / sPx;
  } else if (opts.mat){
    // single lens on the mat (e.g. price tag hid the other lens): accept ONLY if it is a clean, full-sized lens
    const l = lenses[0];
    if (!(l.w >= 38 && l.w <= 64 && l.h >= 24 && l.h <= 54 && l.fill >= 0.72 && l.dentMax <= 4.5)) return null;
  }
  if (window.__rimlessDbg){ window.__rimlessDbg.rotDeg = +(rot * 180 / Math.PI).toFixed(2); window.__rimlessDbg.upsideDown = upsideDown; window.__rimlessDbg.mirror = !!pick.mirror; }
  return { lenses, gap, pick, rot, upsideDown };
}
