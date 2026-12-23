// Tablet Backlight Mode — classic dark-bevel ridge + symmetry fusion + corner-preserving fit
// Works on backlight-pad.pdf (both Page 1 white and Page 2 vertical stripes) in < 2 s, no AI model needed.

const yieldUI = () => new Promise(r => setTimeout(r, 0));

function fitLineTLS(pts) {
  let mx = 0, my = 0;
  for (const [x, y] of pts) { mx += x; my += y; }
  mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) {
    const dx = x - mx, dy = y - my;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const nx = -Math.sin(th), ny = Math.cos(th), c = nx * mx + ny * my;
  let maxE = 0, sumE = 0;
  for (const [x, y] of pts) {
    const d = Math.abs(nx * x + ny * y - c);
    if (d > maxE) maxE = d;
    sumE += d;
  }
  return { nx, ny, c, maxE, meanE: sumE / pts.length };
}

function intersectLines(L1, L2) {
  const det = L1.nx * L2.ny - L1.ny * L2.nx;
  if (Math.abs(det) < 1e-4) return null;
  return [(L1.c * L2.ny - L1.ny * L2.c) / det, (L1.nx * L2.c - L1.c * L2.nx) / det];
}

function sampleRadial(P) {
  const rad = new Float32Array(360);
  for (let a = 0; a < 360; a++) {
    const t = a * Math.PI / 180, ux = Math.cos(t), uy = -Math.sin(t);
    let best = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const ax = P[j][0], ay = P[j][1], ex = P[i][0] - ax, ey = P[i][1] - ay, den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const sR = (ax * ey - ay * ex) / den, u = (ax * uy - ay * ux) / den;
      if (sR > 0 && u >= 0 && u <= 1 && sR > best) best = sR;
    }
    rad[a] = best;
  }
  return rad;
}

function resampleClosed(P, N = 180) {
  const n0 = P.length;
  if (n0 < 4) return P;
  const cum = [0];
  for (let i = 0; i < n0; i++) {
    const a = P[i], b = P[(i + 1) % n0];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const perim = cum[n0] || 1, out = [];
  let j = 0;
  for (let k = 0; k < N; k++) {
    const d = k * perim / N;
    while (j < n0 - 1 && cum[j + 1] < d) j++;
    const seg = Math.max(1e-6, cum[j + 1] - cum[j]), f = (d - cum[j]) / seg;
    const a = P[j], b = P[(j + 1) % n0];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

function smooth1D(arr, rad) {
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let s = 0, n = 0;
    for (let d = -rad; d <= rad; d++) {
      const j = i + d;
      if (j >= 0 && j < arr.length) { s += arr[j]; n++; }
    }
    out[i] = s / n;
  }
  return out;
}

function morphBox(src, W, H, rad, isDilate) {
  const tmp = new Uint8Array(W * H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = isDilate ? 0 : 1;
      for (let d = -rad; d <= rad; d++) {
        const xx = x + d;
        const a = (xx < 0 || xx >= W) ? 0 : src[row + xx];
        if (isDilate && a) { v = 1; break; }
        if (!isDilate && !a) { v = 0; break; }
      }
      tmp[row + x] = v;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = isDilate ? 0 : 1;
      for (let d = -rad; d <= rad; d++) {
        const yy = y + d;
        const a = (yy < 0 || yy >= H) ? 0 : tmp[yy * W + x];
        if (isDilate && a) { v = 1; break; }
        if (!isDilate && !a) { v = 0; break; }
      }
      out[y * W + x] = v;
    }
  }
  return out;
}

function distToMask(mask, W, H, maxD) {
  const D = new Uint8Array(W * H).fill(maxD);
  for (let i = 0; i < W * H; i++) if (mask[i]) D[i] = 0;
  for (let y = 1; y < H; y++) {
    const row = y * W;
    for (let x = 1; x < W; x++) {
      const i = row + x;
      const v = Math.min(D[i], D[i - 1] + 1, D[i - W] + 1);
      D[i] = v < maxD ? v : maxD;
    }
  }
  for (let y = H - 2; y >= 0; y--) {
    const row = y * W;
    for (let x = W - 2; x >= 0; x--) {
      const i = row + x;
      const v = Math.min(D[i], D[i + 1] + 1, D[i + W] + 1);
      D[i] = v < maxD ? v : maxD;
    }
  }
  return D;
}

/**
 * Measure a rimless (or thin-rim) frame photographed face-down on a backlit tablet showing backlight-pad.pdf.
 * @param {object} cv - initialized OpenCV.js module
 * @param {HTMLCanvasElement|HTMLImageElement|ImageBitmap} src - photo source
 * @param {object} [opts] - { A?: number (default 50), fRatio?: number (default 0.665), baseRmm?: number (120), wrapDeg?: number (7.5), onProgress?: fn, makeDebugOverlay?: bool }
 */
export async function measureTablet(cv, src, opts = {}) {
  const t0 = performance.now();
  const prog = opts.onProgress || (() => {});
  const A_REF = (opts.A && opts.A > 35 && opts.A < 70) ? opts.A : 50.0;
  const fRatio = opts.fRatio || 0.665;
  const baseRmm = opts.baseRmm !== undefined ? opts.baseRmm : 120.0;
  const wrapDeg = opts.wrapDeg !== undefined ? opts.wrapDeg : 7.5;

  // 1) Draw source image into working canvas (max side 1800 px)
  const srcW = src.naturalWidth || src.width, srcH = src.naturalHeight || src.height;
  const k0 = Math.min(1, 1800 / Math.max(srcW, srcH));
  const W0 = Math.round(srcW * k0), H0 = Math.round(srcH * k0);
  const c0 = document.createElement('canvas'); c0.width = W0; c0.height = H0;
  const g0 = c0.getContext('2d', { willReadFrequently: true });
  g0.drawImage(src, 0, 0, W0, H0);
  const id0 = g0.getImageData(0, 0, W0, H0).data;

  prog('🔎 بدور على شاشة التابلت وعلامات الزوايا…');
  await yieldUI();

  // 2) Downscaled bright backlit screen component
  const ds = 2, Ws = (W0 / ds) | 0, Hs = (H0 / ds) | 0;
  const Gs = new Float32Array(Ws * Hs), Sat = new Float32Array(Ws * Hs);
  for (let y = 0; y < Hs; y++) for (let x = 0; x < Ws; x++) {
    const i = ((y * ds) * W0 + (x * ds)) * 4;
    const r = id0[i], gr = id0[i + 1], b = id0[i + 2];
    Gs[y * Ws + x] = 0.299 * r + 0.587 * gr + 0.114 * b;
    Sat[y * Ws + x] = Math.max(r, gr, b) - Math.min(r, gr, b);
  }
  const bright = new Uint8Array(Ws * Hs);
  const sampleG = [];
  for (let i = 0; i < Gs.length; i += 17) sampleG.push(Gs[i]);
  sampleG.sort((a, b) => a - b);
  const bgEst = sampleG[Math.floor(sampleG.length * 0.72)] || 160;
  if (bgEst < 110) return { ok: false, reason: 'الشاشة المنوّرة مش باينة بوضوح — عليّ إضاءة التابلت وصوّر من فوق' };
  const thrScr = Math.max(95, bgEst - 45);
  for (let i = 0; i < Gs.length; i++) if (Gs[i] > thrScr && Sat[i] < 45) bright[i] = 1;

  const lab = new Int32Array(Ws * Hs).fill(-1), stk = new Int32Array(Ws * Hs);
  let bestC = null;
  for (let i = 0; i < Ws * Hs; i++) {
    if (!bright[i] || lab[i] >= 0) continue;
    let sp = 0, n = 0, x0 = Ws, x1 = 0, y0 = Hs, y1 = 0;
    stk[sp++] = i; lab[i] = 1;
    while (sp) {
      const j = stk[--sp], x = j % Ws, y = (j / Ws) | 0;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bright[j - 1] && lab[j - 1] < 0) { lab[j - 1] = 1; stk[sp++] = j - 1; }
      if (x < Ws - 1 && bright[j + 1] && lab[j + 1] < 0) { lab[j + 1] = 1; stk[sp++] = j + 1; }
      if (y > 0 && bright[j - Ws] && lab[j - Ws] < 0) { lab[j - Ws] = 1; stk[sp++] = j - Ws; }
      if (y < Hs - 1 && bright[j + Ws] && lab[j + Ws] < 0) { lab[j + Ws] = 1; stk[sp++] = j + Ws; }
    }
    if (!bestC || n > bestC.n) bestC = { n, x0, x1, y0, y1 };
  }
  if (!bestC || bestC.n < Ws * Hs * 0.12) {
    return { ok: false, reason: 'ملقتش شاشة التابلت البيضا في الصورة — قرّب الكاميرا عشان صفحة التابلت تبقى واضحة' };
  }
  const scr = bestC;
  const scrW = scr.x1 - scr.x0, scrH = scr.y1 - scr.y0;
  if (scrW < 120 || scrH < 120) return { ok: false, reason: 'شاشة التابلت صغيرة جداً في الصورة — قرّب شوية' };

  // 3) Find active page band inside screen (supports 1-page or 2-page PDF view)
  const rowMetal = new Float32Array(Hs);
  const xScan0 = scr.x0 + Math.round(scrW * 0.12), xScan1 = scr.x1 - Math.round(scrW * 0.12);
  for (let y = scr.y0 + 4; y < scr.y1 - 4; y++) {
    const rowVals = [];
    for (let x = xScan0; x < xScan1; x += 6) rowVals.push(Gs[y * Ws + x]);
    rowVals.sort((a, b) => a - b);
    const rowMed = rowVals.length ? rowVals[rowVals.length >> 1] : bgEst;
    let mSig = 0;
    for (let x = xScan0; x < xScan1; x++) {
      const idx = y * Ws + x;
      const i0 = ((y * ds) * W0 + (x * ds)) * 4;
      const r = id0[i0], gr = id0[i0 + 1], b = id0[i0 + 2];
      const isRedInk = (r - gr > 18 && r - b > 18);
      const isGold = (!isRedInk && gr - b > 10 && r - b > 18 && Gs[idx] < rowMed - 14);
      const isDarkMetal = (!isRedInk && Gs[idx] < rowMed - 58 && Math.abs(r - b) < 35);
      if (isGold || isDarkMetal) mSig++;
    }
    rowMetal[y] = mSig;
  }
  let glassY = (scr.y0 + scr.y1) / 2, bestM = -1;
  const bandH = Math.round(scrW * 0.25);
  for (let y = scr.y0 + 20; y < scr.y1 - 20; y++) {
    let s = 0;
    for (let dy = -Math.round(bandH * 0.5); dy <= Math.round(bandH * 0.5); dy++) {
      const yy = y + dy; if (yy >= scr.y0 && yy < scr.y1) s += rowMetal[yy];
    }
    if (s > bestM) { bestM = s; glassY = y; }
  }

  // 4) Aspect-guided coupled 4 L-corner detection at full W0×H0 resolution
  const G0 = new Float32Array(W0 * H0);
  for (let i = 0; i < W0 * H0; i++) G0[i] = 0.299 * id0[i * 4] + 0.587 * id0[i * 4 + 1] + 0.114 * id0[i * 4 + 2];
  const at0 = (x, y) => G0[Math.max(0, Math.min(H0 - 1, y | 0)) * W0 + Math.max(0, Math.min(W0 - 1, x | 0))];

  const scrEdgeY = (xFull, fromBottom) => {
    const xs = Math.max(scr.x0 + 2, Math.min(scr.x1 - 2, Math.round(xFull / ds)));
    if (fromBottom) {
      for (let y = scr.y1; y >= scr.y0; y--) if (bright[y * Ws + xs]) return y * ds;
      return scr.y1 * ds;
    }
    for (let y = scr.y0; y <= scr.y1; y++) if (bright[y * Ws + xs]) return y * ds;
    return scr.y0 * ds;
  };
  const scrEdgeX = (yFull, fromRight) => {
    const ys = Math.max(scr.y0 + 2, Math.min(scr.y1 - 2, Math.round(yFull / ds)));
    if (fromRight) {
      for (let x = scr.x1; x >= scr.x0; x--) if (bright[ys * Ws + x]) return x * ds;
      return scr.x1 * ds;
    }
    for (let x = scr.x0; x <= scr.x1; x++) if (bright[ys * Ws + x]) return x * ds;
    return scr.x0 * ds;
  };

  const findLCornerTopK = (cx0, cy0, sxDir, syDir, radX, radY, armLen, K = 6) => {
    const xA = Math.max(armLen + 6, Math.round(cx0 - radX));
    const xB = Math.min(W0 - armLen - 7, Math.round(cx0 + radX));
    const yA = Math.max(armLen + 6, Math.round(cy0 - radY));
    const yB = Math.min(H0 - armLen - 7, Math.round(cy0 + radY));
    const evalAt = (x, y) => {
      const oxS = Math.round((x - sxDir * 14) / ds), oyS = Math.round((y - syDir * 14) / ds);
      const oxH = Math.round((x - sxDir * 14) / ds), oyH = Math.round(y / ds);
      const oxV = Math.round(x / ds), oyV = Math.round((y - syDir * 14) / ds);
      if (oxS < 0 || oxS >= Ws || oyS < 0 || oyS >= Hs || !bright[oyS * Ws + oxS]) return -1e6;
      if (oxH < 0 || oxH >= Ws || oyH < 0 || oyH >= Hs || !bright[oyH * Ws + oxH]) return -1e6;
      if (oxV < 0 || oxV >= Ws || oyV < 0 || oyV >= Hs || !bright[oyV * Ws + oxV]) return -1e6;
      let bg = 0, bgN = 0;
      for (const t of [0.3, 0.6, 0.9]) {
        bg += at0(x + sxDir * armLen * t, y + syDir * 6);
        bg += at0(x + sxDir * 6, y + syDir * armLen * t);
        bgN += 2;
      }
      bg /= bgN;
      if (bg < 105) return -1e6;
      const diagOut = at0(x - sxDir * 8, y - syDir * 8);
      if (diagOut < bg - 30) return -1e6;
      let hDark = 0, vDark = 0, nSteps = 0;
      for (let d = 2; d <= armLen; d += 2) {
        const hv = Math.min(at0(x + sxDir * d, y - 1), at0(x + sxDir * d, y), at0(x + sxDir * d, y + 1));
        const vv = Math.min(at0(x - 1, y + syDir * d), at0(x, y + syDir * d), at0(x + 1, y + syDir * d));
        hDark += Math.max(0, bg - hv);
        vDark += Math.max(0, bg - vv);
        nSteps++;
      }
      hDark /= nSteps; vDark /= nSteps;
      const cornerDark = Math.max(0, bg - at0(x, y));
      const diagIn = at0(x + sxDir * 8, y + syDir * 8);
      const outsideBonus = Math.min(35, Math.max(0, diagOut - (bg - 12))) + Math.min(35, Math.max(0, diagIn - (bg - 12)));
      const pastH = Math.max(0, bg - at0(x - sxDir * 6, y)) + Math.max(0, bg - at0(x - sxDir * 10, y));
      const pastV = Math.max(0, bg - at0(x, y - syDir * 6)) + Math.max(0, bg - at0(x, y - syDir * 10));
      let outerClear = 0;
      for (let d = 4; d <= armLen; d += 4) {
        outerClear += Math.max(0, bg - at0(x + sxDir * d, y - syDir * 5));
        outerClear += Math.max(0, bg - at0(x - sxDir * 5, y + syDir * d));
      }
      outerClear /= Math.max(1, (armLen / 4) * 2);
      let afterArm = 0;
      for (const ex of [16, 24, 32]) {
        const hv = Math.min(at0(x + sxDir * (armLen + ex), y - 1), at0(x + sxDir * (armLen + ex), y), at0(x + sxDir * (armLen + ex), y + 1));
        const vv = Math.min(at0(x - 1, y + syDir * (armLen + ex)), at0(x, y + syDir * (armLen + ex)), at0(x + 1, y + syDir * (armLen + ex)));
        afterArm += Math.max(0, bg - hv) + Math.max(0, bg - vv);
      }
      afterArm /= 6;
      return Math.min(hDark, vDark) * 2.2 + cornerDark * 0.6 + outsideBonus * 0.4 - (pastH + pastV) * 1.1 - outerClear * 1.2 - afterArm * 0.7;
    };
    const cands = [];
    for (let y = yA; y <= yB; y += 2) {
      for (let x = xA; x <= xB; x += 2) {
        const s = evalAt(x, y);
        if (s > 15) cands.push([s, x, y]);
      }
    }
    cands.sort((a, b) => b[0] - a[0]);
    const peaks = [];
    for (const [, x, y] of cands) {
      let tooClose = false;
      for (const p of peaks) if (Math.hypot(p[0] - x, p[1] - y) < 16) { tooClose = true; break; }
      if (tooClose) continue;
      let fS = -1e9, fx = x, fy = y;
      for (let yy = y - 3; yy <= y + 3; yy++) for (let xx = x - 3; xx <= x + 3; xx++) {
        const sv = evalAt(xx, yy);
        if (sv > fS) { fS = sv; fx = xx; fy = yy; }
      }
      peaks.push([fx, fy, +fS.toFixed(1)]);
      if (peaks.length >= K) break;
    }
    if (!peaks.length) peaks.push([Math.round(cx0), Math.round(cy0), -100]);
    return peaks;
  };
  const findLCorner = (cx0, cy0, sxDir, syDir, radX, radY, armLen) => findLCornerTopK(cx0, cy0, sxDir, syDir, radX, radY, armLen, 1)[0];

  const pW0 = scrW * ds, pH0 = pW0 * (210 / 297);
  const isBottomPage = glassY > (scr.y0 + scr.y1) * 0.50;
  const ASP_TRUE = 265.0 / 178.0;

  const solveCoupledQuad = (isBot) => {
    const medVal = arr => { arr.sort((a, b) => a - b); return arr[arr.length >> 1]; };
    const yLs = [], yRs = [];
    for (let f = 0.12; f <= 0.30; f += 0.03) {
      yLs.push(scrEdgeY((scr.x0 + scrW * f) * ds, isBot));
      yRs.push(scrEdgeY((scr.x1 - scrW * f) * ds, isBot));
    }
    const yL = medVal(yLs), yR = medVal(yRs);
    const sgnY = isBot ? -1 : +1;
    const xLs = [], xRs = [];
    for (let f = 0.06; f <= 0.34; f += 0.035) {
      xLs.push(scrEdgeX(yL + sgnY * pH0 * f, false));
      xRs.push(scrEdgeX(yR + sgnY * pH0 * f, true));
    }
    const xL = medVal(xLs), xR = medVal(xRs);
    const localPW = Math.max(200, xR - xL);
    const localPH = localPW * (210.0 / 297.0);
    const armLen = Math.max(18, Math.round(localPW * 0.028));
    const oLList = findLCornerTopK(xL + localPW * 0.062, yL + sgnY * localPH * 0.086, +1, sgnY, localPW * 0.036, localPH * 0.044, armLen, 7);
    const oRList = findLCornerTopK(xR - localPW * 0.062, yR + sgnY * localPH * 0.086, -1, sgnY, localPW * 0.036, localPH * 0.044, armLen, 7);
    const scrSlope = (yR - yL) / Math.max(1, xR - xL);
    let bestQ = null, bestSc = -1e18;
    for (const oL of oLList) for (const oR of oRList) {
      const dx = oR[0] - oL[0], dy = oR[1] - oL[1], wB = Math.hypot(dx, dy);
      const wFrac = wB / localPW;
      if (wFrac < 0.78 || wFrac > 0.94) continue;
      const tiltErr = Math.abs(dy / Math.max(1, dx) - scrSlope);
      if (tiltErr > 0.055) continue;
      const hPred = wB / ASP_TRUE;
      const inX = isBot ? (dy / wB) : (-dy / wB);
      const inY = isBot ? (-dx / wB) : (dx / wB);
      const iL = findLCorner(oL[0] + inX * hPred, oL[1] + inY * hPred, +1, -sgnY, localPW * 0.018, localPH * 0.018, armLen);
      const iR = findLCorner(oR[0] + inX * hPred, oR[1] + inY * hPred, -1, -sgnY, localPW * 0.018, localPH * 0.018, armLen);
      const tl = isBot ? iL : oL, tr = isBot ? iR : oR, br = isBot ? oR : iR, bl = isBot ? oL : iL;
      const wT = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
      const wBot = Math.hypot(br[0] - bl[0], br[1] - bl[1]);
      const hL = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
      const hR = Math.hypot(br[0] - tr[0], br[1] - tr[1]);
      const asp = ((wT + wBot) * 0.5) / Math.max(1, (hL + hR) * 0.5);
      const aspErr = Math.abs(asp - ASP_TRUE);
      const sideErr = (Math.abs(wT - wBot) + Math.abs(hL - hR)) / Math.max(1, wB);
      const wPen = Math.max(0, wFrac - 0.915) * 4000 + Math.abs(wFrac - 0.875) * 300;
      const sc = Math.min(180, tl[2]) + Math.min(180, tr[2]) + Math.min(180, br[2]) + Math.min(180, bl[2])
        - aspErr * 6000 - sideErr * 2500 - tiltErr * 5000 - wPen;
      if (sc > bestSc) { bestSc = sc; bestQ = [tl, tr, br, bl]; }
    }
    return bestQ;
  };
  let quad = solveCoupledQuad(isBottomPage);
  if (!quad) quad = solveCoupledQuad(!isBottomPage);
  if (!quad) return { ok: false, reason: 'ملقتش علامات الزوايا الأربعة (L) بتاعة ورقة التابلت — اتأكد إن الـ 4 علامات باينين في الصورة' };

  const [cTL, cTR, cBR, cBL] = quad;
  const wTop = Math.hypot(cTR[0] - cTL[0], cTR[1] - cTL[1]);
  const wBot = Math.hypot(cBR[0] - cBL[0], cBR[1] - cBL[1]);
  const hLeft = Math.hypot(cBL[0] - cTL[0], cBL[1] - cTL[1]);
  const hRight = Math.hypot(cBR[0] - cTR[0], cBR[1] - cTR[1]);
  const lAspect = +((wTop + wBot) / Math.max(1, hLeft + hRight)).toFixed(4);
  const cornerScores = [cTL[2], cTR[2], cBR[2], cBL[2]];
  if (Math.abs(lAspect - ASP_TRUE) > 0.06 || Math.max(...cornerScores) < 10) {
    return { ok: false, lAspect, cornerScores, reason: 'علامات الزوايا الأربعة (L) مش واضحة كفاية — صوّر من فوق التابلت مباشرة بحيث الصفحة كلها تبان' };
  }

  prog('📐 بعدّل المنظور وبنضّف خلفية التابلت…');
  await yieldUI();

  // 5) Warp active L-corner box to canonical isotropic canvas (265 × 178 mm @ 6 px/mm -> 1590 × 1068 px)
  const PPM = 6.0, L_W_MM = 265.0, L_H_MM = 178.0;
  const RW = Math.round(L_W_MM * PPM), RH = Math.round(L_H_MM * PPM);
  const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [cTL[0], cTL[1], cTR[0], cTR[1], cBR[0], cBR[1], cBL[0], cBL[1]]);
  const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, RW, 0, RW, RH, 0, RH]);
  const Hmat = cv.findHomography(srcPts, dstPts, 0);
  const Hdat = Hmat.data64F;
  const cx0Img = W0 * 0.5, cy0Img = H0 * 0.5;
  const denCam = Hdat[6] * cx0Img + Hdat[7] * cy0Img + Hdat[8];
  const camRectX = (Hdat[0] * cx0Img + Hdat[1] * cy0Img + Hdat[2]) / denCam;
  const camRectY = (Hdat[3] * cx0Img + Hdat[4] * cy0Img + Hdat[5]) / denCam;
  const boxWpx0 = (wTop + wBot) * 0.5;
  const srcMat = cv.imread(c0), rectMat = new cv.Mat();
  cv.warpPerspective(srcMat, rectMat, Hmat, new cv.Size(RW, RH), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
  const rectCv = document.createElement('canvas'); rectCv.width = RW; rectCv.height = RH;
  cv.imshow(rectCv, rectMat);
  [srcPts, dstPts, Hmat, srcMat, rectMat].forEach(m => m.delete());

  // 6) Zero-Blur Phase-Tracked Vertical Stripe Cancellation + Illumination Flattening
  const rg = rectCv.getContext('2d', { willReadFrequently: true });
  const rData = rg.getImageData(0, 0, RW, RH).data;
  const rGray = new Float32Array(RW * RH);
  const rRB = new Float32Array(RW * RH);
  const rMax = new Float32Array(RW * RH);
  for (let i = 0; i < RW * RH; i++) {
    const r = rData[i * 4], gr = rData[i * 4 + 1], b = rData[i * 4 + 2];
    rGray[i] = 0.299 * r + 0.587 * gr + 0.114 * b;
    rRB[i] = r - b;
    rMax[i] = Math.max(r, gr, b);
  }
  const colTop = new Float32Array(RW), colBot = new Float32Array(RW);
  for (let x = 0; x < RW; x++) {
    const vT = [], vB = [];
    for (let y = 30; y < 210; y += 3) { const v = rGray[y * RW + x]; if (v > 100 && v < 224) vT.push(v); }
    for (let y = RH - 150; y < RH - 25; y += 3) { const v = rGray[y * RW + x]; if (v > 100 && v < 224) vB.push(v); }
    vT.sort((a, b) => a - b); vB.sort((a, b) => a - b);
    colTop[x] = vT.length ? vT[vT.length >> 1] : 165;
    colBot[x] = vB.length ? vB[vB.length >> 1] : colTop[x];
  }
  const smTop = smooth1D(colTop, 9), smBot = smooth1D(colBot, 9);
  const hpTop = new Float32Array(RW), hpBot = new Float32Array(RW);
  let hpPowT = 0, hpPowB = 0;
  for (let x = 0; x < RW; x++) {
    hpTop[x] = colTop[x] - smTop[x];
    hpBot[x] = colBot[x] - smBot[x];
    if (x >= 60 && x < RW - 60) {
      hpPowT += hpTop[x] * hpTop[x];
      hpPowB += hpBot[x] * hpBot[x];
    }
  }
  const stripeRMS = Math.sqrt(Math.max(hpPowT, hpPowB) / Math.max(1, RW - 120));
  let stripePeriod = 0;
  if (stripeRMS >= 1.2) {
    let bestP = 9, bestNormAC = -1;
    for (let lag = 7; lag <= 13; lag++) {
      let acT = 0, acB = 0;
      for (let x = 60; x < RW - 60 - lag; x++) {
        acT += hpTop[x] * hpTop[x + lag];
        acB += hpBot[x] * hpBot[x + lag];
      }
      const nAC = Math.max(acT / Math.max(1, hpPowT), acB / Math.max(1, hpPowB));
      if (nAC > bestNormAC) { bestNormAC = nAC; bestP = lag; }
    }
    if (bestNormAC > 0.22) stripePeriod = bestP;
  }
  const yTopRef = 110, yBotRef = RH - 70;
  const nZones = 4, zoneDx = new Float32Array(nZones);
  const hpAt = (arr, xf) => {
    const c = Math.max(0, Math.min(RW - 2, xf));
    const i = c | 0, f = c - i;
    return arr[i] * (1 - f) + arr[i + 1] * f;
  };
  if (stripePeriod > 0) {
    for (let z = 0; z < nZones; z++) {
      const xa = Math.round(40 + (RW - 80) * (z / nZones));
      const xb = Math.round(40 + (RW - 80) * ((z + 1) / nZones));
      let bestD = 0, bestC2 = -1e18;
      for (let dx = -5.0; dx <= 5.0; dx += 0.25) {
        let c = 0;
        for (let x = xa; x < xb; x++) c += hpBot[x] * hpAt(hpTop, x - dx);
        if (c > bestC2) { bestC2 = c; bestD = dx; }
      }
      zoneDx[z] = bestD;
    }
  }
  const globMed = Array.from(smTop).sort((a, b) => a - b)[RW >> 1] || 165;
  const rowBg = new Float32Array(RH);
  for (let y = 0; y < RH; y++) {
    const ty = Math.max(0, Math.min(1, (y - yTopRef) / (yBotRef - yTopRef)));
    const vals = [];
    for (let x = 24; x < 90; x += 4) { const v = rGray[y * RW + x] - (smTop[x] * (1 - ty) + smBot[x] * ty) + globMed; if (v > 90 && v < 228) vals.push(v); }
    for (let x = RW - 90; x < RW - 24; x += 4) { const v = rGray[y * RW + x] - (smTop[x] * (1 - ty) + smBot[x] * ty) + globMed; if (v > 90 && v < 228) vals.push(v); }
    vals.sort((a, b) => a - b);
    rowBg[y] = vals.length ? vals[vals.length >> 1] : globMed;
  }
  const rowSm = smooth1D(rowBg, 15);
  const norm = new Float32Array(RW * RH);
  for (let y = 0; y < RH; y++) {
    const ty = Math.max(0, Math.min(1, (y - yTopRef) / (yBotRef - yTopRef)));
    const rOff = rowSm[y] - globMed;
    const row = y * RW;
    for (let x = 0; x < RW; x++) {
      const bgLF = smTop[x] * (1 - ty) + smBot[x] * ty + rOff;
      let stripeSub = 0;
      if (stripePeriod > 0) {
        const zf = Math.max(0, Math.min(nZones - 1, ((x - 40) / (RW - 80)) * nZones - 0.5));
        const z0 = zf | 0, z1 = Math.min(nZones - 1, z0 + 1), zfr = zf - z0;
        const dxTot = zoneDx[z0] * (1 - zfr) + zoneDx[z1] * zfr;
        const sTop = hpAt(hpTop, x - dxTot * ty);
        const sBot = hpAt(hpBot, x + dxTot * (1 - ty));
        stripeSub = sTop * (1 - ty) + sBot * ty;
      }
      norm[row + x] = rGray[row + x] - bgLF - stripeSub;
    }
  }

  prog('🔍 بستخرج حافة العدستين وبظبط التماثل…');
  await yieldUI();

  // 7) Masks: White glare + Gold/Thick Metal Hardware
  const glareM = new Uint8Array(RW * RH);
  const metalRaw = new Uint8Array(RW * RH);
  const thickDark = new Uint8Array(RW * RH);
  for (let i = 0; i < RW * RH; i++) {
    const r = rData[i * 4], gr = rData[i * 4 + 1], b = rData[i * 4 + 2];
    const isRedInk = (r - gr > 38 && r - b > 38);
    if (rMax[i] > 232 || norm[i] > 32) glareM[i] = 1;
    if (!isRedInk && ((rRB[i] > 15 && r - gr < 35 && norm[i] < -10) || (rRB[i] > 24 && r - gr < 35))) metalRaw[i] = 1;
    const xPix = i % RW;
    if (!isRedInk && (xPix < RW * 0.16 || xPix > RW * 0.84) && rRB[i] > 11 && r - gr < 32 && norm[i] < -16) metalRaw[i] = 1;
    if (!isRedInk && norm[i] < -35) thickDark[i] = 1;
  }
  const thickCore = morphBox(thickDark, RW, RH, 6, false);
  const metalCombined = new Uint8Array(RW * RH);
  for (let i = 0; i < RW * RH; i++) if (metalRaw[i] || thickCore[i]) metalCombined[i] = 1;
  const metalM = morphBox(metalCombined, RW, RH, 4, true);
  const glareD = morphBox(glareM, RW, RH, 6, true);

  // 8) Dark-bevel ridge map with 2D periodic-stripe immunity
  const ridgeRaw = new Float32Array(RW * RH);
  const ridge = new Float32Array(RW * RH);
  const dipNonV = stripePeriod > 0 ? new Float32Array(RW * RH) : null;
  const dipVArr = stripePeriod > 0 ? new Float32Array(RW * RH) : null;
  for (let y = 8; y < RH - 8; y++) {
    const row = y * RW;
    for (let x = 8; x < RW - 8; x++) {
      const i = row + x;
      if (glareD[i] || metalM[i]) continue;
      const v0 = norm[i];
      const dv = Math.max(0, Math.min(norm[(y + 5) * RW + x] - v0, norm[(y - 5) * RW + x] - v0));
      const dh = Math.max(0, Math.min(norm[row + x + 5] - v0, norm[row + x - 5] - v0));
      const d1 = Math.max(0, Math.min(norm[(y + 4) * RW + (x + 4)] - v0, norm[(y - 4) * RW + (x - 4)] - v0));
      const d2 = Math.max(0, Math.min(norm[(y - 4) * RW + (x + 4)] - v0, norm[(y + 4) * RW + (x - 4)] - v0));
      const dnv = Math.max(dh, d1, d2);
      if (dipNonV) { dipNonV[i] = dnv; dipVArr[i] = dv; }
      const best = Math.max(dv, dnv);
      if (best > 3.0) ridgeRaw[i] = best * 1.3;
      if (best > 4.5) ridge[i] = best * 1.3;
    }
  }
  if (stripePeriod > 0 && dipNonV && dipVArr) {
    const P = stripePeriod, YD = 14;
    for (let y = YD + 8; y < RH - YD - 8; y++) {
      const row = y * RW;
      for (let x = P + 8; x < RW - P - 8; x++) {
        const i = row + x;
        const dnv = dipNonV[i];
        if (!dnv) continue;
        const lMax = Math.max(dipNonV[i - P - 1], dipNonV[i - P], dipNonV[i - P + 1]);
        const rMax2 = Math.max(dipNonV[i + P - 1], dipNonV[i + P], dipNonV[i + P + 1]);
        const uMax = Math.max(dipNonV[i - YD * RW - 1], dipNonV[i - YD * RW], dipNonV[i - YD * RW + 1]);
        const dMax = Math.max(dipNonV[i + YD * RW - 1], dipNonV[i + YD * RW], dipNonV[i + YD * RW + 1]);
        const rep = Math.min(lMax, rMax2, uMax, dMax);
        if (rep > 1.0) {
          const cleanNV = Math.max(0, dnv - rep * 1.65);
          const best = Math.max(dipVArr[i], cleanNV);
          ridgeRaw[i] = best > 3.0 ? best * 1.3 : 0;
          ridge[i] = best > 4.5 ? best * 1.3 : 0;
        }
      }
    }
  }
  const bgRidge = [];
  for (let y = 60; y < 160; y += 3) for (let x = 160; x < RW - 160; x += 6) bgRidge.push(ridge[y * RW + x]);
  bgRidge.sort((a, b) => a - b);
  const rNoise = bgRidge.length ? bgRidge[Math.floor(bgRidge.length * 0.96)] : 4;
  const rThr = Math.max(8.5, Math.min(20.0, rNoise * 1.55 + 3.0));

  const rBin = new Uint8Array(RW * RH);
  for (let y = 20; y < RH - 20; y++) for (let x = 10; x < RW - 10; x++) {
    const i = y * RW + x;
    if (ridge[i] > rThr) rBin[i] = 1;
  }
  const rBinD = morphBox(rBin, RW, RH, 1, true);
  const cLab = new Int32Array(RW * RH).fill(-1), cStk = new Int32Array(RW * RH);
  const keepComp = new Uint8Array(RW * RH);
  for (let y = 20; y < RH - 20; y++) for (let x = 10; x < RW - 10; x++) {
    const idx = y * RW + x;
    if (!rBinD[idx] || cLab[idx] >= 0) continue;
    let sp = 0, n = 0, x0 = RW, x1 = 0, y0 = RH, y1 = 0;
    const ptsC = [];
    cStk[sp++] = idx; cLab[idx] = 1;
    while (sp) {
      const j = cStk[--sp], xx = j % RW, yy = (j / RW) | 0;
      ptsC.push(j); n++;
      if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = xx + dx, ny = yy + dy;
        if (nx >= 10 && nx < RW - 10 && ny >= 20 && ny < RH - 20) {
          const nj = ny * RW + nx;
          if (rBinD[nj] && cLab[nj] < 0) { cLab[nj] = 1; cStk[sp++] = nj; }
        }
      }
    }
    const diag = Math.hypot(x1 - x0, y1 - y0);
    if (n >= 90 && diag >= 62) {
      for (const j of ptsC) keepComp[j] = 1;
    }
  }
  for (let i = 0; i < RW * RH; i++) if (!keepComp[i]) ridge[i] = 0;

  // 9) Bridge localization + bridge/pad masking + dual-lens ray-cast
  let bSumX = 0, bSumW = 0, bSumY = 0;
  for (let y = Math.round(RH * 0.18); y < Math.round(RH * 0.85); y += 2) {
    for (let x = Math.round(RW * 0.38); x < Math.round(RW * 0.62); x += 2) {
      const i = y * RW + x;
      if (metalM[i] || norm[i] < -42) { bSumX += x; bSumY += y; bSumW++; }
    }
  }
  const bridgeX = bSumW > 30 ? bSumX / bSumW : RW * 0.5;
  const bridgeY = bSumW > 30 ? bSumY / bSumW : RH * 0.5;

  const padRaw = new Uint8Array(RW * RH);
  for (let y = Math.max(0, Math.round(bridgeY - RH * 0.09)); y < Math.min(RH, Math.round(bridgeY + RH * 0.24)); y++) {
    const row = y * RW;
    if (y <= bridgeY + RH * 0.11) {
      let run = 0;
      for (let x = 20; x < RW - 20; x++) {
        if (norm[row + x] < -32) run++;
        else {
          if (run >= 15) for (let xx = x - run; xx < x; xx++) padRaw[row + xx] = 1;
          run = 0;
        }
      }
      if (run >= 15) for (let xx = RW - 20 - run; xx < RW - 20; xx++) padRaw[row + xx] = 1;
    }
    for (let x = Math.max(0, Math.round(bridgeX - RW * 0.11)); x < Math.min(RW, Math.round(bridgeX + RW * 0.11)); x++) {
      const i = row + x;
      if (Math.abs(x - bridgeX) < RW * 0.045 && norm[i] < -16) { padRaw[i] = 1; continue; }
      if (Math.abs(x - bridgeX) < RW * 0.078 && y >= bridgeY - RH * 0.04 && y <= bridgeY + RH * 0.19 && norm[i] < -68) {
        padRaw[i] = 1; continue;
      }
      if (!metalM[i] && y > bridgeY + RH * 0.01 && norm[i] < -10) {
        let nearHw = false;
        for (let dy = -20; dy <= 20 && !nearHw; dy += 4) for (let dx = -20; dx <= 20; dx += 4) {
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < RH && xx >= 0 && xx < RW && metalCombined[yy * RW + xx]) { nearHw = true; break; }
        }
        if (nearHw) padRaw[i] = 1;
      }
    }
  }
  const padD = morphBox(padRaw, RW, RH, 4, true);
  for (let i = 0; i < RW * RH; i++) if (padD[i]) { metalM[i] = 1; ridge[i] = 0; ridgeRaw[i] = 0; }

  function nAt(x, y) {
    if (x < 2 || y < 2 || x >= RW - 3 || y >= RH - 3) return 0;
    const x0 = x | 0, y0 = y | 0, u = x - x0, v = y - y0, i = y0 * RW + x0;
    return norm[i] * (1 - u) * (1 - v) + norm[i + 1] * u * (1 - v) + norm[i + RW] * (1 - u) * v + norm[i + RW + 1] * u * v;
  }
  const rAt = (x, y) => {
    if (x < 2 || y < 2 || x >= RW - 3 || y >= RH - 3) return 0;
    const x0 = x | 0, y0 = y | 0, u = x - x0, v = y - y0, i = y0 * RW + x0;
    return ridgeRaw[i] * (1 - u) * (1 - v) + ridgeRaw[i + 1] * u * (1 - v) + ridgeRaw[i + RW] * (1 - u) * v + ridgeRaw[i + RW + 1] * u * v;
  };
  const radAt = (x, y, ux, uy) => {
    const r0v = rAt(x, y);
    if (r0v <= 0) return 0;
    const v0 = nAt(x, y), step = 5.0, c26 = 0.8988, s26 = 0.4384;
    const dirsR = [
      [ux * step, uy * step],
      [(ux * c26 - uy * s26) * step, (ux * s26 + uy * c26) * step],
      [(ux * c26 + uy * s26) * step, (-ux * s26 + uy * c26) * step]
    ];
    let best = 0;
    for (const [dx, dy] of dirsR) {
      const dip = Math.min(nAt(x + dx, y + dy) - v0, nAt(x - dx, y - dy) - v0);
      if (dip > best) best = dip;
    }
    return Math.min(r0v, best * 1.3);
  };
  const isMasked = (x, y) => {
    const xi = Math.max(0, Math.min(RW - 1, Math.round(x))), yi = Math.max(0, Math.min(RH - 1, Math.round(y)));
    return !!(metalM[yi * RW + xi] || glareD[yi * RW + xi]);
  };

  const locateLensInHalf = (xLo, xHi) => {
    const yMinS = Math.max(45, Math.round(bridgeY - RH * 0.23));
    const yMaxS = Math.min(RH - 35, Math.round(bridgeY + RH * 0.40));
    const xs = [], ys = [];
    for (let y = yMinS; y <= yMaxS; y += 2) {
      const row = y * RW;
      for (let x = xLo; x <= xHi; x += 2) if (ridge[row + x] > rThr) { xs.push(x); ys.push(y); }
    }
    if (xs.length < 80) return null;
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const x0 = xs[Math.floor(xs.length * 0.02)], x1 = xs[Math.floor(xs.length * 0.98)];
    const y0 = ys[Math.floor(ys.length * 0.02)], y1 = ys[Math.floor(ys.length * 0.98)];
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const estW = x1 - x0, estH = y1 - y0;
    if (estW < RW * 0.14 || estH < RH * 0.12) return null;

    const castOuter = (ccx, ccy, minS, rxMax, ryMax) => {
      const r0 = new Float32Array(360), hxs = [], hys = [];
      let hitCnt = 0;
      const yLoLim = Math.max(20, yMinS - 25), yHiLim = Math.min(RH - 20, yMaxS + 25);
      for (let a = 0; a < 360; a++) {
        const t = a * Math.PI / 180, ux = Math.cos(t), uy = -Math.sin(t);
        const maxSa = 1.0 / Math.max(1e-5, Math.hypot(ux / rxMax, uy / ryMax));
        let maxV = 0;
        const hits = [];
        for (let r = minS; r <= maxSa; r += 1.0) {
          const xx = Math.round(ccx + ux * r), yy = Math.round(ccy + uy * r);
          if (xx < xLo - 10 || yy < yLoLim || xx > xHi + 10 || yy > yHiLim) break;
          const idx = yy * RW + xx;
          if (metalM[idx] || glareD[idx]) continue;
          const v = ridge[idx];
          if (v > rThr) {
            const v0 = norm[idx];
            const vp = nAt(ccx + ux * (r + 5), ccy + uy * (r + 5));
            const vm = nAt(ccx + ux * (r - 5), ccy + uy * (r - 5));
            if (Math.min(vp - v0, vm - v0) > 4.0) {
              if (v > maxV) maxV = v;
              hits.push([r, v]);
            }
          }
        }
        let bestR = 0;
        if (hits.length) {
          const thrOut = Math.max(rThr, maxV * 0.54);
          for (let k = hits.length - 1; k >= 0; k--) {
            if (hits[k][1] >= thrOut) { bestR = hits[k][0]; break; }
          }
        }
        r0[a] = bestR;
        if (bestR > 0) { hxs.push(ccx + ux * bestR); hys.push(ccy + uy * bestR); hitCnt++; }
      }
      if (!hitCnt) return { r0, x0: 0, x1: 0, y0: 0, y1: 0, hitCnt: 0 };
      hxs.sort((a, b) => a - b); hys.sort((a, b) => a - b);
      const qLo = Math.floor(hitCnt * 0.02), qHi = Math.min(hitCnt - 1, Math.floor(hitCnt * 0.98));
      return { r0, x0: hxs[qLo], x1: hxs[qHi], y0: hys[qLo], y1: hys[qHi], hitCnt };
    };
    let h = castOuter(cx, cy, Math.max(35, Math.min(estW, estH) * 0.25), estW * 0.64, estH * 0.66);
    if (h.hitCnt < 140) return null;
    cx = (h.x0 + h.x1) / 2; cy = (h.y0 + h.y1) / 2;
    const nw = h.x1 - h.x0, nh = h.y1 - h.y0;
    h = castOuter(cx, cy, Math.max(35, Math.min(nw, nh) * 0.25), nw * 0.62, nh * 0.64);
    if (h.hitCnt < 140) return null;

    const r0 = h.r0;
    let i0 = 0; while (i0 < 360 && r0[i0] === 0) i0++;
    for (let k = 0; k < 360; k++) {
      const a = (i0 + k) % 360;
      if (r0[a] > 0) continue;
      let e = k; while (e < 360 && r0[(i0 + e) % 360] === 0) e++;
      const rA = r0[(i0 + k - 1 + 360) % 360], rB = r0[(i0 + e) % 360], span = e - k + 1;
      for (let q = k; q < e; q++) r0[(i0 + q) % 360] = rA + (rB - rA) * (q - k + 1) / span;
      k = e;
    }
    return { cx, cy, w: h.x1 - h.x0, h: h.y1 - h.y0, x0: h.x0, x1: h.x1, y0: h.y0, y1: h.y1, r0, cnt: h.hitCnt };
  };

  let L_lens = locateLensInHalf(14, Math.round(bridgeX - 10));
  let R_lens = locateLensInHalf(Math.round(bridgeX + 10), RW - 14);
  const okLens = l => l && l.w > RW * 0.22 && l.h > RH * 0.22;
  const reSeedFrom = (good, xLo, xHi) => {
    const cx2 = 2 * bridgeX - good.cx, cy2 = good.cy;
    const r0 = new Float32Array(360);
    for (let a = 0; a < 360; a++) {
      const t = a * Math.PI / 180, ux = Math.cos(t), uy = -Math.sin(t);
      const rExp = good.r0[(180 - a + 360) % 360];
      let bestR = rExp, bestV = 0;
      for (let dr = -32; dr <= 32; dr += 1.0) {
        const r = rExp + dr; if (r < 40) continue;
        const xx = Math.round(cx2 + ux * r), yy = Math.round(cy2 + uy * r);
        if (xx < xLo || yy < 10 || xx > xHi || yy >= RH - 11) continue;
        const idx = yy * RW + xx; if (metalM[idx]) continue;
        const v = ridge[idx];
        if (v > rThr && v > bestV) { bestV = v; bestR = r; }
      }
      r0[a] = bestR;
    }
    return { cx: cx2, cy: cy2, w: good.w, h: good.h, x0: cx2 - good.w / 2, x1: cx2 + good.w / 2, y0: good.y0, y1: good.y1, r0, cnt: 300 };
  };
  if (okLens(L_lens) && (!okLens(R_lens) || R_lens.w < L_lens.w * 0.72 || R_lens.h < L_lens.h * 0.72 || Math.abs(R_lens.cy - L_lens.cy) > L_lens.h * 0.35)) {
    R_lens = reSeedFrom(L_lens, Math.round(bridgeX + 10), RW - 14);
  } else if (okLens(R_lens) && (!okLens(L_lens) || L_lens.w < R_lens.w * 0.72 || L_lens.h < R_lens.h * 0.72 || Math.abs(L_lens.cy - R_lens.cy) > R_lens.h * 0.35)) {
    L_lens = reSeedFrom(R_lens, 14, Math.round(bridgeX - 10));
  }
  const chosen = [L_lens, R_lens].filter(Boolean);
  if (!chosen.length) {
    return { ok: false, reason: 'ملقتش حواف العدستين بوضوح — اتأكد إن النظارة محطوطة وشها لتحت في نص صفحة التابلت' };
  }

  const dMetal = distToMask(metalM, RW, RH, 30);
  const dGlare = distToMask(glareD, RW, RH, 45);

  const traceRawDP = isl => {
    const cx = isl.cx, cy = isl.cy, effPPM = isl.w / A_REF, r0 = isl.r0;
    const r0s = new Float32Array(360);
    for (let a = 0; a < 360; a++) {
      const w = []; for (let d = -5; d <= 5; d++) w.push(r0[(a + d + 360) % 360]);
      w.sort((u, v) => u - v); r0s[a] = w[5];
    }
    const dr = 0.5, lo = -22, hi = 22, J = Math.round((hi - lo) / dr) + 1;
    const E = new Array(360);
    for (let a = 0; a < 360; a++) {
      const t = a * Math.PI / 180, ux = Math.cos(t), uy = -Math.sin(t);
      const e = new Float32Array(J);
      for (let j = 0; j < J; j++) {
        const off = lo + j * dr, rad = r0s[a] + off;
        const x = cx + ux * rad, y = cy + uy * rad;
        e[j] = Math.min(75, radAt(x, y, ux, uy)) * 1.6 - Math.abs(off) * 0.18;
      }
      E[a] = e;
    }
    const winK = Math.round(6 / dr);
    let prev = E[0].slice(); const back = [];
    for (let s = 1; s < 720; s++) {
      const a = s % 360, aP = (s - 1) % 360, dR0 = r0s[a] - r0s[aP];
      const e = E[a], cur = new Float32Array(J).fill(-1e9), bk = new Int16Array(J);
      for (let j = 0; j < J; j++) {
        const kC = Math.round(j + dR0 / dr);
        let kLo = Math.max(0, Math.min(J - 1, kC - winK));
        let kHi = Math.max(0, Math.min(J - 1, kC + winK));
        if (kLo > kHi) { kLo = Math.max(0, Math.min(J - 1, kC)); kHi = kLo; }
        let best = -1e9, bj = kLo;
        for (let k = kLo; k <= kHi; k++) {
          const drad = Math.abs(dR0 + (j - k) * dr);
          const pen = drad * 0.75 + Math.max(0, drad - 0.55 * effPPM) * 4.0;
          const v = prev[k] - pen;
          if (v > best) { best = v; bj = k; }
        }
        cur[j] = best + e[j]; bk[j] = bj;
      }
      back.push(bk); prev = cur;
    }
    let j = 0; for (let k = 1; k < J; k++) if (prev[k] > prev[j]) j = k;
    const path = new Array(720); path[719] = j;
    for (let s = 719; s > 0; s--) { j = back[s - 1][j]; path[s - 1] = j; }

    const rawPts = [], conf = new Float32Array(360), valid = new Uint8Array(360);
    for (let a = 0; a < 360; a++) {
      const t = a * Math.PI / 180, ux = Math.cos(t), uy = -Math.sin(t);
      let rad = r0s[a] + (lo + path[360 + a] * dr);
      const x0 = cx + ux * rad, y0 = cy + uy * rad;
      const rv = radAt(x0, y0, ux, uy);
      const ok = !isMasked(x0, y0) && rv > rThr;
      if (ok) {
        const rm = radAt(cx + ux * (rad - 0.5), cy + uy * (rad - 0.5), ux, uy);
        const rp = radAt(cx + ux * (rad + 0.5), cy + uy * (rad + 0.5), ux, uy);
        const den = (rm - 2 * rv + rp);
        if (Math.abs(den) > 1e-4) rad += Math.max(-0.5, Math.min(0.5, 0.25 * (rm - rp) / den));
        const nPeak = nAt(cx + ux * rad, cy + uy * rad);
        if (nPeak < -12) {
          const nHalf = nPeak * 0.40;
          let rOut = rad;
          for (let step = 0.5; step <= 4.0; step += 0.5) {
            const nx = cx + ux * (rad + step), ny = cy + uy * (rad + step);
            if (isMasked(nx, ny)) break;
            const nv = nAt(nx, ny);
            if (nv >= nHalf) {
              const nvPrev = nAt(cx + ux * (rad + step - 0.5), cy + uy * (rad + step - 0.5));
              const frac = (nHalf - nvPrev) / Math.max(1e-4, nv - nvPrev);
              rOut = rad + step - 0.5 + 0.5 * Math.max(0, Math.min(1, frac));
              break;
            }
          }
          rad = rOut;
        }
      }
      const px = cx + ux * rad, py = cy + uy * rad;
      rawPts.push([px, py]);
      valid[a] = ok ? 1 : 0;
      const xi = Math.max(0, Math.min(RW - 1, Math.round(px))), yi = Math.max(0, Math.min(RH - 1, Math.round(py)));
      const dm = dMetal[yi * RW + xi] / 30.0, dg = dGlare[yi * RW + xi] / 45.0;
      conf[a] = ok ? Math.min(65, rv) * (0.15 + 0.85 * dm) * (0.10 + 0.90 * dg) : 0;
    }
    return { cx, cy, rawPts, conf, valid, effPPM, w: isl.w, h: isl.h };
  };

  // Curvature-aware corner-preserving polyline/arc reconstruction
  const fitCornerPreserving = (rawCanon, validCanon, effPPM, confCanon) => {
    const N0 = rawCanon.length;
    const bridged = rawCanon.map(p => [p[0], p[1]]);
    let i0 = 0; while (i0 < N0 && !validCanon[i0]) i0++;
    if (i0 < N0) {
      for (let k = 0; k < N0; k++) {
        const a = (i0 + k) % N0;
        if (validCanon[a]) continue;
        let e = k; while (e < N0 && !validCanon[(i0 + e) % N0]) e++;
        const idxA = (i0 + k - 1 + N0) % N0, idxB = (i0 + e) % N0;
        const pA = rawCanon[idxA], pB = rawCanon[idxB], span = e - k + 1;
        const chord = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
        const findCleanPt = (startIdx, dir) => {
          let best = rawCanon[startIdx];
          for (let s = 3; s <= 12; s++) {
            const j = (startIdx + dir * s + N0) % N0;
            if (validCanon[j]) { best = rawCanon[j]; if (s >= 6) break; }
          }
          return best;
        };
        const pA0 = findCleanPt(idxA, -1), pB1 = findCleanPt(idxB, +1);
        const tAx = pA[0] - pA0[0], tAy = pA[1] - pA0[1], lA = Math.hypot(tAx, tAy);
        const tBx = pB1[0] - pB[0], tBy = pB1[1] - pB[1], lB = Math.hypot(tBx, tBy);
        const useHermite = (span >= 4 && span <= 75 && chord > 3 && lA > 2 && lB > 2);
        let mAx = 0, mAy = 0, mBx = 0, mBy = 0;
        if (useHermite) {
          const cx = (pB[0] - pA[0]) / chord, cy = (pB[1] - pA[1]) / chord;
          const uAx = tAx / lA, uAy = tAy / lA, uBx = tBx / lB, uBy = tBy / lB;
          if (uAx * cx + uAy * cy > 0.25 && uBx * cx + uBy * cy > 0.25) {
            const scaleM = chord * 0.70;
            mAx = uAx * scaleM; mAy = uAy * scaleM;
            mBx = uBx * scaleM; mBy = uBy * scaleM;
          }
        }
        const okH = (mAx !== 0 || mAy !== 0);
        for (let q = k; q < e; q++) {
          const u = (q - k + 1) / span;
          if (okH) {
            const u2 = u * u, u3 = u2 * u;
            const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
            const hx = h00 * pA[0] + h10 * mAx + h01 * pB[0] + h11 * mBx;
            const hy = h00 * pA[1] + h10 * mAy + h01 * pB[1] + h11 * mBy;
            const lx = pA[0] + (pB[0] - pA[0]) * u, ly = pA[1] + (pB[1] - pA[1]) * u;
            const dev = Math.hypot(hx - lx, hy - ly);
            if (Math.hypot(hx, hy) >= Math.hypot(lx, ly) - 0.3 * effPPM && dev <= 2.4 * effPPM) {
              bridged[(i0 + q) % N0] = [hx, hy];
            } else {
              bridged[(i0 + q) % N0] = [lx, ly];
            }
          } else {
            bridged[(i0 + q) % N0] = [pA[0] + (pB[0] - pA[0]) * u, pA[1] + (pB[1] - pA[1]) * u];
          }
        }
        k = e;
      }
    }

    const cum = [0];
    for (let i = 0; i < N0; i++) { const a = bridged[i], b = bridged[(i + 1) % N0]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const perim = cum[N0] || 1, N = 360, U = [], Uok = [], Ucf = [];
    let jj = 0;
    for (let k = 0; k < N; k++) {
      const d = k * perim / N;
      while (jj < N0 - 1 && cum[jj + 1] < d) jj++;
      const seg = Math.max(1e-6, cum[jj + 1] - cum[jj]), f = (d - cum[jj]) / seg;
      const a = bridged[jj], b = bridged[(jj + 1) % N0];
      U.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      Uok.push(!!(validCanon[jj] && validCanon[(jj + 1) % N0]));
      Ucf.push(confCanon ? (confCanon[jj] * (1 - f) + confCanon[(jj + 1) % N0] * f) : (Uok[k] ? 30 : 0));
    }
    let area2 = 0;
    for (let i = 0; i < N; i++) { const a = U[i], b = U[(i + 1) % N]; area2 += a[0] * b[1] - b[0] * a[1]; }
    const convSgn = area2 >= 0 ? 1 : -1;

    const step = Math.min(24, Math.max(7, Math.round(N * (5.0 * effPPM) / perim)));
    const turn = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p0 = U[(i - step + N) % N], p1 = U[i], p2 = U[(i + step) % N];
      const v1x = p1[0] - p0[0], v1y = p1[1] - p0[1], v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
      const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      const cr = v1x * v2y - v1y * v2x;
      turn[i] = (cr * convSgn > 0) ? Math.acos(dot) * 180 / Math.PI : 0;
    }
    const corners = [];
    const nmsR = Math.max(8, Math.round(step * 1.15));
    for (let i = 0; i < N; i++) {
      if (turn[i] < 19.0) continue;
      let isMax = true;
      for (let d = -nmsR; d <= nmsR; d++) if (d !== 0 && turn[(i + d + N) % N] > turn[i]) { isMax = false; break; }
      if (isMax) corners.push(i);
    }

    let finalPts = [], cornerCoords = [], nStraight = 0, nCurved = 0;
    if (corners.length >= 4) {
      const buildSegs = cList => {
        const out = [];
        for (let cIdx = 0; cIdx < cList.length; cIdx++) {
          const iA = cList[cIdx], iB = cList[(cIdx + 1) % cList.length];
          const len = (iB - iA + N) % N;
          const margin = Math.min(Math.floor(len * 0.20), Math.max(3, Math.round(step * 0.60)));
          const segPts = [], allSegPts = [];
          let validCnt = 0, midValidCnt = 0, midTot = 0, cfSum = 0;
          for (let k = 0; k <= len; k++) {
            const idx = (iA + k) % N;
            allSegPts.push(U[idx]);
            cfSum += Ucf[idx];
            if (Uok[idx]) validCnt++;
            if (k >= margin && k <= len - margin) {
              midTot++;
              if (Uok[idx]) { segPts.push(U[idx]); midValidCnt++; }
            }
          }
          const validFrac = validCnt / Math.max(1, len + 1);
          const midValidFrac = midValidCnt / Math.max(1, midTot);
          const meanConf = cfSum / Math.max(1, len + 1);
          const lenMM = (len * perim / N) / effPPM;
          const fitPts = segPts.length >= 5 ? segPts : allSegPts.slice(margin, Math.max(margin + 2, allSegPts.length - margin));
          const line = fitPts.length >= 3 ? fitLineTLS(fitPts) : null;
          let chordSag = 0;
          const midSlice = allSegPts.slice(margin, Math.max(margin + 2, allSegPts.length - margin));
          if (line && midSlice.length >= 4) {
            const pSA = midSlice[0], pSB = midSlice[midSlice.length - 1];
            const cdx = pSB[0] - pSA[0], cdy = pSB[1] - pSA[1], clen = Math.hypot(cdx, cdy) || 1;
            const cnx = -cdy / clen, cny = cdx / clen;
            for (let k = 1; k < midSlice.length - 1; k++) {
              const p = midSlice[k];
              const sg = Math.abs((p[0] - pSA[0]) * cnx + (p[1] - pSA[1]) * cny);
              if (sg > chordSag) chordSag = sg;
            }
          }
          const isLine = !!(line && midValidFrac >= 0.70 && line.meanE < 0.24 * effPPM && line.maxE < 0.72 * effPPM && chordSag < 0.30 * effPPM);
          out.push({ iA, iB, len, lenMM, isLine, line, fitPts, allSegPts, validFrac, midValidFrac, meanConf });
        }
        return out;
      };
      for (let pass = 0; pass < 6 && corners.length > 4; pass++) {
        const sTmp = buildSegs(corners);
        let dropIdx = -1, bestCombErr = 1e9;
        for (let cIdx = 0; cIdx < corners.length; cIdx++) {
          const sP = sTmp[(cIdx - 1 + corners.length) % corners.length], sN = sTmp[cIdx];
          if (sP.isLine && sN.isLine && sP.midValidFrac >= 0.45 && sN.midValidFrac >= 0.45) {
            const ang = Math.acos(Math.min(1, Math.abs(sP.line.nx * sN.line.nx + sP.line.ny * sN.line.ny))) * 180 / Math.PI;
            if (ang < 13.0) {
              const cLine = fitLineTLS(sP.fitPts.concat(sN.fitPts));
              if (cLine.meanE < 0.30 * effPPM && cLine.maxE < 0.95 * effPPM && cLine.meanE < bestCombErr) {
                bestCombErr = cLine.meanE; dropIdx = cIdx;
              }
            }
          }
        }
        if (dropIdx < 0) break;
        corners.splice(dropIdx, 1);
      }
      const segs = buildSegs(corners);
      for (let pass = 0; pass < 4 && segs.length > 4; pass++) {
        let dropSeg = -1;
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i];
          if (s.midValidFrac >= 0.45 && s.meanConf >= 12.0) continue;
          const sP = segs[(i - 1 + segs.length) % segs.length], sN = segs[(i + 1) % segs.length];
          if (!sP.isLine || !sN.isLine || sP.midValidFrac < 0.45 || sN.midValidFrac < 0.45) continue;
          const ix = intersectLines(sP.line, sN.line);
          if (!ix) continue;
          const pA = U[s.iA], pB = U[s.iB];
          const mid = [(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2];
          const chord = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]) || 1;
          const bulge = Math.abs((pB[0] - pA[0]) * (ix[1] - pA[1]) - (pB[1] - pA[1]) * (ix[0] - pA[0])) / chord;
          const angF = Math.acos(Math.min(1, Math.abs(sP.line.nx * sN.line.nx + sP.line.ny * sN.line.ny))) * 180 / Math.PI;
          const rIx = Math.hypot(ix[0], ix[1]), rMid = Math.hypot(mid[0], mid[1]);
          const dA = Math.hypot(ix[0] - pA[0], ix[1] - pA[1]), dB = Math.hypot(ix[0] - pB[0], ix[1] - pB[1]);
          const maxLeg = Math.max(6.5 * effPPM, chord * 1.10);
          if (angF >= 38.0 && rIx >= rMid - 0.5 * effPPM && bulge <= 1.8 * effPPM && dA < maxLeg && dB < maxLeg) {
            dropSeg = i; break;
          }
        }
        if (dropSeg < 0) break;
        segs.splice(dropSeg, 1);
      }
      for (const s of segs) { if (s.isLine) nStraight++; else nCurved++; }
      const M = segs.length, verts = [];
      for (let cIdx = 0; cIdx < M; cIdx++) {
        const sPrev = segs[(cIdx - 1 + M) % M], sNext = segs[cIdx];
        const pPrevEnd = U[sPrev.iB], pNextStart = U[sNext.iA];
        let v = [(pPrevEnd[0] + pNextStart[0]) / 2, (pPrevEnd[1] + pNextStart[1]) / 2];
        if (sPrev.isLine && sNext.isLine) {
          const ix = intersectLines(sPrev.line, sNext.line);
          const angF = Math.acos(Math.min(1, Math.abs(sPrev.line.nx * sNext.line.nx + sPrev.line.ny * sNext.line.ny))) * 180 / Math.PI;
          const gapSpan = Math.hypot(pNextStart[0] - pPrevEnd[0], pNextStart[1] - pPrevEnd[1]);
          if (ix && angF >= 26.0 && Math.hypot(ix[0] - v[0], ix[1] - v[1]) < Math.max(2.4 * effPPM, gapSpan * 1.05)) v = ix;
        } else if (sPrev.isLine) {
          const L = sPrev.line, d = L.nx * v[0] + L.ny * v[1] - L.c;
          if (Math.abs(d) <= 0.70 * effPPM) v = [v[0] - d * L.nx, v[1] - d * L.ny];
        } else if (sNext.isLine) {
          const L = sNext.line, d = L.nx * v[0] + L.ny * v[1] - L.c;
          if (Math.abs(d) <= 0.70 * effPPM) v = [v[0] - d * L.nx, v[1] - d * L.ny];
        }
        verts.push(v);
      }
      const filletBasePx = 1.15 * effPPM;
      const distPtSeg = (px, py, ax, ay, bx, by) => {
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
        return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      };
      const cornerFIn = new Float32Array(M).fill(filletBasePx);
      const cornerFOut = new Float32Array(M).fill(filletBasePx);
      const cornerWeights = new Float32Array(M).fill(0.85);
      const evalArcPt = (pIn, vA, pOut, wC, t) => {
        const mt = 1 - t, b0 = mt * mt, b1 = 2 * mt * t * wC, b2 = t * t, den = b0 + b1 + b2;
        return [(b0 * pIn[0] + b1 * vA[0] + b2 * pOut[0]) / den, (b0 * pIn[1] + b1 * vA[1] + b2 * pOut[1]) / den];
      };
      for (let cIdx = 0; cIdx < M; cIdx++) {
        const sPrev = segs[(cIdx - 1 + M) % M], sNext = segs[cIdx];
        if (!sPrev.isLine || !sNext.isLine) continue;
        const vA = verts[cIdx], vPrev = verts[(cIdx - 1 + M) % M], vB = verts[(cIdx + 1) % M];
        const dIn = Math.hypot(vA[0] - vPrev[0], vA[1] - vPrev[1]) || 1;
        const dOut = Math.hypot(vB[0] - vA[0], vB[1] - vA[1]) || 1;
        const u1x = (vPrev[0] - vA[0]) / dIn, u1y = (vPrev[1] - vA[1]) / dIn;
        const u2x = (vB[0] - vA[0]) / dOut, u2y = (vB[1] - vA[1]) / dOut;
        const intAng = Math.acos(Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y)));
        const wC = Math.max(0.45, Math.min(0.98, Math.sin(intAng * 0.5)));
        cornerWeights[cIdx] = wC;
        const maxFIn = Math.min(22.0 * effPPM, dIn * 0.85), maxFOut = Math.min(22.0 * effPPM, dOut * 0.85);
        const maxF = Math.max(maxFIn, maxFOut);
        if (maxF <= filletBasePx * 1.1) continue;
        const nearPts = [], radLim = maxF + 3.0 * effPPM, cornerSpan = (sNext.iB - sPrev.iA + N) % N;
        for (let k = 0; k <= cornerSpan; k++) {
          const idx = (sPrev.iA + k) % N;
          if (!Uok[idx]) continue;
          const px = U[idx][0], py = U[idx][1];
          if (Math.hypot(px - vA[0], py - vA[1]) <= radLim) {
            const dLine = Math.min(distPtSeg(px, py, vPrev[0], vPrev[1], vA[0], vA[1]), distPtSeg(px, py, vA[0], vA[1], vB[0], vB[1])) / effPPM;
            nearPts.push([px, py, 1.0 + 25.0 * dLine * dLine]);
          }
        }
        if (nearPts.length < 4) continue;
        let bestFIn = filletBasePx, bestFOut = filletBasePx, bestWC = wC, bestCost = 1e18;
        const stepsF = 28, wList = [wC, Math.max(0.32, wC * 0.72), Math.max(0.26, wC * 0.52)];
        for (let si = 0; si <= stepsF; si++) {
          const f = filletBasePx + (maxF - filletBasePx) * (si / stepsF);
          const f1 = Math.min(f, maxFIn), f2 = Math.min(f, maxFOut);
          const pIn = [vA[0] + u1x * f1, vA[1] + u1y * f1], pOut = [vA[0] + u2x * f2, vA[1] + u2y * f2];
          const tryW = f > 4.0 * effPPM ? wList : [wC];
          for (const wtC of tryW) {
            const poly = [vPrev, pIn];
            for (let k = 1; k <= 9; k++) poly.push(evalArcPt(pIn, vA, pOut, wtC, k / 10));
            poly.push(pOut, vB);
            let err = 0, wSum = 0;
            for (const [px, py, wt] of nearPts) {
              let md = 1e9;
              for (let pi = 0; pi < poly.length - 1; pi++) {
                const dd = distPtSeg(px, py, poly[pi][0], poly[pi][1], poly[pi + 1][0], poly[pi + 1][1]);
                if (dd < md) md = dd;
              }
              err += wt * md * md; wSum += wt;
            }
            const cost = err / Math.max(1e-6, wSum) + (f / effPPM) * 0.002;
            if (cost < bestCost) { bestCost = cost; bestFIn = f1; bestFOut = f2; bestWC = wtC; }
          }
        }
        cornerFIn[cIdx] = bestFIn; cornerFOut[cIdx] = bestFOut; cornerWeights[cIdx] = bestWC;
      }
      const fInArr = new Float32Array(M), fOutArr = new Float32Array(M);
      for (let cIdx = 0; cIdx < M; cIdx++) {
        const vA = verts[cIdx], vB = verts[(cIdx + 1) % M];
        const dOut = Math.hypot(vB[0] - vA[0], vB[1] - vA[1]) || 1;
        let fA = cornerFOut[cIdx], fB = cornerFIn[(cIdx + 1) % M];
        if (fA + fB > dOut * 0.96) { const sc = (dOut * 0.96) / (fA + fB); fA *= sc; fB *= sc; }
        fOutArr[cIdx] = fA; fInArr[(cIdx + 1) % M] = fB;
      }
      for (let cIdx = 0; cIdx < M; cIdx++) {
        const sPrev = segs[(cIdx - 1 + M) % M], sNext = segs[cIdx];
        if (!sPrev.isLine || !sNext.isLine) continue;
        const fIn = fInArr[cIdx], fOut = fOutArr[cIdx];
        if (Math.max(fIn, fOut) <= 3.5 * effPPM) continue;
        const vA = verts[cIdx], vPrev = verts[(cIdx - 1 + M) % M], vB = verts[(cIdx + 1) % M];
        const dIn = Math.hypot(vA[0] - vPrev[0], vA[1] - vPrev[1]) || 1;
        const dOut = Math.hypot(vB[0] - vA[0], vB[1] - vA[1]) || 1;
        const pIn = [vA[0] - (vA[0] - vPrev[0]) * fIn / dIn, vA[1] - (vA[1] - vPrev[1]) * fIn / dIn];
        const pOut = [vA[0] + (vB[0] - vA[0]) * fOut / dOut, vA[1] + (vB[1] - vA[1]) * fOut / dOut];
        const zoneR = Math.max(fIn, fOut) * 1.05, zPts = [], zSpan = (sNext.iB - sPrev.iA + N) % N;
        for (let k = 0; k <= zSpan; k++) {
          const idx = (sPrev.iA + k) % N;
          if (!Uok[idx]) continue;
          const px = U[idx][0], py = U[idx][1];
          if (Math.hypot(px - vA[0], py - vA[1]) <= zoneR) {
            const dLine = Math.min(distPtSeg(px, py, vPrev[0], vPrev[1], vA[0], vA[1]), distPtSeg(px, py, vA[0], vA[1], vB[0], vB[1])) / effPPM;
            zPts.push([px, py, 1.0 + 25.0 * dLine * dLine]);
          }
        }
        if (zPts.length < 3) continue;
        const wMax = cornerWeights[cIdx];
        const bDirX = -((vPrev[0] - vA[0]) / dIn + (vB[0] - vA[0]) / dOut);
        const bDirY = -((vPrev[1] - vA[1]) / dIn + (vB[1] - vA[1]) / dOut);
        const bLen = Math.hypot(bDirX, bDirY) || 1, bx = bDirX / bLen, by = bDirY / bLen;
        let maxCleanProj = -1e18;
        for (const [px, py] of zPts) { const pr = px * bx + py * by; if (pr > maxCleanProj) maxCleanProj = pr; }
        let occInCorner = 0, totInCorner = 0;
        for (let k = 0; k <= zSpan; k++) {
          const idx = (sPrev.iA + k) % N;
          if (Math.hypot(U[idx][0] - vA[0], U[idx][1] - vA[1]) <= zoneR) { totInCorner++; if (!Uok[idx]) occInCorner++; }
        }
        const isOccludedCorner = totInCorner > 0 && (occInCorner / totInCorner) > 0.20;
        const wMin = isOccludedCorner ? 0.10 : Math.min(wMax, 0.38);
        let bestW = wMax, bestE = 1e18;
        for (let wi = 0; wi <= 24; wi++) {
          const wtC = wMin + (wMax - wMin) * (wi / 24);
          const poly = [pIn];
          for (let k = 1; k <= 10; k++) poly.push(evalArcPt(pIn, vA, pOut, wtC, k / 10));
          let e = 0;
          for (const [px, py, wt] of zPts) {
            let md = 1e9;
            for (let pi = 0; pi < poly.length - 1; pi++) {
              const dd = distPtSeg(px, py, poly[pi][0], poly[pi][1], poly[pi + 1][0], poly[pi + 1][1]);
              if (dd < md) md = dd;
            }
            e += wt * md * md;
          }
          if (isOccludedCorner) {
            const apex = evalArcPt(pIn, vA, pOut, wtC, 0.5);
            const over = (apex[0] * bx + apex[1] * by) - (maxCleanProj + 0.25 * effPPM);
            if (over > 0) e += 120.0 * over * over * zPts.length;
          }
          if (e < bestE) { bestE = e; bestW = wtC; }
        }
        cornerWeights[cIdx] = bestW;
      }
      cornerCoords = [];
      for (let cIdx = 0; cIdx < M; cIdx++) {
        const sPrev = segs[(cIdx - 1 + M) % M], s = segs[cIdx];
        const vA = verts[cIdx], vB = verts[(cIdx + 1) % M], vPrev = verts[(cIdx - 1 + M) % M];
        const dIn = Math.hypot(vA[0] - vPrev[0], vA[1] - vPrev[1]) || 1;
        const dOut = Math.hypot(vB[0] - vA[0], vB[1] - vA[1]) || 1;
        const bothLine = sPrev.isLine && s.isLine;
        const fIn = bothLine ? fInArr[cIdx] : 0;
        const fOut = bothLine ? fOutArr[cIdx] : 0;
        const wC = cornerWeights[cIdx];
        const pIn = [vA[0] - (vA[0] - vPrev[0]) * fIn / dIn, vA[1] - (vA[1] - vPrev[1]) * fIn / dIn];
        const pOut = [vA[0] + (vB[0] - vA[0]) * fOut / dOut, vA[1] + (vB[1] - vA[1]) * fOut / dOut];
        if (bothLine) {
          cornerCoords.push(evalArcPt(pIn, vA, pOut, wC, 0.5));
          const arcSteps = Math.max(6, Math.round(Math.max(fIn, fOut) / 3));
          for (let k = 0; k <= arcSteps; k++) finalPts.push(evalArcPt(pIn, vA, pOut, wC, k / arcSteps));
        } else {
          cornerCoords.push(vA);
          finalPts.push(vA);
        }
        if (s.isLine) {
          const nextBoth = s.isLine && segs[(cIdx + 1) % M].isLine;
          const fEnd = nextBoth ? fInArr[(cIdx + 1) % M] : 0;
          const pEnd = [vB[0] - (vB[0] - vA[0]) * fEnd / dOut, vB[1] - (vB[1] - vA[1]) * fEnd / dOut];
          const steps = Math.max(4, Math.round(dOut / 8));
          for (let k = 1; k < steps; k++) {
            const t = k / steps;
            finalPts.push([pOut[0] + (pEnd[0] - pOut[0]) * t, pOut[1] + (pEnd[1] - pOut[1]) * t]);
          }
        } else {
          let Q = s.allSegPts.map(p => [p[0], p[1]]);
          Q[0] = vA; Q[Q.length - 1] = vB;
          for (let it = 0; it < 6; it++) {
            const R2 = Q.map(p => [p[0], p[1]]);
            for (let k = 1; k < Q.length - 1; k++) R2[k] = [(Q[k - 1][0] + 2 * Q[k][0] + Q[k + 1][0]) / 4, (Q[k - 1][1] + 2 * Q[k][1] + Q[k + 1][1]) / 4];
            Q = R2;
          }
          for (let k = 1; k < Q.length - 1; k++) finalPts.push(Q[k]);
        }
      }
    } else {
      let Q = U.map(p => [p[0], p[1]]);
      for (let it = 0; it < 4; it++) Q = Q.map((_, i) => [(Q[(i - 1 + N) % N][0] + 2 * Q[i][0] + Q[(i + 1) % N][0]) / 4, (Q[(i - 1 + N) % N][1] + 2 * Q[i][1] + Q[(i + 1) % N][1]) / 4]);
      finalPts = Q;
    }
    return { finalPts, cornerCoords, nCorners: cornerCoords.length, nStraight, nCurved };
  };

  // 10) Polar DP on each lens + Mirror Symmetry Fusion
  const rawTraced = chosen.map(traceRawDP);
  prog('✨ ببني الشكل النهائي بدقة الزوايا…');
  await yieldUI();

  let rotRad = 0, rotDeg = 0, symStats = null;
  let masterFit = null, traced = [];
  if (rawTraced.length === 2) {
    const [L, Rr] = rawTraced;
    const topYOf = tr => {
      const ys = [];
      for (let a = 65; a <= 115; a++) if (tr.valid[a]) ys.push(tr.rawPts[a][1]);
      ys.sort((u, v) => u - v);
      return ys.length ? ys[ys.length >> 1] : tr.cy;
    };
    const rotInit = Math.atan2(topYOf(Rr) - topYOf(L), Rr.cx - L.cx);
    const buildCanonForRot = (rAng) => {
      const csR = Math.cos(-rAng), snR = Math.sin(-rAng);
      const reSample = (tr, mirrorX) => {
        const locPts = tr.rawPts.map(([x, y]) => {
          const dx = x - tr.cx, dy = y - tr.cy;
          const rx = dx * csR - dy * snR, ry = dx * snR + dy * csR;
          return [mirrorX ? -rx : rx, ry];
        });
        const vxs = [], vys = [];
        for (let i = 0; i < 360; i++) if (tr.valid[i]) { vxs.push(locPts[i][0]); vys.push(locPts[i][1]); }
        vxs.sort((a, b) => a - b); vys.sort((a, b) => a - b);
        const q0 = Math.floor(vxs.length * 0.01), q1 = Math.max(0, Math.floor(vxs.length * 0.99));
        const ox = vxs.length ? (vxs[q0] + vxs[q1]) / 2 : 0;
        const oy = vys.length ? (vys[q0] + vys[q1]) / 2 : 0;
        const centered = locPts.map(([x, y]) => [x - ox, y - oy]);
        const rad = sampleRadial(centered);
        const cf = new Float32Array(360), vl = new Uint8Array(360);
        for (let i = 0; i < 360; i++) {
          const [x, y] = centered[i];
          const ang = (Math.round(Math.atan2(-y, x) * 180 / Math.PI) % 360 + 360) % 360;
          if (tr.conf[i] > cf[ang]) { cf[ang] = tr.conf[i]; vl[ang] = tr.valid[i]; }
        }
        return { ox, oy, centered, rad, conf: cf, valid: vl };
      };
      return [reSample(L, true), reSample(Rr, false)];
    };
    let bestRot = rotInit, bestRotScore = 1e18;
    const scoreRot = (rAng) => {
      const [cL1, cR1] = buildCanonForRot(rAng);
      let s = 0, w = 0;
      for (let a = 0; a < 360; a += 3) {
        if (cL1.valid[a] && cR1.valid[a] && cL1.conf[a] > 10 && cR1.conf[a] > 10) {
          s += Math.min(12, Math.abs(cL1.rad[a] - cR1.rad[a])); w++;
        }
      }
      return w > 30 ? s / w : 1e18;
    };
    for (let dDeg = -2.0; dDeg <= 2.0; dDeg += 0.5) {
      const rA = rotInit + dDeg * Math.PI / 180;
      const sc = scoreRot(rA);
      if (sc < bestRotScore) { bestRotScore = sc; bestRot = rA; }
    }
    for (let dDeg = -0.5; dDeg <= 0.5; dDeg += 0.15) {
      const rA = bestRot + dDeg * Math.PI / 180;
      const sc = scoreRot(rA);
      if (sc < bestRotScore) { bestRotScore = sc; bestRot = rA; }
    }
    rotRad = bestRot;
    rotDeg = +(rotRad * 180 / Math.PI).toFixed(2);
    const [cL0, cR0] = buildCanonForRot(rotRad);

    let bestDx = 0, bestDy = 0, bestErr = 1e18;
    const evalShift = (sdx, sdy) => {
      const shifted = cL0.centered.map(([x, y]) => [x + sdx, y + sdy]);
      const rLs = sampleRadial(shifted);
      let s = 0, w = 0;
      for (let a = 0; a < 360; a += 2) {
        if (cL0.valid[a] && cR0.valid[a] && cL0.conf[a] > 10 && cR0.conf[a] > 10) {
          s += Math.min(Math.abs(rLs[a] - cR0.rad[a]), 8); w++;
        }
      }
      return w > 40 ? s / w : 1e18;
    };
    for (let dy = -36; dy <= 36; dy += 3) for (let dx = -36; dx <= 36; dx += 3) {
      const e = evalShift(dx, dy); if (e < bestErr) { bestErr = e; bestDx = dx; bestDy = dy; }
    }
    for (let dy = bestDy - 3; dy <= bestDy + 3; dy += 0.5) for (let dx = bestDx - 3; dx <= bestDx + 3; dx += 0.5) {
      const e = evalShift(dx, dy); if (e < bestErr) { bestErr = e; bestDx = dx; bestDy = dy; }
    }
    const cLAligned = cL0.centered.map(([x, y]) => [x + bestDx, y + bestDy]);
    const rL = sampleRadial(cLAligned), rR = cR0.rad;
    const cfL = new Float32Array(360), vlL = new Uint8Array(360);
    for (let i = 0; i < 360; i++) {
      const [x, y] = cLAligned[i];
      const ang = (Math.round(Math.atan2(-y, x) * 180 / Math.PI) % 360 + 360) % 360;
      if (L.conf[i] > cfL[ang]) { cfL[ang] = L.conf[i]; vlL[ang] = L.valid[i]; }
    }
    const cfR = cR0.conf, vlR = cR0.valid;
    const effPPM = ((L.w + Rr.w) / 2) / A_REF;

    const diffsClean = [];
    let interA = 0, unionA = 0;
    for (let a = 0; a < 360; a++) {
      const mn = Math.min(rL[a], rR[a]), mx = Math.max(rL[a], rR[a]);
      interA += mn * mn; unionA += mx * mx;
      if (vlL[a] && vlR[a]) diffsClean.push(Math.abs(rL[a] - rR[a]) / effPPM);
    }
    diffsClean.sort((u, v) => u - v);
    symStats = {
      medMM: diffsClean.length ? +(diffsClean[diffsClean.length >> 1]).toFixed(2) : 0,
      meanMM: diffsClean.length ? +(diffsClean.reduce((s, v) => s + v, 0) / diffsClean.length).toFixed(2) : 0,
      iouLR: +(interA / Math.max(1, unionA)).toFixed(4)
    };

    const sumConfL = cfL.reduce((s, v) => s + v, 0), sumConfR = cfR.reduce((s, v) => s + v, 0);
    const singleFallback = symStats.iouLR < 0.80 ? (sumConfL >= sumConfR ? 'L' : 'R') : null;
    const rFused = new Float32Array(360), vFused = new Uint8Array(360), cFused = new Float32Array(360);
    for (let a = 0; a < 360; a++) {
      if (singleFallback === 'L') { rFused[a] = rL[a]; vFused[a] = vlL[a]; cFused[a] = cfL[a]; continue; }
      if (singleFallback === 'R') { rFused[a] = rR[a]; vFused[a] = vlR[a]; cFused[a] = cfR[a]; continue; }
      const wL = cfL[a], wR = cfR[a], okL = vlL[a], okR = vlR[a];
      if (okL && !okR) { rFused[a] = rL[a]; cFused[a] = wL; vFused[a] = wL >= 10 ? 1 : 0; }
      else if (okR && !okL) { rFused[a] = rR[a]; cFused[a] = wR; vFused[a] = wR >= 10 ? 1 : 0; }
      else if (okL && okR) {
        const diffPx = Math.abs(rL[a] - rR[a]);
        if (diffPx <= 3.5) {
          const wS = wL + wR || 1;
          rFused[a] = (rL[a] * wL + rR[a] * wR) / wS;
          cFused[a] = Math.max(wL, wR);
          vFused[a] = cFused[a] >= 10 ? 1 : 0;
        } else {
          if (diffPx > 24.0) {
            if (rL[a] <= rR[a]) { rFused[a] = rL[a]; cFused[a] = wL; } else { rFused[a] = rR[a]; cFused[a] = wR; }
          } else if (diffPx > 6.0 && rL[a] > rR[a] && wL >= 16) { rFused[a] = rL[a]; cFused[a] = wL; }
          else if (diffPx > 6.0 && rR[a] > rL[a] && wR >= 16) { rFused[a] = rR[a]; cFused[a] = wR; }
          else if (wL > wR * 1.15) { rFused[a] = rL[a]; cFused[a] = wL; }
          else if (wR > wL * 1.15) { rFused[a] = rR[a]; cFused[a] = wR; }
          else if (rL[a] >= rR[a]) { rFused[a] = rL[a]; cFused[a] = wL; }
          else { rFused[a] = rR[a]; cFused[a] = wR; }
          vFused[a] = cFused[a] >= 10 ? 1 : 0;
        }
      } else {
        rFused[a] = (rL[a] + rR[a]) * 0.5; cFused[a] = 0; vFused[a] = 0;
      }
    }
    const rFusedS = new Float32Array(360);
    for (let a = 0; a < 360; a++) {
      const arr = [rFused[(a - 1 + 360) % 360], rFused[a], rFused[(a + 1) % 360]].sort((u, v) => u - v);
      rFusedS[a] = arr[1];
    }
    for (let a = 0; a < 360; a++) {
      const sy = Math.abs(Math.sin(a * Math.PI / 180));
      const hw = sy < 0.45 ? 18 : 8;
      const win = [];
      for (let d = -hw; d <= hw; d++) win.push(rFusedS[(a + d + 360) % 360]);
      win.sort((u, v) => u - v);
      const med = win[hw];
      const thrSp = sy < 0.45 ? 1.2 * effPPM : 2.0 * effPPM;
      if (rFusedS[a] - med > thrSp) { rFusedS[a] = med; vFused[a] = 0; }
    }
    // Convex-hull dent repair (top/bottom dimples + demo prints + nasal bridge-screw dents)
    const hullPts = [];
    for (let a = 0; a < 360; a++) { const t = a * Math.PI / 180; hullPts.push([Math.cos(t) * rFusedS[a], -Math.sin(t) * rFusedS[a]]); }
    const sortedH = hullPts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const loH = [], hiH = [];
    for (const p of sortedH) { while (loH.length >= 2 && cross2(loH[loH.length - 2], loH[loH.length - 1], p) <= 0) loH.pop(); loH.push(p); }
    for (let i = sortedH.length - 1; i >= 0; i--) { const p = sortedH[i]; while (hiH.length >= 2 && cross2(hiH[hiH.length - 2], hiH[hiH.length - 1], p) <= 0) hiH.pop(); hiH.push(p); }
    loH.pop(); hiH.pop();
    const rHull = sampleRadial(loH.concat(hiH));
    for (let a = 0; a < 360; a++) {
      const tA = a * Math.PI / 180, sy = Math.abs(Math.sin(tA)), cxA = Math.cos(tA);
      const dH = rHull[a] - rFusedS[a];
      if (sy > 0.45 && dH > 0.65 * effPPM) {
        rFusedS[a] = rHull[a]; vFused[a] = 0;
      } else if (sy <= 0.62 && cxA < -0.5 && dH > (!vFused[a] ? 0.25 : 0.45) * effPPM && dH <= 2.6 * effPPM) {
        rFusedS[a] = rHull[a]; vFused[a] = 0;
      } else if (sy <= 0.45 && cxA > 0.5 && dH > 0.65 * effPPM && dH <= 4.8 * effPPM) {
        rFusedS[a] = rHull[a]; vFused[a] = 0;
      }
    }
    const canonFused = Array.from({ length: 360 }, (_, a) => { const t = a * Math.PI / 180; return [Math.cos(t) * rFusedS[a], -Math.sin(t) * rFusedS[a]]; });
    masterFit = fitCornerPreserving(canonFused, vFused, effPPM, cFused);

    const csP = Math.cos(rotRad), snP = Math.sin(rotRad);
    const fromCanon = (pts, tr, ox, oy, mirrorX) => pts.map(([x, y]) => {
      const lx = x + ox, ly = y + oy;
      const rx = mirrorX ? -lx : lx, ry = ly;
      return [tr.cx + rx * csP - ry * snP, tr.cy + rx * snP + ry * csP];
    });
    const fL = fromCanon(masterFit.finalPts, L, cL0.ox - bestDx, cL0.oy - bestDy, true);
    const fR = fromCanon(masterFit.finalPts, Rr, cR0.ox, cR0.oy, false);
    const mkTr = (tr, fPts) => {
      const xs = fPts.map(p => p[0]), ys = fPts.map(p => p[1]);
      return { cx: tr.cx, cy: tr.cy, finalPts: fPts, wPx: Math.max(...xs) - Math.min(...xs), hPx: Math.max(...ys) - Math.min(...ys),
        x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    traced = [mkTr(L, fL), mkTr(Rr, fR)];
  } else {
    const t0r = rawTraced[0];
    const loc = t0r.rawPts.map(([x, y]) => [x - t0r.cx, y - t0r.cy]);
    masterFit = fitCornerPreserving(loc, t0r.valid, t0r.effPPM, t0r.conf);
    const fPts = masterFit.finalPts.map(([x, y]) => [t0r.cx + x, t0r.cy + y]);
    const xs = fPts.map(p => p[0]), ys = fPts.map(p => p[1]);
    traced = [{ cx: t0r.cx, cy: t0r.cy, finalPts: fPts, wPx: Math.max(...xs) - Math.min(...xs), hPx: Math.max(...ys) - Math.min(...ys),
      x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }];
  }

  // 11) De-rotated pinhole perspective unprojection for accurate B/A & DBL/A
  let wPdfMM = 0, hPdfMM = 0, dblPdfMM = null, bOverA = 0, dblOverA = null;
  if (traced.length === 2) {
    const [L, Rr] = traced;
    const pivX = (L.cx + Rr.cx) / 2, pivY = (L.cy + Rr.cy) / 2, cs = Math.cos(-rotRad), sn = Math.sin(-rotRad);
    const fPx = fRatio * Math.max(W0, H0);
    const Dpx = fPx * (RW / Math.max(100, boxWpx0));
    const effPPM0 = ((L.wPx + Rr.wPx) / 2) / A_REF;
    const tanW = Math.tan(wrapDeg * Math.PI / 180);
    const baseR = baseRmm * effPPM0;
    const halfDblPx = Math.max(0, (Rr.x0 - L.x1) * 0.5);
    const unprojPts = (P, lObj) => P.map(([x, y]) => {
      const dxL = x - lObj.cx, dyL = y - lObj.cy;
      const zSag = baseR > 0 ? (dxL * dxL + dyL * dyL) / (2 * baseR) : 0;
      const xFromBridge = Math.max(0, Math.abs(x - pivX) - halfDblPx);
      const zTot = zSag + xFromBridge * tanW;
      const sc = Math.max(0.80, 1.0 - zTot / Dpx);
      return [camRectX + (x - camRectX) * sc, camRectY + (y - camRectY) * sc];
    });
    const rotPts = P => P.map(([x, y]) => { const dx = x - pivX, dy = y - pivY; return [pivX + dx * cs - dy * sn, pivY + dx * sn + dy * cs]; });
    const lR = rotPts(unprojPts(L.finalPts, L)), rR = rotPts(unprojPts(Rr.finalPts, Rr));
    const box = P => { const xs = P.map(p => p[0]), ys = P.map(p => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
    const bL = box(lR), bR = box(rR);
    wPdfMM = (((bL.x1 - bL.x0) + (bR.x1 - bR.x0)) / 2) / PPM;
    hPdfMM = (((bL.y1 - bL.y0) + (bR.y1 - bR.y0)) / 2) / PPM;
    dblPdfMM = (bR.x0 - bL.x1) / PPM;
    bOverA = hPdfMM / wPdfMM;
    dblOverA = dblPdfMM / wPdfMM;
  } else {
    wPdfMM = traced[0].wPx / PPM; hPdfMM = traced[0].hPx / PPM; bOverA = hPdfMM / wPdfMM;
  }

  // Sanity guard: reject impossible aspect ratios instead of showing a wrong result
  if (!(bOverA > 0.42 && bOverA < 1.25) || (dblOverA !== null && !(dblOverA > 0.16 && dblOverA < 0.60))) {
    return { ok: false, reason: 'المقاس طلع مش منطقي — اتأكد إن الـ pads مضمومة والنظارة في نص شاشة التابلت' };
  }

  // Canonical 180-point 3D contour (+x = temporal, +y = brow/up, centered at bbox center)
  const resampled = resampleClosed(masterFit.finalPts, 180);
  let mx0 = 1e9, mx1 = -1e9, my0 = 1e9, my1 = -1e9;
  for (const [x, y] of resampled) {
    if (x < mx0) mx0 = x; if (x > mx1) mx1 = x;
    if (y < my0) my0 = y; if (y > my1) my1 = y;
  }
  const mcx = (mx0 + mx1) / 2, mcy = (my0 + my1) / 2;
  const pts3D = resampled.map(([x, y]) => [x - mcx, -(y - mcy)]);

  // Preview image (green contour on both lenses in rectified tablet view)
  let gx0 = RW, gx1 = 0, gy0 = RH, gy1 = 0;
  for (const t of traced) { gx0 = Math.min(gx0, t.x0); gx1 = Math.max(gx1, t.x1); gy0 = Math.min(gy0, t.y0); gy1 = Math.max(gy1, t.y1); }
  const padX = Math.max(40, (gx1 - gx0) * 0.08), padY = Math.max(36, (gy1 - gy0) * 0.18);
  const cx0 = Math.max(0, gx0 - padX), cy0 = Math.max(0, gy0 - padY);
  const cw = Math.min(RW - cx0, gx1 - gx0 + padX * 2), ch = Math.min(RH - cy0, gy1 - gy0 + padY * 2);
  const pv = document.createElement('canvas');
  const pvW = opts.makeDebugOverlay ? 1100 : 420;
  const sc = pvW / Math.max(1, cw);
  pv.width = pvW; pv.height = Math.round(ch * sc);
  const pg = pv.getContext('2d');
  pg.drawImage(rectCv, cx0, cy0, cw, ch, 0, 0, pv.width, pv.height);
  pg.strokeStyle = '#a3e635'; pg.lineWidth = opts.makeDebugOverlay ? 3.0 : 2.5; pg.lineJoin = 'round';
  for (const t of traced) {
    pg.beginPath();
    t.finalPts.forEach(([x, y], i) => {
      const px = (x - cx0) * sc, py = (y - cy0) * sc;
      i ? pg.lineTo(px, py) : pg.moveTo(px, py);
    });
    pg.closePath(); pg.stroke();
  }
  pg.fillStyle = 'rgba(5,15,8,.78)'; pg.fillRect(0, 0, 118, 22);
  pg.fillStyle = '#d9f99d'; pg.font = 'bold 12px sans-serif'; pg.fillText('📱 Tablet ✓', 8, 15);

  const ms = Math.round(performance.now() - t0);
  const rightLens = traced[traced.length - 1];
  return {
    ok: true,
    pts: pts3D,
    bOverA,
    dblOverA,
    wPdfMM,
    hPdfMM,
    dblPdfMM,
    rot: rotRad,
    rotDeg,
    lAspect,
    stripePeriod,
    corners: [masterFit.nCorners, masterFit.nStraight, masterFit.nCurved],
    symStats,
    nLenses: traced.length,
    preview: pv.toDataURL('image/jpeg', 0.88),
    rectCv,
    rightLens,
    ms
  };
}
