/* Frame colours: the big material library, reading the colour from the photo, and the tap eyedropper.
   finish: g glossy, m matte, b brushed metal, c clear, f frosted clear. pat: 1 tortoise, 2 marble, 3 gradient, 4 two-tone, 5 wood / horn */
const list = s => s.trim().split(/\s*\|\s*/).map(x => x.split(':'));
const slug = h => h.replace(/[#,]/g, '');
const make = (fam, fin, pat, tag, s) => list(s).map(([n, cols]) => {
  const [hex, c2, c3] = cols.split(',');
  return { id:`${fam}x_${pat || 0}${fin}_${slug(cols)}`, name:`${n}${tag ? ' ' + tag : ''}`, hex, c2, c3, finish:fin, pat };
});

const SOLID = {
  'أسود ورمادي':'أسود فحمي:#0b0b0c|أسود:#17171a|أسود بني:#1f1a18|أنثراسيت:#2b2e33|رصاصي غامق:#3d4147|رمادي:#62666d|رمادي دافي:#6f6862|رمادي فاتح:#9a9ea5|لؤلؤي:#c9c7c2|أبيض عاجي:#ece6d8|أبيض:#f4f4f2',
  'بني وبيج':'بني محروق:#2a1a12|بني شوكولاتة:#43291b|بني:#5a3822|بني محمر:#6e3326|كراميل:#9a5d2c|عسلي غامق:#a8701f|جملي:#b58a5a|موكا:#7a5c4a|تاوبي:#8a7a6c|بيج:#cbb393|رملي:#d8c7a6|نود:#d9b29c',
  'أزرق':'كحلي غامق:#121a33|كحلي:#1f2b4a|كحلي فاتح:#2e4272|أزرق ملكي:#1d46a8|أزرق:#2f6fc4|أزرق دنيم:#47658a|أزرق رمادي:#6a7f96|سماوي:#7fb2d9|بترولي:#14495a|تركواز:#1f8a8c|مينت:#9fd0c2',
  'أخضر':'أخضر غامق:#14301f|أخضر زيتي:#2f4a35|زيتوني:#5e6138|كاكي:#7c7650|أخضر زمردي:#0f6b4f|أخضر:#3d8b4a|فستقي:#a9bf6a|مريمي:#93a58c',
  'أحمر ووردي':'نبيتي غامق:#3f111b|نبيتي:#5a1f2a|عنابي:#7a1f35|أحمر غامق:#8e1c22|أحمر:#c1272d|طوبي:#a84a32|برتقالي:#d9692b|مرجاني:#e4715f|فوشيا:#b8307a|وردي:#e095a8|وردي بودرة:#e6bfc0',
  'موف وأصفر':'باذنجاني:#33173d|بنفسجي:#593a80|موف:#85649e|لافندر:#b6a2cf|أرجواني:#7c2a6b|أصفر:#e2bf2f|خردلي:#b8912a|ليموني:#d5d84a'
};
const CLEAR = 'كريستال:#eef2f5|شفاف مثلج:#dfe5e8|دخاني فاتح:#a9aeb3|دخاني:#6d7278|دخاني غامق:#45484d|شامبين:#e8d5b0|بيج:#d9bd9a|نود:#e0b7a0|عسلي:#c8892f|كهرماني:#b0661c|بني:#8a5a38|بني دخاني:#7b665a|وردي:#e8a7b5|روز:#d98c8f|خوخي:#eeb08f|أحمر:#c5444c|نبيتي:#8a3547|موف:#a58cc4|بنفسجي:#7d5fa8|لبني:#a9cdea|أزرق:#6f9ed4|كحلي:#3d568c|تركواز:#5fb7b5|مينت:#b4ded0|زيتي:#8b9460|أخضر:#5f9e6a|أصفر:#e6d27a|برتقالي:#e59a55';
const TORTOISE = 'هافانا كلاسيك:#7a451c,#1c0f08|هافانا غامق:#4a2a14,#0f0906|هافانا فاتح:#b87a34,#3a1f0e|هافانا عسلي:#d39a45,#5a3412|هافانا أحمر:#8a3320,#1e0a07|هافانا أزرق:#2f5684,#0d1524|هافانا أخضر:#5a6b34,#141a0c|هافانا رمادي:#8b8b88,#26262a|هافانا وردي:#d99a9c,#6a3038|هافانا موف:#80589a,#231430|هافانا أبيض وأسود:#e6e0d2,#1a1a1c|هافانا شفاف:#d8b684,#6a4020';
const MARBLE = 'رخامي أسود:#1b1b1e,#8d8f96|رخامي أبيض:#ecebe6,#8a8a90|رخامي كحلي:#1a2748,#7f9ac6|رخامي أحمر:#6d1820,#d98a80|رخامي أخضر:#173d2c,#8fbc9a|رخامي بني:#4a2c1a,#cfa77a|رخامي وردي:#e3a9b2,#fbeae8|رخامي أزرق:#2a6098,#cfe3f2|رخامي موف:#553372,#c9b0dd';
const GRADIENT = 'متدرج أسود لشفاف:#121214,#d9dee2|متدرج بني لشفاف:#4a2c18,#ecdcc4|متدرج كحلي لشفاف:#17244a,#cfdcef|متدرج نبيتي لوردي:#5a1828,#eab9bd|متدرج موف لوردي:#4c2a66,#efc4d6|متدرج أخضر لعسلي:#1f4430,#d8b268|متدرج رمادي لشفاف:#4a4d55,#e4e7ea|متدرج هافانا لعسلي:#3a1d0c,#d89c48|متدرج أزرق لتركواز:#1c3e86,#6fd0c8';
const TWOTONE = 'أسود فوق وشفاف تحت:#111113,#e6eaee|أسود فوق وخشبي تحت:#131315,#8a5a32|أسود وأحمر:#141416,#b3222a|أسود وأزرق:#141416,#2867c4|كحلي وشفاف:#1a2749,#dfe6ee|بني وبيج:#3e2416,#d9bd94|هافانا وشفاف:#5a3216,#eadfcb|نبيتي وبيج:#561b28,#dcc3a4|رمادي وأخضر:#45484f,#9fc25a';
const WOOD = 'خشب جوز:#5a371f,#2a170c|خشب زان:#b07c48,#704520|خشب أبنوس:#2a1c16,#0c0806|خشب زيتون:#a8884e,#4e381c|قرن طبيعي:#c9a877,#5f4326|قرن غامق:#4c3524,#150e09|خشب رمادي:#8f857a,#4a433c';

const METAL = {
  'فضي ورمادي':'فضي لامع:#d6d9de|فضي:#c3c7cd|بلاديوم:#b4b2ad|تيتانيوم:#9a9c9f|ستانلس:#a9aeb5|رمادي معدني:#787d85|جن ميتال:#4d525a|جن ميتال غامق:#33373e|روثينيوم:#5b5a5e|أسود معدني:#17171a',
  'ذهبي ونحاسي':'ذهبي فاتح:#e8cf8e|ذهبي:#d4a94a|ذهبي عتيق:#a8884a|ذهبي أصفر:#e6b93d|شامبين:#e0cda4|روز جولد:#d8a08c|روز غامق:#b8766a|نحاسي:#b06a45|برونز:#8c6239|برونز عتيق:#6b5233|بني معدني:#5c3d2b',
  'ملون':'كحلي معدني:#233459|أزرق معدني:#2c5fae|سماوي معدني:#79a9d1|تركواز معدني:#1f8489|أخضر معدني:#2d5c42|زيتي معدني:#636a45|أحمر معدني:#9c2630|نبيتي معدني:#652431|بنفسجي معدني:#5b3c80|وردي معدني:#d58fa0|أبيض معدني:#eceef0'
};
const METAL_TWO = 'أسود وذهبي:#17171a,#d4a94a|أسود وفضي:#17171a,#c9ccd1|كحلي وفضي:#223257,#c9ccd1|بني وذهبي:#4c2f1f,#d4a94a|جن ميتال وأزرق:#454a53,#2c6ac0|فضي وذهبي:#c9ccd1,#d4a94a|أسود وأحمر:#17171a,#a8242c|أسود وروز:#1b1b1d,#d8a08c';
const METAL_TORT = 'معدن بأذرع هافانا:#b9893f,#3a220f|معدن هافانا غامق:#5a3a1e,#130c07';

const tabs = (fam, groups, fin, tag) => Object.entries(groups).map(([g, s]) => ({ label:`${g}${tag ? ' ' + tag : ''}`, items:make(fam, fin, 0, tag, s) }));
export const EXTRA = {
  plastic:[
    ...tabs('pl', SOLID, 'g', ''), ...tabs('pl', SOLID, 'm', 'مطفي'),
    { label:'شفاف', items:make('pl', 'c', 0, 'شفاف', CLEAR) }, { label:'شفاف مطفي', items:make('pl', 'f', 0, 'مثلج', CLEAR) },
    { label:'هافانا', items:make('pl', 'g', 1, '', TORTOISE) }, { label:'هافانا مطفي', items:make('pl', 'm', 1, 'مطفي', TORTOISE) },
    { label:'رخامي', items:make('pl', 'g', 2, '', MARBLE) }, { label:'متدرج', items:make('pl', 'g', 3, '', GRADIENT) },
    { label:'لونين', items:make('pl', 'g', 4, '', TWOTONE) }, { label:'خشب وقرن', items:make('pl', 'm', 5, '', WOOD) }
  ],
  metal:[
    ...tabs('mt', METAL, 'g', ''), ...tabs('mt', METAL, 'm', 'مطفي'), ...tabs('mt', METAL, 'b', 'مبرد'),
    { label:'لونين', items:make('mt', 'g', 4, '', METAL_TWO) }, { label:'متدرج', items:make('mt', 'g', 3, '', METAL_TWO) },
    { label:'هافانا', items:make('mt', 'g', 1, '', METAL_TORT) }
  ]
};

/* ---- patterns drawn in the material itself (no textures, works on every frame shape); units are mm ---- */
export const uniforms = { uPat:{ value:0 }, uC2:{ value:null }, uH:{ value:40 }, uClear:{ value:0 }, uDens:{ value:1 }, uFrost:{ value:0 }, uBg:{ value:0.76 }, uFill:{ value:0.42 }, uSolid:{ value:0 }, uShade:{ value:0 }, uGlass:{ value:0 }, uGain:{ value:1 } };
export function patchMaterial(mat, THREE){
  uniforms.uC2.value = new THREE.Color();
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vObj; uniform int uPat; uniform vec3 uC2; uniform float uH; uniform float uClear; uniform float uDens; uniform float uFrost; uniform float uBg; uniform float uFill; uniform float uSolid; uniform float uShade; uniform float uGlass; uniform float uGain;
float fcH(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fcN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fcH(i), fcH(i + vec3(1,0,0)), f.x), mix(fcH(i + vec3(0,1,0)), fcH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fcH(i + vec3(0,0,1)), fcH(i + vec3(1,0,1)), f.x), mix(fcH(i + vec3(0,1,1)), fcH(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
if (uPat > 0){
  float t = 0.0;
  if (uPat == 1) t = smoothstep(0.44, 0.62, fcN(vObj * 0.26) * 0.68 + fcN(vObj * 0.7) * 0.32);
  else if (uPat == 2) t = pow(abs(sin(vObj.x * 0.22 + vObj.y * 0.16 + fcN(vObj * 0.17) * 7.0)), 5.0);
  else if (uPat == 3) t = 1.0 - smoothstep(-uH * 0.3, uH * 0.3, vObj.y);
  else if (uPat == 4) t = 1.0 - smoothstep(-1.2, 1.2, vObj.y - uH * 0.12);
  else if (uPat == 5) t = smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(vObj.y * 2.1 + vObj.z * 1.3 + fcN(vObj * vec3(0.06, 0.4, 0.4)) * 7.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, uC2, t);
}`)
    // see-through acetate: what is behind is really seen through it, tinted by the depth the light crosses; edges look deeper, highlights stay sharp on top.
    // uBg = brightness of the page behind, so the tint multiplies it per channel (plain alpha can only grey it out)
    .replace('#include <opaque_fragment>', `vec3 fT = vec3(1.0), fLit = vec3(1.0), fFull = outgoingLight;   // fFull = the same frame as a solid one (uSolid blends towards it)
if (uClear > 0.5){
  vec3 fV = normalize(vViewPosition); float fNV = clamp(abs(dot(normal, fV)), 0.0, 1.0);
  float fPath = 0.5 * mix(0.88, 4.6 + 6.0 * uGlass, pow(1.0 - fNV, 2.6 - 0.9 * uGlass));   // each of the two walls takes half
  fT = pow(pow(max(diffuseColor.rgb, vec3(0.004)), vec3(0.4545)), vec3(uDens * fPath));
  #ifdef USE_ENVMAP
    vec3 fDir = inverseTransformDirection(refract(-fV, normal, 1.0 / 1.49), viewMatrix);
    vec3 fE = textureCubeUV(envMap, fDir, mix(0.15, 0.8, uFrost)).rgb; fLit = vec3(mix(1.0, clamp(0.72 + 0.4 * dot(fE, vec3(0.33)), 0.72, 1.25), 1.0 - uFrost * 0.7));
  #endif
  outgoingLight = max(outgoingLight - totalDiffuse, vec3(0.0));
  float fH = dot(outgoingLight, vec3(0.33)); outgoingLight *= mix(smoothstep(0.1 - 0.06 * uGlass, 0.55 - 0.25 * uGlass, fH) * (1.0 + 0.6 * uGlass), 0.5, max(uFrost, uFill * 0.9));   // matched to a Blender acetate render: crisp highlights, no grey veil
}
#include <opaque_fragment>`)
    .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
if (uClear > 0.5){
  vec3 fS = gl_FragColor.rgb; float fA = clamp(max(1.0 - min(fT.r, min(fT.g, fT.b)), 0.06 + uFrost * 0.45), 0.0, 1.0); fA = mix(fA, 1.0, uFill);   // dark stage: the body keeps some light of its own
  vec3 fC = max(uBg * fLit * (fT - (1.0 - fA)), vec3(0.0)); float fSm = max(fS.r, max(fS.g, fS.b));
  float fO = 1.0 - (1.0 - fA) * (1.0 - clamp(fSm, 0.0, 1.0)); vec3 fRgb = (fC + fS) / max(fO, 0.02);
  if (uSolid > 0.0){
    vec3 fP = uShade > 0.0 ? fFull * (1.0 - 0.75 * uShade) : mix(fFull, vec3(0.9), -0.35 * uShade); fP *= uGain;
    #ifdef TONE_MAPPING
      fP = toneMapping(fP);
    #endif
    float fO2 = mix(fO, 1.0, uSolid); fRgb = mix(fRgb * fO, linearToOutputTexel(vec4(fP, 1.0)).rgb, uSolid) / max(fO2, 0.02); fO = fO2;
  }
  gl_FragColor = vec4(fRgb, fO);
}`);
  };
  mat.needsUpdate = true;
}

/* ---- colour maths ---- */
const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export function lab([r, g, b]){
  const l = v => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }, R = l(r), G = l(g), B = l(b);
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
// hue counts more than lightness: a photo's exposure moves L a lot, a*/b* much less
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 0.7, (a[1] - b[1]) * 1.2, (a[2] - b[2]) * 1.2);
export function nearest(rows, rgb, clear, n = 8){
  const L = lab(rgb), seen = new Set(), all = [];
  for (const r of rows) for (const s of r.items){
    if (s.pat || (s.finish === 'c') !== clear || s.finish === 'm' || s.finish === 'b' || s.finish === 'f' || seen.has(s.hex)) continue;
    seen.add(s.hex); all.push([dist(L, lab(rgbOf(s.hex))), s]);
  }
  return all.sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
const median = px => [0, 1, 2].map(k => { const v = px.map(p => p[k]).sort((a, b) => a - b); return v[v.length >> 1]; });
const lum = p => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];
const noGlare = px => { const s = px.slice().sort((a, b) => lum(a) - lum(b)); return s.slice(0, Math.max(1, Math.round(s.length * 0.85))); };

/* Pure part (testable): ring = rim pixels, back = what is seen through the lenses (the page behind). */
export function classify(ring, back, metal){
  const r = classifyColor(ring, back, metal); if (!r?.clear) return r;
  // how glassy: the more of the page's light passes the rim, the closer to clear glass (0) — little light = almost solid (100)
  const T = lum(median(ring)) / Math.max(1, lum(median(back))), at = [[0.45, 62], [0.62, 42], [0.8, 38], [0.95, 15]];
  let k = 0; while (k < at.length - 2 && T > at[k + 1][0]) k++;
  const [a, b] = [at[k], at[k + 1]], t = Math.max(0, Math.min(1, (T - a[0]) / (b[0] - a[0])));
  r.see = Math.round((a[1] + (b[1] - a[1]) * t) / 5) * 5;
  return r;
}
function classifyColor(ring, back, metal){
  if (ring.length < 40 || back.length < 40) return null;
  const bg = median(back), bgL = lab(bg);
  let gain = [1, 1, 1];
  if (Math.hypot(bgL[1], bgL[2]) < 14){ const g = lum(bg); gain = bg.map(v => Math.max(0.82, Math.min(1.22, g / Math.max(1, v)))); }   // neutral page → white balance
  const wb = p => p.map((v, k) => Math.min(255, v * gain[k]));
  const R = ring.map(wb), B = lab(wb(bg));
  const apart = R.filter(p => { const q = lab(p); return Math.hypot((q[0] - B[0]) * 0.8, q[1] - B[1], q[2] - B[2]) > 14; });
  // a see-through rim looks like the page behind it; a thin metal wire is mostly page even when it is dark
  if (apart.length < R.length * (metal ? 0.08 : 0.35)){
    const m = median(R), w = wb(bg), tint = m.map((v, k) => 255 * Math.min(1, v / Math.max(40, w[k])) ** 2.2);
    return { clear:true, rgb:tint.map(Math.round), c2:null };
  }
  // see-through tinted acetate: light overall, yet uneven (the page shows through it in places)
  if (!metal){ const l = apart.map(lum).sort((a, b) => a - b), at = t => l[Math.floor((l.length - 1) * t)] / Math.max(1, lum(wb(bg)));
    if (at(0.5) > 0.42 && at(0.8) - at(0.2) > 0.22){ const s = apart.slice().sort((a, b) => lum(a) - lum(b)), c = median(s.slice(Math.floor(s.length * 0.3), Math.ceil(s.length * 0.95))), w = wb(bg);   // the body: no dark edges, no glare
      return { clear:true, rgb:c.map((v, k) => Math.round(Math.min(250, 245 * v / Math.max(60, w[k])))), c2:null }; } }   // how much of the page's light passes, so a dim photo does not darken the frame
  const px = noGlare(apart), P = px.map(lab);
  const sorted = P.map((p, i) => i).sort((a, b) => P[a][0] - P[b][0]);
  let C = [0.15, 0.5, 0.85].map(t => P[sorted[Math.floor(sorted.length * t)]]), G;
  for (let it = 0; it < 8; it++){
    G = C.map(() => []);
    P.forEach((p, i) => { let b = 0, bd = 1e9; C.forEach((c, j) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]); if (d < bd){ bd = d; b = j; } }); G[b].push(i); });
    C = C.map((c, j) => G[j].length ? [0, 1, 2].map(k => G[j].reduce((s, i) => s + P[i][k], 0) / G[j].length) : c);
  }
  const order = [0, 1, 2].filter(j => G[j].length).sort((a, b) => G[b].length - G[a].length);
  const col = j => median(G[j].map(i => px[i]));
  let main = order[0];
  // edge pixels mix with the page: of two big groups of the same hue, the one farther from the page is the true colour
  for (const j of order.slice(1)) if (G[j].length > G[main].length * 0.55 && Math.hypot(C[j][1] - C[main][1], C[j][2] - C[main][2]) < 9 && Math.abs(C[j][0] - B[0]) > Math.abs(C[main][0] - B[0])) main = j;
  // tortoise: two big warm groups, clearly different in lightness
  let c2 = null;
  const other = order.find(j => j !== order[0] && G[j].length > px.length * 0.28);
  if (!metal && other !== undefined){ const a = C[order[0]], b = C[other];
    if (Math.abs(a[0] - b[0]) > 22 && Math.max(a[2], b[2]) > 22 && Math.max(a[1], b[1]) > 8){ const [hi, lo] = a[0] > b[0] ? [order[0], other] : [other, order[0]]; main = hi; c2 = col(lo); } }
  return { clear:false, rgb:col(main), c2 };
}

/* swatch for the "from the photo" tab: exact colour first, then the closest library colours */
export function photoSwatch(res, metal, rows){
  const fam = metal ? 'mt' : 'pl', h = hex(res.rgb), near = nearest(rows, res.rgb, res.clear);
  const sw = { id:`${fam}_photo`, hex:h, finish:res.clear ? 'c' : 'g', pat:res.c2 ? 1 : 0, c2:res.c2 ? hex(res.c2) : undefined, see:res.see,
    name:`لون الفريم من الصورة${res.clear ? ' (شفاف)' : res.c2 ? ' (هافانا)' : ''}${near[0] ? ' — أقرب: ' + near[0].name.trim() : ''}` };
  sw.near = [sw, ...near];
  return sw;
}

/* rectCv = the straightened photo; outlines = lens openings; outer = outer rim edges (same pixel space) */
export function samplePhoto(cv, outlines, outer){
  if (!cv || !outlines?.length || !outer?.length) return null;
  const W = cv.width, H = cv.height, m = document.createElement('canvas'); m.width = W; m.height = H;
  const x = m.getContext('2d', { willReadFrequently:true });
  const fill = (polys, col) => { x.fillStyle = col; for (const P of polys){ x.beginPath(); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); } };
  fill(outer, '#f00'); x.globalCompositeOperation = 'source-over'; fill(outlines, '#0f0');
  x.strokeStyle = '#000'; x.lineWidth = 2; for (const P of outlines){ x.beginPath(); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.stroke(); }
  const M = x.getImageData(0, 0, W, H).data, D = cv.getContext('2d', { willReadFrequently:true }).getImageData(0, 0, W, H).data;
  const ring = [], back = [], step = Math.max(1, Math.round(Math.sqrt(W * H / 400000)));
  for (let y = 0; y < H; y += step) for (let i = 0; i < W; i += step){
    const k = (y * W + i) * 4, p = [D[k], D[k + 1], D[k + 2]];
    if (M[k] > 200 && M[k + 1] < 60) ring.push(p); else if (M[k + 1] > 200 && M[k] < 60) back.push(p);
  }
  return { ring, back };
}

export function sampleAround(cv, P){
  const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
  const grow = k => P.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  return samplePhoto(cv, [grow(1.02)], [grow(1.09)]);
}

/* Tap the frame in the photo: the colour under the finger (glare left out). Resolves {rgb, clear} or null. */
export function eyedropper(file){
  return new Promise(async resolve => {
    let bmp; try{ bmp = await createImageBitmap(file); }catch(e){ return resolve(null); }
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), src = document.createElement('canvas');
    src.width = Math.round(bmp.width * k); src.height = Math.round(bmp.height * k);
    const sx = src.getContext('2d', { willReadFrequently:true }); sx.drawImage(bmp, 0, 0, src.width, src.height);
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#020604;display:flex;flex-direction:column;align-items:center;direction:rtl';
    ov.innerHTML = `<div style="color:#a3e635;font-size:14px;padding:12px;text-align:center">المس لون الإطار نفسه (بعيد عن اللمعة) — وكبّر بالزراير</div>
      <div data-w style="flex:1;overflow:auto;width:100%;min-height:0"><canvas style="display:block;margin:auto"></canvas></div>
      <div style="display:flex;gap:8px;align-items:center;padding:10px;flex-wrap:wrap;justify-content:center">
        <span data-dot style="width:44px;height:44px;border-radius:50%;border:2px solid #fff6;background:#222"></span>
        <button data-z="1.6">➕</button><button data-z="0.625">➖</button>
        <button data-ok="0" disabled>✓ لون سادة</button><button data-ok="1" disabled>✓ لون شفاف</button><button data-x>✕ إلغاء</button></div>`;
    ov.querySelectorAll('button').forEach(b => b.style.cssText = 'padding:10px 14px;border-radius:9px;border:1px solid #a3e635;background:#0b1a0f;color:#ecfccb;font-size:14px;font-weight:700');
    document.body.appendChild(ov);
    const view = ov.querySelector('canvas'), wrap = ov.querySelector('[data-w]'), vx = view.getContext('2d'), dot = ov.querySelector('[data-dot]');
    let zoom = 1, picked = null, at = null;
    const draw = () => { const f = Math.min(wrap.clientWidth / src.width, wrap.clientHeight / src.height) * zoom;
      view.width = Math.round(src.width * f); view.height = Math.round(src.height * f); vx.drawImage(src, 0, 0, view.width, view.height);
      if (at){ vx.lineWidth = 2; vx.strokeStyle = '#a3e635'; vx.beginPath(); vx.arc(at[0] * view.width, at[1] * view.height, 12, 0, 7); vx.stroke(); } };
    draw();
    view.addEventListener('click', e => {
      const r = view.getBoundingClientRect(); at = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      const rad = Math.max(2, Math.round(3 * src.width / r.width)), x0 = Math.max(0, Math.round(at[0] * src.width) - rad), y0 = Math.max(0, Math.round(at[1] * src.height) - rad);
      const d = sx.getImageData(x0, y0, rad * 2 + 1, rad * 2 + 1).data, px = [];
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]) px.push([d[i], d[i + 1], d[i + 2]]);
      picked = median(noGlare(px)); dot.style.background = hex(picked);
      ov.querySelectorAll('[data-ok]').forEach(b => b.disabled = false); draw();
    });
    const done = v => { ov.remove(); resolve(v); };
    ov.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => { zoom = Math.max(1, Math.min(7, zoom * +b.dataset.z)); draw();
      if (at){ wrap.scrollLeft = at[0] * view.width - wrap.clientWidth / 2; wrap.scrollTop = at[1] * view.height - wrap.clientHeight / 2; } }));
    ov.querySelectorAll('[data-ok]').forEach(b => b.addEventListener('click', () => done({ rgb:picked, clear:b.dataset.ok === '1', c2:null })));
    ov.querySelector('[data-x]').addEventListener('click', () => done(null));
  });
}
