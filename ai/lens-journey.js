/* Lens journey: round blanks before the client's eyes (optical centre +, frame shape drawn on them) → edging to the frame shape → mounting, with the thickness falling live.
   The blank uses the SAME front/back surfaces as the mounted lens (eye.lab.rel), only carried out to the blank's edge,
   so every number shown is computed, never drawn by hand. One blank per eye, centred on the optical centre. */
const STOCK = [65, 70, 75, 80, 85];      // usual single-vision blank diameters (mm)
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const T = { face:1.5, grind:6.1, leave:7.0, frame:8.4, seat:9.6, end:11.4 };   // timeline marks (s)
const TURNS = 4;

/* Customer wording in both languages. The brand is named only when a lens type was picked in the Lens tab (state.tier). */
const B = x => `<bdi>${x}</bdi>`;
const TIER = { protect:['Digital Protect', 'الكورية', 'Korean'], premier:['Premier', 'اليابانية', 'Japanese'], elite:['Elite', 'اليابانية', 'Japanese'], prestige:['Prestige', 'الألمانية', 'German'], signature:['Signature', 'الألمانية', 'German'], excellence:['Excellence', 'الألمانية', 'German'] };
const TXT = {
  ar:{ c0:'الخامة المدوّرة', c1:'بعد القص', c2:'الظاهر ورا الفريم', c2b:'الحافة المكشوفة', mm:v => v + ' مم', front:'أمامي', side:'جانبي', top:'علوي', spin:'دوران', frame:'الفريم', ghost:'الخامة', go:'✂️ قص وركّب', again:'🔁 من الأول', exit:'خروج من رحلة العدسة',
    at:{ out:'برّه', up:'فوق', down:'تحت', in:'جوّه', mid:'النص' }, dia:'القطر', mid:'سُمك النص', edge:'سُمك الحافة', zero:['المقاس صفر أو قريب منه، فالسُمك واحد.', 'اكتب مقاس النظر', 'عشان الفرق يبان'], eye:'علامة + هي المركز البصري قدام بؤبؤ العين، والأخضر شكل فريمك على الخامة',
    in:'العدسة تدخل ماكينة القص', grind:'القص على شكل فريمك، والحافة السميكة تروح', out:'العدسة جاهزة على مقاس فريمك', come:'الآن تركيب العدسة في الفريم', seat:'تك! العدسة ركبت في الفريم',
    name:(d, i) => `عدستك ${TIER[d] ? B(TIER[d][0]) + ' ' + TIER[d][1] + ' ' : ''}${B(i)}`, iso:'3D', close:'قريب', angle:'الزاوية', before:'قبل', after:'بعد', std:'العدسة العادية', mine:(d, i) => TIER[d] ? B(TIER[d][0]) : `عدستك ${B(i)}`, gone:'البرتقالي: الجزء اللي نقص من العدسة العادية', stdMsg:t => `العدسة العادية بنفس مقاسك وفي نفس الفريم: سُمكها <b>${t}</b> مم`,
    saved:(n, p, a, b, plus) => `${n} وفّرت عليك <b>${p}٪</b> من ${plus ? 'سُمك النص' : 'السُمك'}: سُمكها ${a} مم بدل ${b} مم في العدسة العادية`,
    // plain Arabic that an Egyptian, a Saudi and a Sudanese client all follow
    prot:{ open:'والحافة هنا مكشوفة، فالفرق يبان كله', none:'والعدسة بدون أي بروز ورا الفريم', gone:b => `وهذا اللي خلّى العدسة بدون أي بروز ورا الفريم، بدل بروز ${b} مم`, light:(a, b) => `وهذا اللي خلّى البروز ورا الفريم بسيط: ${a} مم بس، بدل ${b} مم`, less:(a, b) => `وهذا اللي خلّى البروز ورا الفريم ${a} مم، بدل ${b} مم`, same:a => `والبروز ورا الفريم ${a} مم` },
    base:(nm, t, n, p, i) => `${nm} سُمكها ${t} مم` + (p ? `. لو اخترت ${B(n + ' ' + i)} توفّر <b>${p}٪</b> من السُمك` : ''), small:(n, a, b) => `${n} سُمكها ${a} مم، والعدسة العادية ${b} مم. مقاسك بسيط، فالفرق قليل` },
  en:{ c0:'Round blank', c1:'After cutting', c2:'Behind the frame', c2b:'Exposed edge', mm:v => v + ' mm', front:'Front', side:'Side', top:'Top', spin:'Rotate', frame:'Frame', ghost:'Blank', go:'✂️ Cut and fit', again:'🔁 Start again', exit:'Leave the lens journey',
    at:{ out:'Outer', up:'Top', down:'Bottom', in:'Inner', mid:'Centre' }, dia:'Diameter', mid:'Centre', edge:'Edge', zero:['The prescription is zero or close to it, so the thickness is even.', 'Enter the prescription', 'to see the difference'], eye:'The + is the optical centre in front of your pupil. The green line is your frame shape on the blank',
    in:'The lens goes into the edger', grind:'Cutting it to your frame shape and removing the thick edge', out:'Cut to fit your frame', come:'Here comes the frame', seat:'Click! Fitted in the frame',
    name:(d, i) => `Your ${TIER[d] ? TIER[d][2] + ' ' + TIER[d][0] + ' ' : ''}${i}${TIER[d] ? '' : ' lens'}`, iso:'3D', close:'Close', angle:'Angle', before:'Before', after:'After', std:'Standard lens', mine:(d, i) => TIER[d] ? TIER[d][0] : `Your ${i}`, gone:'Orange: what is gone compared with the standard lens', stdMsg:t => `The standard lens with your prescription in the same frame: <b>${t}</b> mm thick`,
    saved:(n, p, a, b, plus) => `${n} removed <b>${p}%</b> of the ${plus ? 'centre ' : ''}thickness: ${a} mm instead of ${b} mm in a standard lens`,
    prot:{ open:'The edge is exposed here, so all of that difference shows', none:'Nothing sticks out behind the frame', gone:b => `That is why nothing sticks out behind the frame, instead of ${b} mm`, light:(a, b) => `That is why only ${a} mm shows behind the frame, instead of ${b} mm`, less:(a, b) => `That is why ${a} mm shows behind the frame, instead of ${b} mm`, same:a => `${a} mm shows behind the frame` },
    base:(nm, t, n, p, i) => `${nm} is ${t} mm thick` + (p ? `. ${n} ${i} would remove <b>${p}%</b>` : ''), small:(n, a, b) => `${n} is ${a} mm thick and the standard lens is ${b} mm. Your prescription is mild, so the difference is small` } };

export function createJourney({ THREE, scene, controls, mats, api }){
  let on = false, stage = 'off', t0 = 0, J = null, dust = null;
  const el = document.createElement('div'); el.id = 'lj'; el.innerHTML = `
    <div class="ljc" role="status"><div data-c="0"><small data-t="c0"></small><b id="lj0">–</b></div><i>◀</i><div data-c="1"><small data-t="c1"></small><b id="lj1">–</b></div><i>◀</i><div data-c="2"><small id="lj2t"></small><b id="lj2">–</b></div></div>
    <div class="ljb"><div class="ljs"><button type="button" data-s="std"><small data-t="before"></small><span data-t="std"></span></button><button type="button" data-s="mine"><small data-t="after"></small><span id="ljN"></span></button></div><button type="button" id="ljGo"></button><button type="button" id="ljX">✕</button></div>
    <div class="ljv"><button type="button" data-v="angle"><i>📐</i><span id="ljA"></span></button><button type="button" data-v="spin"><i>🔄</i><span data-t="spin"></span></button><button type="button" data-v="frame" class="on" aria-pressed="true"><i>👓</i><span data-t="frame"></span></button><button type="button" data-v="ghost" class="on" aria-pressed="true"><i>🟠</i><span data-t="ghost"></span></button></div>
    <div class="ljm" id="ljm"></div>
    <div class="lji" id="lji"></div>`;
  // what the last picture shows: the frame and the uncut blank can each be hidden (lenses alone = both off)
  let withFrame = true, withBlank = true;
  const frameShown = v => J?.root.traverse(o => { if (o.isMesh && o.layers.mask === 1 && !o.userData.marker) o.visible = v; });
  const chips = () => { for (const [k, v] of [['frame', withFrame], ['ghost', withBlank]]){ const b = el.querySelector(`[data-v=${k}]`); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); } };
  const $ = id => el.querySelector('#' + id);
  const msg = h => { $('ljm').innerHTML = h; }, step = h => { const b = $('ljGo'); if (b.textContent !== h) b.textContent = h; };   // while it runs, the big button itself tells the step
  /* before / after: std = the standard 1.50 spheric is on show; cmp = the client is comparing (blank hidden, thickest spot labelled) */
  let std = false, cmp = false, held = null, old = null;   // old = edge thickness of the standard lens all round, kept to draw what the chosen lens removed
  const same = c => J.flat || (c.design === 'spheric' && c.index === 1.5), again = () => { const c = stage === 'done' && J && !same(J.cmp) ? 1 : 0; el.dataset.cmp = c; $('ljGo').textContent = c ? '🔁' : stage === 'done' ? L.again : L.go; $('ljGo').setAttribute('aria-label', stage === 'done' ? L.again : L.go); if (c) $('ljN').innerHTML = L.mine(J.cmp.tier, J.cmp.index.toFixed(2)); el.querySelectorAll('[data-s]').forEach(b => { const v = (b.dataset.s === 'std') === std; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); }); };
  function show(v){ if (stage !== 'done') return; const first = !cmp; cmp = true; if (first){ withBlank = false; api.spin(false); el.querySelector('[data-v=spin]').classList.remove('on'); look('close'); } if (v !== std){ std = v; held = J.cmp; api.standard(v); held = null; } else toDone(); }
  const mine = () => { cmp = false; old = null; if (std){ std = false; api.standard(false); } };
  let ang = 'front'; const angle = k => { ang = k; $('ljA').textContent = L[k]; };
  const lift = () => document.body.classList.contains('fs') ? -14 : -1;   // full screen: the dock lies over the picture, so the model moves up
  const cell = k => el.querySelectorAll('[data-c]').forEach(c => c.classList.toggle('on', +c.dataset.c === k));
  let L = TXT.ar; const mm = v => L.mm(v.toFixed(1));

  // edge colour = its thickness: pale up to 2 mm, yellow about 4, orange-red from 8
  const HC = new THREE.Color(), H0 = new THREE.Color(0xe3ecef), H1 = new THREE.Color(0xfacc15), H2 = new THREE.Color(0xf0502a), HEAT = t => t < 4 ? HC.copy(H0).lerp(H1, clamp((t - 2) / 2, 0, 1)) : HC.copy(H1).lerp(H2, clamp((t - 4) / 4, 0, 1));
  function label(t, line = '#fb923c', ink = '#ffd9b0', w = 21){ const c = document.createElement('canvas'); c.width = 256; c.height = 96; const x = c.getContext('2d'); x.fillStyle = '#0b1a0fe6'; x.beginPath(); x.roundRect(4, 4, 248, 88, 26); x.fill(); x.lineWidth = 5; x.strokeStyle = line; x.stroke(); x.fillStyle = ink; x.font = '800 ' + (t.length > 8 ? 42 : 50) + 'px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 128, 51);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map:new THREE.CanvasTexture(c), transparent:true, depthTest:false, depthWrite:false, toneMapped:false })); m.material.map.colorSpace = THREE.SRGBColorSpace; m.scale.set(w, w * 0.375, 1); m.layers.set(1); m.renderOrder = 9; return m; }
  function makeEye(e, root){
    const { S, ocx, ocy, rel, tc, plus } = e.lab, N = S.length;
    const q = S.map(p => ({ x:p.x - ocx, y:p.y - ocy })), r = q.map(p => Math.hypot(p.x, p.y)), th = q.map(p => Math.atan2(p.y, p.x));
    const need = 2 * Math.max(...r) + 2, rb0 = Math.abs(e.stats.R2a) < 1e4 ? Math.min(Math.abs(e.stats.R2a), Math.abs(e.stats.R2b)) : 1e4;
    // plus lenses are ordered to size (a bigger blank would run out of edge); minus and plano come in stock diameters
    const dia = plus ? Math.ceil(need) : Math.min(STOCK.find(d => d >= need) ?? Math.ceil(need), Math.max(need, 2 * 0.93 * rb0));
    const Rb = dia / 2, zAt = (x, y) => { const s = rel(x + ocx, y + ocy), f = s.zf; return [f, Math.min(s.zb - tc, f - 0.3)]; };
    const off = th.map(a => ((-Math.PI / 2 - a) % TAU + TAU) % TAU), rmin = Math.min(...r);
    // body: two caps + a flat edge band, rewritten in place while it is being ground
    const K = 12, nC = 1 + K * N, mk = (n, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(idx); return g; };
    const capIdx = flip => { const o = [], tri = (a, b, c) => flip ? o.push(a, c, b) : o.push(a, b, c);
      for (let i = 0; i < N; i++) tri(0, 1 + i, 1 + (i + 1) % N);
      for (let k = 1; k < K; k++) for (let i = 0; i < N; i++){ const i2 = (i + 1) % N, a = 1 + (k - 1) * N + i, b = 1 + (k - 1) * N + i2, c = 1 + k * N + i, d = 1 + k * N + i2; tri(a, c, d); tri(a, d, b); } return o; };
    const edIdx = []; for (let i = 0; i < N; i++){ const i2 = (i + 1) % N; edIdx.push(i * 2, i2 * 2, i * 2 + 1, i * 2 + 1, i2 * 2, i2 * 2 + 1); }
    const heat = new Float32Array(N * 6), gF = mk(nC, capIdx(false)), gB = mk(nC, capIdx(true)), gE = mk(N * 2, edIdx); gE.setAttribute('color', new THREE.BufferAttribute(heat, 3));
    const piv = new THREE.Group(), body = new THREE.Group(), line = new THREE.Group(); piv.add(body, line);
    const ms = [new THREE.Mesh(gF, mats.lens), new THREE.Mesh(gB, mats.lens), new THREE.Mesh(gE, mats.edge), new THREE.Mesh(gF, mats.ar)];
    ms.forEach((m, i) => { m.layers.set(1); m.renderOrder = i === 3 ? 3 : 2; m.frustumCulled = false; body.add(m); });
    const tube = (pts, rad, mat, order = 4) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), Math.min(260, pts.length * 2), rad, 6, true), mat); m.layers.set(1); m.renderOrder = order; return m; };
    const pick = q.filter((_, i) => i % 3 === 0);
    const draw = tube(pick.map(p => new THREE.Vector3(p.x, p.y, zAt(p.x, p.y)[0] + 0.25)), 0.42, mats.line); line.add(draw);
    const cross = new THREE.Group(); for (const [w, h, m, z] of [[13.2, 2.1, mats.plusBack, 0.4], [2.1, 13.2, mats.plusBack, 0.4], [12, 0.95, mats.plus, 0.5], [0.95, 12, mats.plus, 0.5]]){ const a = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); a.position.z = z; a.layers.set(1); a.renderOrder = 4.5 + z; cross.add(a); } piv.add(cross);
    // what the blank was: a solid piece of glass round the mounted lens (thick lit wall, glossy faces, bright rims)
    const ghost = new THREE.Group(), NR = 120, ring = (b, R = Rb) => Array.from({ length:NR }, (_, i) => { const a = i / NR * TAU, x = R * Math.cos(a), y = R * Math.sin(a); return new THREE.Vector3(x, y, zAt(x, y)[b]); });
    const put = (g, m, o) => { const k = new THREE.Mesh(g, m); k.layers.set(1); k.renderOrder = o; k.frustumCulled = false; ghost.add(k); return k; };
    ghost.add(tube(ring(0), 0.3, mats.ghost), tube(ring(1), 0.3, mats.ghost));
    { const f = ring(0), k = ring(1), p = [], nn = [], cc = [], ix = [], M = 5;   // wall, slightly lighter in the middle like a ground edge
      for (let i = 0; i < NR; i++) for (let j = 0; j <= M; j++){ const t = j / M; p.push(f[i].x, f[i].y, f[i].z + (k[i].z - f[i].z) * t); nn.push(f[i].x / Rb, f[i].y / Rb, (0.5 - t) * 0.5); HEAT(f[i].z - k[i].z); HC.lerp(H2, 0.35).multiplyScalar(0.72 + 0.5 * Math.sin(Math.PI * t)); cc.push(HC.r, HC.g, HC.b); }
      for (let i = 0; i < NR; i++) for (let j = 0; j < M; j++){ const i2 = (i + 1) % NR, A = i * (M + 1) + j, B = A + 1, C = i2 * (M + 1) + j, D = C + 1; ix.push(A, B, C, C, B, D); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); g.setIndex(ix);
      put(g, mats.wallFar, 1.2); put(g, mats.wallNear, 3.6); }
    for (const b of [1, 0]){ const g = mk(nC, capIdx(b === 1)), P = g.attributes.position; P.setXYZ(0, 0, 0, zAt(0, 0)[b]); for (let k = 1; k <= K; k++) for (let i = 0; i < N; i++){ const f = Rb * k / K / r[i], x = q[i].x * f, y = q[i].y * f; P.setXYZ(1 + (k - 1) * N + i, x, y, zAt(x, y)[b]); } g.computeVertexNormals(); put(g, mats.ghostCap, b ? 1.4 : 3.4); }
    // dimension arrow across the thickest place of the blank's edge (upper, towards the temple)
    { let ba = 0, bt = -1; for (let i = 0; i < 24; i++){ const a = Math.PI / 2 - e.sgnT * (0.15 + i / 23 * 0.9), x = Rb * Math.cos(a), y = Rb * Math.sin(a), z = zAt(x, y); if (z[0] - z[1] > bt + 0.02){ bt = z[0] - z[1]; ba = a; } }
      const c = Math.cos(ba), n = Math.sin(ba), z = zAt(Rb * c, Rb * n), at = (R, zz) => new THREE.Vector3(R * c, R * n, zz), bar = (u, v, rad) => { const d = v.clone().sub(u), m = put(new THREE.CylinderGeometry(rad, rad, d.length(), 10), mats.dim, 5); m.position.copy(u).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
      for (const zz of z) bar(at(Rb + 0.6, zz), at(Rb + 7, zz), 0.28); bar(at(Rb + 5, z[0]), at(Rb + 5, z[1]), 0.34);
      for (const [zz, s] of [[z[0], 1], [z[1], -1]]){ const h = Math.min(1.9, bt * 0.3), m = put(new THREE.ConeGeometry(1, h, 14), mats.dim, 5); m.position.copy(at(Rb + 5, zz - s * h / 2)); m.rotation.x = s * Math.PI / 2; }
      const tag = label(bt.toFixed(1) + ' mm'); tag.position.copy(at(Rb + 11, (z[0] + z[1]) / 2)); ghost.add(tag); }
    ghost.visible = false; piv.add(ghost);
    // rest pose = exactly where the real lens sits in the frame
    const M = e.group.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(ocx, ocy, 0)), rest = { p:new THREE.Vector3(), q:new THREE.Quaternion() };
    M.decompose(rest.p, rest.q, new THREE.Vector3());
    const real = e.group.children.filter(m => m.layers.mask === 2), cur = new Float32Array(N);
    const E = { zAt, q, e, piv, body, line, draw, plus:cross, ocy, ghost, rest, real, Rb, dia, rmin, r, N, cur, thick:0, sgn:e.sgnT, tc };
    E.shape = rot => {   // rot = how far the lens has turned on the wheel (null = untouched blank)
      let mx = tc; const pF = gF.attributes.position, pB = gB.attributes.position, pE = gE.attributes.position; let z = zAt(0, 0); pF.setXYZ(0, 0, 0, z[0]); pB.setXYZ(0, 0, 0, z[1]);
      for (let i = 0; i < N; i++){ let R = Rb;
        if (rot !== null && rot >= off[i]){ const last = off[i] + TAU * Math.floor((rot - off[i]) / TAU), lim = Rb - (Rb - rmin) * clamp(last / (TAU * (TURNS - 1)), 0, 1); R = Math.max(r[i], lim); }
        cur[i] = R; const ux = q[i].x / r[i], uy = q[i].y / r[i];
        for (let k = 1; k <= K; k++){ const f = R * k / K, x = ux * f, y = uy * f, id = 1 + (k - 1) * N + i; z = zAt(x, y); pF.setXYZ(id, x, y, z[0]); pB.setXYZ(id, x, y, z[1]); }
        pE.setXYZ(i * 2, ux * R, uy * R, z[0]); pE.setXYZ(i * 2 + 1, ux * R, uy * R, z[1]); mx = Math.max(mx, z[0] - z[1]); HEAT(z[0] - z[1]); heat.set([HC.r, HC.g, HC.b, HC.r, HC.g, HC.b], i * 6); }
      gE.attributes.color.needsUpdate = true;
      for (const g of [gF, gB, gE]){ g.attributes.position.needsUpdate = true; g.computeVertexNormals(); }
      E.thick = mx; return mx; };
    E.shape(null); E.blank = E.thick; { const p = gE.attributes.position; let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, p.getZ(i * 2) - p.getZ(i * 2 + 1)); E.edge = m; }
    E.shape(1e6); E.cut = E.thick; E.shape(null);
    E.contact = (rot, Rw) => { let y = 1e9; for (let i = 0; i < N; i++){ const a = th[i] + rot, x = cur[i] * Math.cos(a); if (Math.abs(x) < Rw) y = Math.min(y, cur[i] * Math.sin(a) - Math.sqrt(Rw * Rw - x * x)); } return y; };
    return E;
  }

  function makeWheel(){   // diamond wheel: grooved rim, steel sides, hub
    const RW = 21, H = 17, V = [[4, -H / 2], [RW - 1.2, -H / 2], [RW, -H / 2 + 1], [RW, -1.6], [RW - 1.1, 0], [RW, 1.6], [RW, H / 2 - 1], [RW - 1.2, H / 2], [4, H / 2]].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.Group(), rim = new THREE.Mesh(new THREE.LatheGeometry(V, 72), mats.wheel), hub = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, H + 7, 32), mats.hub); g.add(rim, hub);
    for (let i = 0; i < 6; i++){ const a = i / 6 * TAU; for (const s of [-1, 1]){ const h = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.5, 20), mats.hole); h.position.set(Math.cos(a) * 12.5, s * H / 2, Math.sin(a) * 12.5); g.add(h); } }
    const o = new THREE.Group(); g.rotation.x = Math.PI / 2; o.add(g); o.userData.R = RW; return o;
  }
  function makeDust(n = 260){ const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3).fill(9999); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, mats.dust); m.frustumCulled = false; return { m, p, v:new Float32Array(n * 3), life:new Float32Array(n), n, k:0 }; }
  function spray(x, y, z, dir, cnt){ for (let c = 0; c < cnt; c++){ const i = dust.k = (dust.k + 1) % dust.n, a = (dir > 0 ? 0.15 : Math.PI - 0.15) - (Math.random() * 0.9) * dir, s = 45 + Math.random() * 70; dust.p.set([x, y, z + (Math.random() - 0.5) * 6], i * 3); dust.v.set([Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.35) * 40], i * 3); dust.life[i] = 0.35 + Math.random() * 0.4; } }
  function stepDust(dt){ for (let i = 0; i < dust.n; i++){ if (dust.life[i] <= 0) continue; dust.life[i] -= dt; if (dust.life[i] <= 0){ dust.p[i * 3] = 9999; continue; } dust.v[i * 3 + 1] -= 160 * dt; for (let k = 0; k < 3; k++) dust.p[i * 3 + k] += dust.v[i * 3 + k] * dt; } dust.m.geometry.attributes.position.needsUpdate = true; }

  /* neutral see-through head (assets/face.glb, CC0): pupils placed on the client's own mono PDs, behind the blanks.
     It is drawn a little larger (GAP) so that, seen from the front, perspective keeps each pupil exactly behind its + mark */
  const CAM = 250, GAP = 34, FIT = (CAM - 14 + GAP) / (CAM - 14);
  let face = null, faceBusy = false;
  function loadFace(){ if (face || faceBusy) return; faceBusy = true; api.load('assets/face.glb', g => { face = new THREE.Group(); const pre = [], skin = [];
      g.scene.traverse(o => { if (o.isMesh) skin.push(o.geometry); });
      for (const q of skin){ const a = new THREE.Mesh(q, mats.facePre), b = new THREE.Mesh(q, mats.face); a.renderOrder = -3; b.renderOrder = -2; face.add(a, b); }
      for (const x of [-31.5, 31.5]) for (const [r0, r1] of [[0, 2.3], [5.1, 5.9]]){ const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 36), mats.iris); m.position.set(x, 0, 15.6); m.renderOrder = -1; face.add(m); }
      if (J){ putFace(); api.poke(); } }, () => { faceBusy = false; }); }
  function putFace(){ if (!face || !J) return; const [a, b] = J.eyes, k = (b.rest.p.x - a.rest.p.x) / 63 * FIT; face.scale.setScalar(k); face.position.set((a.rest.p.x + b.rest.p.x) / 2 * FIT, ((a.ocy + b.ocy) / 2 + 4) * FIT - 4, -GAP - 15 * k); J.g.add(face); }
  const fade = v => { mats.face.uniforms.uA.value = v; mats.iris.opacity = 0.85 * v; if (face) face.visible = v > 0.01; };
  const atEye = E => V3.set(E.rest.p.x, E.ocy, 0);

  function drop(){ if (!J) return; if (face) J.g.remove(face); scene.remove(J.g); J.g.traverse(o => { o.geometry?.dispose(); if (o.isSprite){ o.material.map.dispose(); o.material.dispose(); } }); J.root.position.set(0, 0, 0); J.root.visible = true; frameShown(true); for (const E of J.eyes) E.real.forEach(m => m.visible = true); J.marks.forEach(m => m.visible = true); J = null; }
  function build(){
    drop(); const root = api.root(), eyes = api.eyes(); if (!root || !eyes) return false;
    root.updateMatrixWorld(true); const g = new THREE.Group(), L = [makeEye(eyes.R, root), makeEye(eyes.L, root)]; L.forEach(E => g.add(E.piv));
    const wheels = L.map(() => { const w = makeWheel(); g.add(w); return w; }); dust = makeDust(); g.add(dust.m);
    const gap = Math.max(...L.map(E => E.Rb)) + 4; scene.add(g); const marks = []; root.traverse(o => { if (o.userData.marker && o.visible) marks.push(o); });
    L.forEach(E => E.real.forEach(m => m.visible = false)); marks.forEach(m => m.visible = false);
    const w = L[0].blank >= L[1].blank ? L[0] : L[1], prot = Math.max(...L.map(E => E.e.stats.protMax ?? -1));
    J = { g, root, eyes:L, wheels, gap, marks, blank:w.blank, cut:Math.max(L[0].cut, L[1].cut), prot:prot < 0 ? null : prot, dia:Math.max(L[0].dia, L[1].dia), plus:L.some(E => E.e.lab.plus), flat:api.zero(), last:0, w }; g.userData.lj = true; putFace();
    return true;
  }
  const Q = new THREE.Quaternion(), EU = new THREE.Euler(), V3 = new THREE.Vector3();
  const tilt = (E, k, sway = 0) => Q.setFromEuler(EU.set((0.5 + sway * 0.05) * k, (E.sgn * 0.52 + sway * 0.16) * k, 0));
  const home = E => V3.set(E.sgn * J.gap, 6, 0);
  function numbers(k, live){ $('lj0').textContent = mm(J.blank); $('lj1').textContent = k >= 1 ? mm(live ?? J.cut) : '–'; $('lj2').textContent = k >= 2 ? (J.prot === null ? mm(J.cut) : mm(J.prot)) : '–'; $('lj2t').textContent = J.prot === null ? L.c2b : L.c2; cell(k); }

  function spec(){ const w = J.w, o = std ? '1.50 Spheric' : api.spec(); if (cmp && stage === 'done' && !std && old && !J.plus){ $('lji').innerHTML = `<span class="gone">${L.gone}</span>`; return; } $('lji').innerHTML = `<span dir="ltr">${o}</span><span>${L.dia} <b>${Math.round(w.dia)}</b></span><span>${L.mid} <b>${w.tc.toFixed(1)}</b></span><span>${L.edge} <b>${w.edge.toFixed(1)}</b></span>`; }
  const views = k => { el.dataset.stage = k; };
  function toBlank(quick = false){
    edgeTags(false); stage = 'blank'; el.dataset.cmp = 0; J.tf = performance.now() - (quick ? 9000 : 0); J.root.visible = false; J.root.position.set(0, 0, 0); J.wheels.forEach(w => w.visible = false); $('ljGo').textContent = L.go; $('ljGo').disabled = false; numbers(0); spec(); views('blank');
    J.eyes.forEach(E => { E.shape(null); E.body.visible = E.line.visible = E.plus.visible = true; E.body.rotation.z = E.line.rotation.z = E.plus.rotation.z = 0; E.ghost.visible = false; E.real.forEach(m => m.visible = false); });
    blankMsg();
    if (!quick){ angle('front'); api.cam([0, 0, 1], CAM, [0, -4, -14], 700); } api.poke();
  }
  function blankMsg(){
    msg(J.flat ? `${L.zero[0]} <button type="button" id="ljRx">${L.zero[1]}</button> ${L.zero[2]}` : L.eye);
    $('ljRx')?.addEventListener('click', () => { close(); document.querySelector('[data-m=mRx]')?.click(); });
  }
  // what THIS lens took off, against the standard 1.50 spheric in the same frame and prescription (all computed), and what that did to the edge behind the frame
  function doneMsg(){
    const c = J.cmp, f = v => v.toFixed(1), pc = (a, b) => Math.round((1 - a / b) * 100), n = L.name(c.tier, c.index.toFixed(2)), p = pc(c.now, c.std);
    if (J.flat) return blankMsg();
    if (std) return msg(L.stdMsg(f(J.cut)) + (J.prot === null ? '' : `<small>${J.prot < 0.05 ? L.prot.none : L.prot.same(f(J.prot))}</small>`));
    if (c.design === 'spheric' && c.index === 1.5){ const q = pc(c.alt, c.std); return msg(L.base(n, f(c.std), 'Elite', q >= 3 ? q : 0, c.altIndex.toFixed(2))); }
    if (p < 3 || f(c.now) === f(c.std)) return msg(L.small(n, f(c.now), f(c.std)));
    msg(L.saved(n, p, f(c.now), f(c.std), J.plus) + `<small>${prot(c.protStd)}</small>`);
  }
  // the cause is claimed only when the standard lens really would stick out more in this same frame
  function prot(b){ const a = J.prot, f = v => v.toFixed(1), P = L.prot; if (a === null || b === null) return P.open; const gain = b - a >= 0.2; return a < 0.05 ? (gain ? P.gone(f(b)) : P.none) : !gain ? P.same(f(a)) : a <= 1.5 ? P.light(f(a), f(b)) : P.less(f(a), f(b)); }
  function setLang(k){ L = TXT[k] || TXT.ar; el.dir = k === 'en' ? 'ltr' : 'rtl'; el.lang = k; el.querySelectorAll('[data-t]').forEach(x => { x.textContent = L[x.dataset.t]; }); el.querySelectorAll('.ljc > i').forEach(x => { x.textContent = k === 'en' ? '▶' : '◀'; }); $('ljX').setAttribute('aria-label', L.exit); angle(ang); again();
    if (on && J){ spec(); if (stage === 'done'){ numbers(2); doneMsg(); edgeTags(true); } else if (stage === 'blank'){ numbers(0); blankMsg(); } } }
  /* Edge thickness where it matters: outer side and top of the cut lens (each the thickest spot of its sector), so a cylinder shows that the two differ.
     Shown only from MID up (yellow), BIG is orange; a normal lens stays clean. Plus lenses carry their thickness in the centre instead. */
  const MID = 4, BIG = 6;
  function cmpTag(E){   // comparing: one label per lens, at its thickest place
    const g = new THREE.Group(), tone = t => t >= BIG ? ['#f0502a', '#ffd2c2', mats.tagBig] : t >= MID ? ['#facc15', '#fff3b0', mats.tagMid] : ['#a3e635', '#ecfccb', mats.line], put = (w, h, d, X, Y, Z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(X, Y, Z); b.layers.set(1); b.renderOrder = 6; g.add(b); };
    const T0 = E.q.map(p => { const k = E.zAt(p.x, p.y); return k[0] - k[1]; }), n = J.eyes.indexOf(E);
    if (std) (old ??= [])[n] = T0;
    else if (old?.[n]?.length === E.N && !J.plus){   // the part of the standard lens's edge that this lens does not have
      const P = [], ix = []; E.q.forEach((p, i) => { const b = E.zAt(p.x, p.y)[1]; P.push(p.x, p.y, b, p.x, p.y, b - Math.max(0, old[n][i] - T0[i])); const a = i * 2, c = (i + 1) % E.N * 2; ix.push(a, a + 1, c, c, a + 1, c + 1); });
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(ix); const m = new THREE.Mesh(q, mats.gone); m.layers.set(1); m.renderOrder = 3.7; g.add(m);
      const V = []; for (let i = 0; i < E.N; i += 3) V.push(new THREE.Vector3(P[i * 6 + 3], P[i * 6 + 4], P[i * 6 + 5])); const l = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(V, true), 220, 0.16, 6, true), mats.ghost); l.layers.set(1); l.renderOrder = 4; g.add(l); }
    let t = E.tc, x = 0, y = 0, z = E.zAt(0, 0); if (!J.plus) E.q.forEach(p => { const k = E.zAt(p.x, p.y); if (k[0] - k[1] > t){ t = k[0] - k[1]; x = p.x; y = p.y; z = k; } });
    const c = tone(t), R = Math.hypot(x, y) || 1, at = J.plus ? [0, 0] : [x + x / R * 5, y + y / R * 5], s = label(mm(t), c[0], c[1], 17);
    if (!J.plus){ put(0.8, 0.8, t, at[0], at[1], (z[0] + z[1]) / 2, c[2]); for (const q of z) put(4, 0.5, 0.5, x + x / R * 3, y + y / R * 3, q, c[2]); }
    s.position.set(at[0], at[1] + (J.plus ? -9 : 0), z[1] - 9); g.add(s); E.piv.add(g); E.tags = g; }
  function edgeTags(show){ for (const E of J.eyes){
      if (E.tags){ E.piv.remove(E.tags); E.tags.traverse(o => { o.geometry?.dispose(); if (o.isSprite){ o.material.map.dispose(); o.material.dispose(); } }); E.tags = null; }
      if (!show || J.flat) continue;
      if (cmp){ cmpTag(E); continue; }
      const { ocx, ocy, S } = E.e.lab, g = new THREE.Group(), sec = {}, tone = t => t >= BIG ? ['#f0502a', '#ffd2c2', mats.tagBig] : t >= MID ? ['#facc15', '#fff3b0', mats.tagMid] : ['#a3e635', '#ecfccb', mats.line];
      S.forEach((p, i) => { const z = E.zAt(E.q[i].x, E.q[i].y), t = z[0] - z[1], a = Math.atan2(p.y, p.x * E.sgn) * 180 / Math.PI, k = Math.abs(a) <= 38 ? 'out' : a > 52 && a < 128 ? 'up' : a < -52 && a > -128 ? 'down' : Math.abs(a) > 142 ? 'in' : null; if (k && !(sec[k]?.t >= t)) sec[k] = { t, p, z }; });
      const add = (k, o, dx, dy, gap) => { const c = tone(o.t), x = o.p.x - ocx + dx * gap, y = o.p.y - ocy + dy * gap, put = (w, h, d, X, Y, Z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c[2]); m.position.set(X, Y, Z); m.layers.set(1); m.renderOrder = 6; g.add(m); };
        put(0.7, 0.7, o.t, x, y, (o.z[0] + o.z[1]) / 2); for (const zz of o.z) put(dx ? gap * 0.8 : 0.45, dy ? gap * 0.8 : 0.45, 0.45, x - dx * gap * 0.4, y - dy * gap * 0.4, zz);
        const s = label(`${L.at[k]} ${o.t.toFixed(1)}`, c[0], c[1], 23); s.position.set(x + dx * 8, y + dy * 6, (o.z[0] + o.z[1]) / 2); g.add(s); };
      const { out, up, down, in:inn } = sec;
      if (J.plus && E.tc >= MID){ const c = tone(E.tc), s = label(`${L.at.mid} ${E.tc.toFixed(1)}`, c[0], c[1], 23); s.position.set(0, -9, 1); g.add(s); }
      else if (!J.plus && out && up && Math.max(out.t, up.t, down?.t ?? 0) >= MID){ add('out', out, E.sgn, 0, 8); add('up', up, 0, 1, 6); if (down && down.t >= MID && down.t > up.t + 0.6) add('down', down, 0, -1, 6); if (inn && inn.t >= MID && inn.t > out.t) add('in', inn, -E.sgn, 0, 4); }
      E.piv.add(g); E.tags = g; } }
  function toDone(fresh = false){
    stage = 'done'; J.cmp = held ?? api.compare(); if (std && same(J.cmp)) return mine(); J.root.visible = true; J.root.position.set(0, 0, 0); J.wheels.forEach(w => w.visible = false); again(); $('ljGo').disabled = false; numbers(2);
    J.eyes.forEach(E => { E.body.visible = E.line.visible = false; E.real.forEach(m => m.visible = true); E.piv.position.copy(E.rest.p); E.piv.quaternion.copy(E.rest.q); E.ghost.visible = withBlank; E.plus.visible = true; E.plus.scale.setScalar(0.65); E.plus.rotation.z = 0; }); fade(0); frameShown(withFrame); chips(); spec(); views('done');
    doneMsg(); edgeTags(true); angle(fresh ? 'iso' : ang);
    api.poke();
  }
  function go(){ if (stage === 'run') return; if (stage === 'done'){ mine(); withBlank = true; toBlank(); } stage = 'run'; frameShown(true); t0 = performance.now(); J.last = t0; $('ljGo').disabled = true; views('run'); api.spin(false); el.querySelector('[data-v=spin]').classList.remove('on'); J.cams = 0; J.spin = 0; }

  function tick(now){
    if (!on || !J) return false;
    const dt = Math.min(0.05, (now - (J.last || now)) / 1000); J.last = now;
    if (stage === 'blank'){   // blanks glide to the eyes → centre mark → the frame shape is drawn on them
      const u = (now - J.tf) / 1000, m = ss(u / 1.1), d = clamp((u - 1.5) / 1.5, 0, 1), pop = clamp((u - 1.0) / 0.45, 0, 1); fade(0.15 + 0.85 * ss(u / 0.8));
      J.eyes.forEach(E => { E.piv.position.copy(atEye(E)); E.piv.position.x += E.sgn * 46 * (1 - m); E.piv.position.z += 46 * (1 - m); E.piv.quaternion.copy(tilt(E, 1 - m)); E.plus.scale.setScalar(Math.max(0.001, pop + 0.35 * Math.sin(pop * Math.PI))); const G = E.draw.geometry; G.setDrawRange(0, Math.floor(G.index.count / 6 * ss(d)) * 6); });
      return u < 3.3; }
    if (stage !== 'run') return false;
    const t = (now - t0) / 1000, RW = J.wheels[0].userData.R;
    if (t < T.leave){   // on the edger
      const k = Math.sin(Math.PI * clamp(t / T.face, 0, 1)), sh = ss(t / T.face), g = clamp((t - T.face) / (T.grind - T.face), 0, 1), rot = g > 0 ? TAU * TURNS * (g < 0.06 ? g * g / 0.12 : g > 0.94 ? 1 - 0.03 - (1 - g) * (1 - g) / 0.12 + 0.0 : g - 0.03) / 0.94 : 0, out = ss((t - T.grind) / (T.leave - T.grind));
      fade(1 - ss(t / 0.8)); if (t < T.face) step(L.in); else if (t < T.grind) step(L.grind); else step(L.out);
      let live = 0; J.spin -= dt * 26;
      J.eyes.forEach((E, n) => { const w = J.wheels[n], R = Math.min(rot, TAU * TURNS);
        if (g > 0 && E.done !== (g >= 1)) {} live = Math.max(live, g > 0 ? E.shape(R) : E.blank);
        E.draw.geometry.setDrawRange(0, Infinity); E.plus.scale.setScalar(1); const from = atEye(E).clone(); E.piv.position.copy(from.lerp(home(E), sh)); E.piv.quaternion.copy(tilt(E, k)); E.body.rotation.z = E.line.rotation.z = E.plus.rotation.z = R % TAU;
        const y = E.contact(R, RW); w.visible = true; w.position.set(E.sgn * J.gap, 6 + y - 110 * (1 - ss((t - 0.6) / 0.8)) - 90 * out, E.body ? -3 : 0); w.children[0].rotation.y = J.spin * E.sgn;
        if (g > 0 && g < 0.97) spray(E.sgn * J.gap, 6 + y + RW, 0, E.sgn, 3); });
      numbers(g > 0 ? 1 : 0, live); if (J.cams !== 1){ J.cams = 1; J.root.visible = false; api.cam([0, 0.03, 1], 240, [0, -12, 0], 900); }
    } else {
      if (J.cams < 2){ J.cams = 2; J.wheels.forEach(w => w.visible = false); J.eyes.forEach(E => { E.shape(1e6); E.body.rotation.z = E.line.rotation.z = E.plus.rotation.z = 0; E.line.visible = false; }); fade(0); J.root.visible = true; numbers(1); step(L.come); api.cam([0.34, 0.42, 0.84], 235, [0, 2, -6], 1400); }
      const f = ss((t - T.leave) / (T.frame - T.leave)), s = clamp((t - T.frame) / (T.seat - T.frame), 0, 1), push = s < 1 ? 1 - Math.pow(1 - s, 3) : 1;
      J.root.position.set(0, -95 * (1 - f), -10 * (1 - f));
      J.eyes.forEach(E => { const wait = V3.set(E.rest.p.x, E.rest.p.y, E.rest.p.z + 34), a = home(E).clone(); wait.set(E.rest.p.x, E.rest.p.y, E.rest.p.z + 34); a.lerp(wait, f).lerp(E.rest.p, push); E.piv.position.copy(a); E.piv.quaternion.slerpQuaternions(Q.identity(), E.rest.q, f); });
      if (t >= T.seat && J.cams < 3){ J.cams = 3; J.flash = now; J.eyes.forEach(E => { E.body.visible = false; E.real.forEach(m => m.visible = true); E.ghost.visible = true; }); numbers(2); step(L.seat); api.cam([0.78, 0.5, 0.56], 226, [4, lift(), -14], 1500); try{ navigator.vibrate?.(25); }catch(e){} }
      if (t >= T.end){ toDone(true); el.querySelector('[data-v=spin]').classList.toggle('on', api.spin(true)); }
    }
    $('ljGo').style.setProperty('--p', Math.min(100, t / T.end * 100) + '%'); stepDust(dt); return true;
  }
  function place(){ const fs = document.body.classList.contains('fs'), box = fs ? api.stage : api.panel; if (el.parentElement !== box) box.prepend(el); if (!fs && on) box.scrollTop = 0; }   // under the picture; over it only in full screen
  function open(){ if (on) return close(); api.ensureFrame(); on = true; place(); withFrame = withBlank = true; loadFace(); document.body.classList.add('ljon'); if (!build()){ close(); return; } toBlank(); }
  function close(){ if (!on) return; on = false; stage = 'off'; api.spin(false); el.querySelector('[data-v=spin]').classList.remove('on'); drop(); mine(); document.body.classList.remove('ljon'); api.restore(); api.poke(); }
  function rebuilt(){ if (!on) return; if (!held) old = null; if (std && !held){ std = false; return api.standard(false); } if (face && J) J.g.remove(face); J = null; const was = stage; scene.children.filter(o => o.userData.lj).forEach(o => scene.remove(o)); if (!build()) return close(); was === 'done' ? toDone() : toBlank(was === 'blank'); }   // a new Rx / index / frame → same stage, new numbers (and back from "before" to the chosen lens)
  controls.addEventListener('start', () => { if (on){ api.hold(); api.spin(false); el.querySelector('[data-v=spin]').classList.remove('on'); } });   // a finger on the model always wins over the camera move
  el.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { const v = b.dataset.v;
    if (v === 'ghost'){ withBlank = !withBlank; chips(); doneMsg(); J.eyes.forEach(E => E.ghost.visible = withBlank); }
    else if (v === 'frame'){ withFrame = !withFrame; chips(); frameShown(withFrame); }
    else if (v === 'spin') b.classList.toggle('on', api.spin());
    else { api.spin(false); el.querySelector('[data-v=spin]').classList.remove('on'); const O = stage === 'blank' ? ['front', 'side', 'top'] : cmp ? ['close', 'iso', 'front', 'side', 'top'] : ['iso', 'front', 'side', 'top']; look(O[(O.indexOf(ang) + 1) % O.length]); }   // one button walks through the angles
    api.poke(); }));
  el.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => show(b.dataset.s === 'std')));
  function look(k){ const P = stage === 'blank', F = k === 'front'; angle(k);
      if (k === 'close'){ const w = J.eyes[0].cut >= J.eyes[1].cut ? J.eyes[0] : J.eyes[1]; return api.cam([0, 1, 0.12], 98, [w.rest.p.x + w.sgn * 9, w.rest.p.y, w.rest.p.z - 1], 650); }   // the thicker lens, near enough to see its edge
      api.cam({ iso:[0.78, 0.5, 0.56], front:[0, P ? 0 : 0.03, 1], side:[1, 0.06, 0.02], top:[0, 1, 0.24] }[k], P ? (F ? CAM : 330) : F ? 242 : 228, P ? [0, -4, F ? -14 : -62] : k === 'top' ? [0, 0, withFrame ? -40 : 0] : [k === 'iso' ? 4 : 0, lift(), F ? -10 : k === 'iso' ? -14 : -40], 650); }
  $('ljGo').addEventListener('click', go); $('ljX').addEventListener('click', close);
  setLang('ar');
  return { el, setLang, place, open, close, tick, rebuilt, get on(){ return on; }, seek(s){ if (stage !== 'run') go(); t0 = performance.now() - s * 1000; } };
}
