# IHAB LensForm 3D — project memory (read before touching detection/measuring)

This file carries the knowledge from earlier work (versions 1 → 103) so any agent can continue
from where the last one stopped. Update it when you learn something important (section 6 and 7).

## 1. Why the app exists
Ihab is an optician. He photographs a frame, the app reads the lens shape and size (A, B, DBL in mm)
and shows the customer a realistic 3D lens with real thickness. A wrong size = wrong advice to a
customer, so a silent wrong number is worse than a failure that asks for a manual tap.

## 2. Photo pipeline (index.html)
- `framePhoto` (gallery) / `smartCam` (auto-capture camera) → `traceFrame(img)`.
- `traceFrame` decides: measuring mat found → `cardMeasure` (mat path); bank card found → card path;
  otherwise plain photo (shape only, no mm; user sets A/B with the arm size).
- Mat path order of trust (commit 6d9ee64): **tracer (pair) → AI → mat finder → single → tap**,
  with a sanity gate between steps. `toTap` = ask the user to touch the lens.
- Mat: own ArUco 4x4 detector (`ai/card-measure.js`), homography → rectified image in mm.
  v2 = ids 0–3 (22 mm markers), v3 = ids 4–7 (18 mm, larger zones, edge rulers). Both stay supported.
- Two zones on the mat: dark zone for clear/light frames, light zone for dark frames.
  The printed template (`ai/mat-tpl*.png`) is subtracted so rulers/text are not seen as frame.
- Inner edge = lens edge (what A/B use). Outer edge = rim outside (used for rim width & preview).
  `mf.isOuter` / `mf.innerFrom`: detects when a line grabbed the outer rim and walks it inward (DP).
- DBL comes from the mat (distance between the two inner edges at the bridge), not from a guess.
- `applyLensOutline(img, canvas, pts, sPx, gap, note)` sets the custom shape; returns false without mm.
- After any outline: edge snap (DP, sub-pixel), `fillDents` (fills nose-pad dents, keeps real design concavities).

## 3. AI models
- **SAM ViT-B** (`ai/lens-ai.js`, transformers.js, split model parts): used by `tryAI` / auto lens finder
  and by "touch" (`aiTap`). Known weakness: on clear frames over the dark zone it often grabs the
  **outer** rim (A comes out 6–10 mm too big, DBL too small). v104 work adds the isOuter→innerFrom check
  inside `tryAI` (see section 7).
- **BiRefNet-lite** (`ai/rimless.js`) for rimless frames only (`state.frame === 'rimless'`).
  - The prebuilt rembg ONNX decomposes deformable conv into ~2800 GatherND → >7 GB RAM → crashes
    browsers. We re-exported ourselves: native ONNX `DeformConv` (opset 19), 768×768, int8 dynamic
    quantization = 145 MB, split in 4 parts (`models/birefnet/part0..3`). ORT-web 1.31 wasm.
  - 1024 export ran out of memory; 512 is patchy; 768 is the sweet spot. Cropping around the frame
    (second zoomed pass) helps a lot — a full scene can miss one lens.
  - `lensesFromMask`: opening at 1.6/2.6/3.6 mm to separate lenses from frame parts, size/fill/aspect
    filters, pairing (gap 5–32 mm, similar size), 360 radial rays, radial closing 6° + opening 24°.
  - Works on any photo since v102 (shape only without mat/card). Downloaded on first rimless use.

## 4. Testing
- Real test photos live **outside the repo** (Ihab's laptop: `E:\PROJECTES\test-photos`, with
  `sizes.csv` = true A/B/DBL per photo). Never copy them into the repo or upload them.
- Score every detection change on ALL photos: table of true vs app, difference in mm.
  Accept a change only if the average error goes down AND no photo that was within 1 mm gets worse.
- Synthetic data: `tools/synth/` (Blender) renders mat photos with exact edges; useful for regression,
  but rimless synthetic renders are unrealistic (+8–10 mm) — trust real photos over them.
- Test hooks in index.html (keep them): `window.__ovl`, `__ovlMM`, `__wantMM`, `matXf`, `__mf`,
  `__isOuter`, `__dblMat`, `__mfDbg`, `__cardRes` (result + `via`), `__rimlessDbg`.

## 5. Benchmarks on real photos (Dec 2026, 24 photos with sizes)
- **Baseline (before v104):** Auto success 19/24 (`toTap`: 5). Mean error: **A 1.28** (12/19 ≤ 1 mm), **B 0.93** (14/19 ≤ 1 mm), **DBL 1.80 mm** (10/17 ≤ 1 mm).
  - Dark frames: 7/7 detected, 6/7 within 0.7 mm. Clear/light frames: most failures (all 5 `toTap`). Mat v2 worse than v3 on clear frames.
- **v104 (`d9f88cd` — `tryAI`: `mf.isOuter` → `mf.innerFrom` + 2.0 mm pair width symmetry):**
  - Auto success **20/24** (`toTap`: 5 → **4**). Mean error: **A 0.99 mm** (14/20 ≤ 1 mm), **B 0.61 mm** (16/20 ≤ 1 mm), **DBL 0.92 mm** (14/18 ≤ 1 mm).
  - **0 regressions** on any photo/metric ≤ 1 mm; `tracer` path untouched.
  - Biggest wins: `223114` (`+4.0/+2.0/−4.5` → `−0.5/+0.5/0.0`), `124513` (`+1.0/+3.5/+7.0` → `+0.5/+1.5/−1.0`), `124857` (`+1.0/+4.5/−3.5` → `0.0/+1.5/0.0`), `223303` (DBL `−2.5` → `−0.5`), `223739` (`toTap` → `+0.5/+1.0/−2.0`); `103440` safely rejected back to `toTap`.

- **v105 (`8f42eef` — white-zone `isOuter > 0.05`, dark-zone unchanged `> 0.20`, + white-zone `innerFrom` pair width symmetry guard ≤ 2.0 mm):**
  - Auto success **20/24** (`toTap`: 4). Mean error: **A 0.71 mm** (15/20 ≤ 1 mm), **B 0.52 mm** (17/20 ≤ 1 mm), **DBL 0.79 mm** (14/18 ≤ 1 mm).
  - **0 regressions** (all 23 other photos identical). All 7/7 dark frames now within ≤ 0.94 mm on A and B.
  - `225205`: A `+6.7 → +0.94 mm`, B `+2.1 → −0.33 mm`, DBL `−5.5 → −3.0 mm` (`stillOut = false`, `pairDiff = 1.2 mm`).
- **v106 (`7fd4d3c` — `dblFrom` symmetry check applied after routing gate + direct `Pn`/`Q0` geometric gap fallback):**
  - Auto success **20/24** (`toTap`: 4). **A 0.71 mm** (15/20 ≤ 1 mm) & **B 0.52 mm** (17/20 ≤ 1 mm) — **100% identical to v105 on all 24 photos (same path & numbers)**; **DBL 0.79 → 0.62 mm** (14/18 → **15/18** ≤ 1 mm).
  - **0 regressions**. Wins: `103604` DBL **`+2.75 → +0.23 mm`** (`18.23` vs `18.0`), `225205` DBL **`−3.00 → −2.63 mm`** (`15.37` vs `18.0`; physical inner nasal gap on mat ruler is ~16.5–17 mm).
- **v109 (`8e8e36f` — Rimless shape fidelity + Web Worker + auto-rimless detection on the mat):**
  - **24 regular photos:** **100% identical to v106** (`0/24` diffs, `0/24` false positives on `autoRimless`, `20/24` auto, `MAE A 0.71 / B 0.52 / DBL 0.62 mm`).
  - **10 rimless photos (tested in default `Plastic` mode, without tapping Rimless):** **10/10 auto** (`0 toTap`, all auto-switched to `Rimless` 3D), **MAE A 1.55 mm**, **B 0.80 mm** (`9/10 ≤ 1 mm`), **DBL 1.57 mm** (7 paired frames), smooth curved overlays with no notches or polygon chords (`docs/RIMLESS-PLAN.md` Section 9). With `r11.jpg` added (11 photos total): **MAE A 1.59**, **B 0.77**, **DBL 1.81 mm** (`r11` nasal cut `48 / 35.5 / 21.5`).
- **v110 (`a3db110` — Rimless nasal occlusion reconstruction with drill-mount pin constraint + smooth 180-pt 3D contour):**
  - **24 regular photos:** **100% identical to v106/v109** (`DIFFS=0` across all 24 photos, `20/24` auto, `MAE A 0.71 / B 0.52 / DBL 0.62 mm`).
  - **11 rimless photos (default `Plastic` mode, auto-rimless):** **11/11 auto** (`0 toTap`), **MAE A 1.59 → 1.36 mm** (`6/11 ≤ 1 mm`), **DBL 1.81 → 1.19 mm** (`4/8 ≤ 1 mm`), **B 0.77 → 1.09 mm** (`7/11 ≤ 1 mm` — slight B increase noted as next rimless follow-up).
  - **`r11.jpg` (GT `50 / 36 / 18`):** `48 / 35.5 / 21.5` → **`49.5 / 36.5 / 18`** (`-0.5 / +0.5 / 0.0`, zero overshoot, smooth rounded rectangle in 2D overlay and 180-pt 3D mesh with max turn angle `5.0°`). `r9` untouched (`49.5 / 32`). Full table in `docs/RIMLESS-PLAN.md` Section 10.
- **v111 (Rimless 2D→3D shape fidelity: upside-down detection, frame-axis de-rotation, explicit nasal `mirror`, and 3D presentation polish):**
  - **24 regular photos:** **100% identical to v106/v109/v110** (`DIFFS=0` across all 24 photos, `20/24` auto, `MAE A 0.71 / B 0.52 / DBL 0.62 mm`).
  - **11 rimless photos (default `Plastic` mode, auto-rimless):** **11/11 auto**, **11/11 upright (`flipY`)**, **2D→3D ortho silhouette mean `IoU = 0.995`** (`11/11 ≥ 0.990`), **mean `Hausdorff = 0.08 mm`** (`11/11 ≤ 0.15 mm`).
  - **Sizes:** **A `1.36 mm`**, **B `1.09 → 1.00 mm`**, **DBL `1.19 → 1.17 mm`** (now **9/11** paired — `r9` recovered both lenses!).
  - **`r9.jpg` (`r12_phone_v110`):** `49.5 / 32 / —` (`+5.3°` tilted upside-down) → **`50.5 / 31 / 19`** (`-0.1°` dead level, upright, `IoU_lvl = 0.993`, `Haus_lvl = 0.13 mm`). Full table in `docs/RIMLESS-PLAN.md` Section 11D.
- **v114 (`3bf1ed6` — Speed/freeze: `sw.js` COI/CORP fix + off-thread `lensesFromMask` in Web Worker):**
  - Fixed `sw.js` missing COOP/COEP/CORP on `/ai/` & `/models/` (eliminated Chrome 4-thread WASM deadlock: `11.8 s → 4.4–4.6 s`) and moved `lensesFromMask` post-processing into `ai/rimless-post.js` + `ai/rimless-worker.js` (`rafMax ~600 ms → 174–291 ms`).
  - **24 regular photos `DIFFS = 0`**, **11 rimless photos `DIFFS = 0`**, `test_ui.py` `ERRORS: []`.
- **v115 (Tablet Backlight Mode for rimless — `ai/tablet-measure.js` + `📱 تصوير على التابلت` UI):**
  - Works on both white and striped pages of `backlight-pad.pdf` with zero AI model download (`1.8–2.6 s`), coupled 4 L-corner homography, phase-tracked stripe cancellation, dark-bevel polar DP, mirror symmetry fusion (`L↔R med 0.09–0.28 mm`), corner-preserving 180-pt contour passed directly to 3D (`keepCorners: true`), and pinhole perspective unprojection (`fRatio 0.665, baseR 120, wrap 7.5°`).
  - **9/9 tablet frames (`t1_white` + `f1..f8`) within `±1.0 mm`:** raw **`B MAE = 0.36 mm`** (max `0.79 mm`), **`DBL MAE = 0.50 mm`** (max `0.99 mm`); snapped **`B MAE = 0.36 mm`**, **`DBL MAE = 0.56 mm`**.
  - **24 regular mat photos `DIFFS = 0`**, **11 rimless mat photos `DIFFS = 0`**, `test_ui.py` `ERRORS: []`. Full table in `docs/RIMLESS-PLAN.md` Section 12.

## 6. Lessons / things that went wrong before
- Glare removal on the dark zone hurt the rim edge → removed (a0cc255).
- Shadows on the light paper looked like rim → shadow-aware walk + half weight on dark zone.
- Hinge/bridge bulges in the outline → radial closing+opening smoothing.
- Pad-corner rebuild by mirroring was tried and reverted; use `fillDents` instead.
- One change at a time, measured on all photos. Big multi-part changes broke working cases before.
- A confident wrong number must fall back to manual tap instead (e.g. `103440`: A +7 mm when right lens hugged the hinge, `|w0 − w1| = 2.72 mm`).
- In `tryAI`, run `mf.innerFrom` **only** when `mf.isOuter(P0)` is true (not blindly for all `zoneAt === 1`), and skip `snapEdge` + the 0.5 mm shrink on fixed lenses — running `innerFrom` on already-inner masks caused ceiling-lamp glare dents (`223303` B jumped `+1.5 → +3.0`) and lost the groove offset.
- Tightening `tryAI` pair width symmetry from `4.5 mm` to `2.0 mm` cleanly rejected `103440` (`2.72 mm`) while keeping all accurate AI pairs (`≤ 1.83 mm`).
- `isOuter` must be zone-aware: on the white zone all healthy inner contours are `0.000` (so `> 0.05` catches outer-rim slips like `225205` where shadows suppress `b < 8`), whereas lowering the dark-zone threshold below `0.20` would falsely trigger `innerFrom` on `223739` (`0.10`) and `223303` (`0.15`).
- Keep DBL-source filtering **decoupled from path routing**: rejecting bogus `dblFrom` (`w2 = 0`) *before* the `D > 10` routing gate accidentally rerouted `224852` from `ai` (90 s, B `+0.5`) to `tracer` (8 s, B `+1.38`). Keeping `dblFrom` intact for the routing gate and checking `dblFrom.symOK` *after* the gate fixed `103604` & `225205` with zero A/B change anywhere.
- Full convex hull on rimless lenses turned smooth ovals (`r7`) into flat-sided polygons whenever a hinge pin or nose pad stuck out; switching to **selective dent filling** (hull only where `gap ≥ 2.0 mm`, keeping the true curved rim elsewhere) + **Fourier descriptors (`K = 12`, cosine taper `6..12`)** kept curves smooth and natural while filling all real notches/dents.
- Always check `mDark` + median rim width (`mean rimMed ≤ 1.60 mm`) for auto-rimless detection on the mat: all 10 rimless photos scored `0.00–1.50 mm` (`mDark ≤ 1759`), cleanly separated from all 24 regular frames (closest crystal-clear frame `103518` scored `1.75 mm`, all others `2.19–5.00 mm`).
- Nasal occlusion repair on rimless frames (`repairNasalOcclusion`): never anchor `minAllow` or pin search solely to BiRefNet's `r0` (which can be bloated 3–5 mm outward by a white silicone nose pad), and never apply `rMinPin` high up on the sloping upper-nasal corner (`sin(ta) > 0.15`), or it forces a vertical wall onto the silicone pad (`r3` overshot to `DBL 14.5`). Searching the bridge pin relative to `min(r0, sm + 2.5 mm)` near bridge height, applying `rMaxPin = pinX + 3.0 mm` across the nasal side and `rMinPin = pinX + 1.0 mm` only at bridge height, plus a clean-edge guard (`maxInPull < 1.5 mm && nasalDent < 1.4 mm`) fixed `r11` (`49.5□18`) without overshoot or touching clean lenses like `r9`.
- Visual side-by-side contact sheets (`Photo+Overlay | 3D Front | 3D Default`) immediately caught that all 11 rimless mat photos were placed face-down **upside-down** (bridge toward the bottom, temples & nose pads pointing up toward the top ruler), causing the 3D viewer to render upside-down lenses; detecting `upsideDown` via bridge-strip vs mat-strip median (`stripMed`, immune to dark tinted lenses like `r10` and white price tags on temples like `r7/r10`), de-rotating to the frame horizontal axis before boxing (`A, B, DBL`), and relaxing paired `|Δcy|` from `4` to `10 mm` fixed both the 3D orientation and tilted-frame pairing (`r9` recovered both lenses + `DBL = 19` + `B = 31` exact).
- On backlit tablet photos (`ai/tablet-measure.js`), three subtle pitfalls were fixed: (a) decoding with `new Image()` instead of `createImageBitmap()` preserves sharp high-quality downscaling of thin 1-px L-corners and glass bevels; (b) `fitCornerPreserving` must check interior `chordSag < 0.30 mm` + `midValidFrac ≥ 0.70` and skip straight-chord corner fillets whenever an adjacent segment is curved (otherwise curved nasal/bottom arcs like `f3`, `f4`, `f2`, `f8` get chopped into straight chords); (c) `useTrace` must skip `smoothOutline` (`keepCorners: true`) so sharp geometric octagon/hexagon corners reach the 3D mesh intact.

## 7. Open problems (next work, in priority order)
1. Clear frames still `toTap` (4/24): `103440` (v2, SAM leaks into hinge → `|w0 − w1| = 2.72 mm`), `103518` & `103355` (v2, SAM finds only 1 lens before 40 s timeout), `224532` (v3, `isOuter = 0.167`, SAM finds 1 lens). Also `222920` & `223950` (v3, weak single-lens `tracer` → missing `DBL` because `f.bridge` is null, plus lamp glare dent > 4 mm).
2. `225205` DBL still `−2.63 mm` (`15.37` vs stamped `18`; physical nasal gap on mat ruler is ~16.5–17 mm, likely temple-stamp vs back-groove difference).
3. Rimless (`docs/RIMLESS-PLAN.md` Sections 7–11):
   - Done: v107 (A1 letterbox + thr 0.75), v108 (P2 + P1 `snapRidge`), v109 (selective hull dent-fill + Fourier smooth + Web Worker 4T + 3D `Rimless` lock + `autoRimless`), v110 (nasal occlusion reconstruction + bridge pin constraint + smooth 180-pt 3D spline), v111 (automatic upside-down `flipY` + frame-axis de-rotation + explicit nasal `mirror` + 3D polish → **11/11 upright**, **IoU 0.995**), v112–v114 (yields in `matFind`/`findFramesAsync`, `sw.js` COI/CORP 4-thread fix, `lensesFromMask` off-thread in Worker), and **v115** (**Tablet Backlight mode** `ai/tablet-measure.js` + `📱 تصوير على التابلت` → **9/9 frames within ±1 mm**, `B MAE 0.36`, `DBL MAE 0.50`, `1.8–2.6 s`, sharp corners preserved in 3D, **0/24** regular & **0/11** rimless diffs).
   - **Next rimless tasks:** (a) check Ihab's S23 Ultra APK diag line on v114/v115 (if WebView still `1 نواة`, consider optional WebGPU EP or fp16 model for `1 نواة` only); (b) bring mat rimless `B MAE` from `1.00 mm` back to `≤ 0.8 mm` without losing v111 shape fidelity.
4. Speed: `224852` and `224205` currently take ~90 s on CPU WASM because they route to `tryAI`; worth optimizing separately without regressing `B`.

## v117 (24 Dec 2026) — camera button dead on a friend's S24 Ultra
- Cause: the manifest declares CAMERA, so `ACTION_IMAGE_CAPTURE` throws SecurityException until the user grants it. Only the smart camera (getUserMedia) asked for it; every `<input capture>` button (tablet, Rx, temple, card) failed on phones that had never used the smart camera.
- Fix: page-side guard asks for the permission before any `<input capture>` opens (works with the installed APK); MainActivity asks natively and catches SecurityException (new APK).

- v138 (Claude, 1 Jan 2027): frame colour. `ai/frame-colors.js` holds the material library (~350), patterns drawn in the shader, `classify()` (reads rim pixels vs the page; used by tablet, mat, card and plain photo paths) and the tap eyedropper. Checked on 6 shop/mat photos; see-through vs solid is a guess the user can flip. Not checked on a real phone or on tablet-page photos.
- v139 (Claude, 1 Jan 2027): see-through acetate. Shader in `patchMaterial` multiplies the page behind by the tint per wall (uBg/uFill/uDens),
  tuned against a Blender Cycles render of the app's own mesh (IOR 1.49 + absorption). Clear photo colour = share of the page light that passes.
  Darkness slider (`frameDepth`, reset on each photo) and light stage (`setStage`, opaque clear colour so additive lens glints do not hide the page).
  Checked on one tablet photo and 3 mat photos in a desktop browser; not on a real phone.
- v140 (Claude, 1 Jan 2027): look controls. `frameClear` (0 glass … 100 solid, null = auto) + `frameFinish` (auto/g/m) + `frameDepth`; `resetLook()` on every
  new photo, colour or session. Auto glassiness = `classify().see`, from how much page light passes the rim. Auto finish does NOT read the photo:
  glint share did not separate frames in the shop photos and there is no labelled matte sample yet.
- v141 (Claude, 2 Jan 2027): lens journey (`ai/lens-journey.js`, button `#ljBtn`). Round blanks before a see-through head (`assets/face.glb`, MakeHuman CC0,
  `tools/face_ghost.py`) → edging → mounting; the blank uses the same surfaces as the lens (`eye.lab.rel`), so all thicknesses are computed. Minus/plano blanks
  take the smallest stock diameter 65–85 mm that covers the shape, plus blanks are cut to size. `journey.rebuilt()` runs after every rebuild, so Rx / index /
  design changes update it live. Checked in a desktop browser (0, +4, −6, −10; plastic, metal, half-rim, rimless); not on a real phone yet.
- v142 (Claude, 2 Jan 2027): lens journey gets its own 👓 frame toggle (next to 🟠 blank); cards and captions flow instead of fixed offsets (they overlapped on Ihab's phone).
  Closing line names the client's tier (design → tier map `TIER`) and what it took off against a standard 1.50 spheric in the same frame: `thickOf()` builds the lens
  again without drawing it, split into design and material. Index has an auto mode (`state.indexAuto`, `autoIndex()`, store guide 2 / 4 / 6 D, drilled and half-rim ≥ 1.60).
  Language button `#langBtn` (localStorage `ihabLang`): stage, tiles and journey only. Known: in this model FreeForm is not thinner than Double Aspheric.
- v143 (Claude, 2 Jan 2027): `edgeTags()` in the lens journey: outer / top edge thickness of each cut lens, shown from 4.0 mm (yellow) and 6.0 mm (orange);
  plus lenses show the centre from 4.0 mm. Full-screen mode no longer shows the view buttons under the journey's own.
  🧪 switch `#labBtn` (localStorage `ihabLab`, off by default): off = the stable app, no journey button and a manual index; on = journey + auto index. New ideas go behind it first.
- v144 (Claude, 2 Jan 2027): phone header in two rows: name centred on top, experimental on/off switch and the buttons under it. Switching off closes an open journey.
- v145 (Claude, 2 Jan 2027, experimental mode only): the journey's numbers, buttons and text moved out of the 3D stage into a dock on top of the panel (`journey.place()`;
  over the stage only in full screen); while it runs the big button shows the step and progress. Lens types `LENS_TYPES` (Korean Digital Protect; Japanese Premier, Elite; German
  Prestige, Signature, Excellence) set `state.tier` + design; the brand is named to the client only after a type is picked. The client sentence ends with the back protrusion now vs a 1.50 spheric in the same frame (`protOf()`), and claims the cause only when the gain is ≥ 0.2 mm; wording is plain Arabic for Egyptian, Saudi and Sudanese clients. `#viewBtn` menu replaces the angle buttons and centre checkboxes.
- v146 (Claude, 2 Jan 2027, experimental mode only): before / after in the last journey step. `api.standard(true)` rebuilds the same frame and Rx with a 1.50 spheric (`asStandard`, settings untouched);
  'After' draws in orange the edge thickness the chosen lens does not have (minus lenses). First press opens the 'close' top view of the thicker lens. Hidden when the chosen lens is the standard one or Rx is zero.
- v147 (Claude, 2 Jan 2027, switch on or off): drilled rimless redrawn from Ihab's photos of a Spectus Benjamin 50-18-140. Parts `rl_*` in `assets/hardware.glb` come from `rimless()` in `tools/blender_assets.py`
  (run `python3 tools/blender_assets.py hardware`); `rimlessHardware()` places them. Nose pads (`nosePad()`, one design for metal, half-rim and rimless) are open as worn: about 20° frontal, 28° splay, 12° vertical (his photos show them folded only to keep them off the lens edge);
  the gap follows the DBL and the pads stay behind a thick lens (`pts.padBack`).
  Tracing on the tablet: `seenOnly`, `uncover`, `shy` ignore places where temples or mounts cover the lens edge, `notTemple` drops a folded temple read as a bridge, `apart` reads two loose lenses as rimless (DBL kept from before).
  The network picture is BGR: metal colour is now read in the right order. True 50-18: back view reads 50 / 40 / 18, front view with folded temples 51 / 40.5 / 20.5, so advise a photo from the back, flat, temples open.
- v148 (Claude, 2 Jan 2027, switch on or off): rimless outline read from the edge itself. `trueEdge()` in `ai/tablet-trace.js`: in a ~1.7 mm band round the network's outline the best closed thin line is followed on both lenses together
  (an affine per lens takes up perspective), three ways, the one that stays on a seen line wins; `hidden()` keeps a corner's shape where glare covers it; a faint reading keeps the old outline and is flagged weak.
  Truth = his loose lens (photo c59b133c). 35 test photos (his 5 + 30 made from them with six other lens shapes, known outlines): mean error 0.27 -> 0.17 mm, mean worst point 0.70 -> 0.42 mm; the fault he reported (76bd2349) 0.27 / 0.74 -> 0.12 / 0.40 mm.
  Front photos with folded temples tilt the lens: the drawing is skewed about 5-8 degrees; the app now says to photograph from the back with the temples open (`folded`). Not solved: one oval front photo stays 1.8 mm off (flagged weak).
  Loose lenses lie flat: no `K_B`; the screen width is remembered (`ihabTabW`) for photos whose black edges are cut off. Full-rim and half-rim reading is unchanged.
