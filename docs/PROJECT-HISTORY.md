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

## 5. Baseline on real photos (Dec 2026, 24 photos with sizes, before v104)
- Auto success 19/24. Mean error A 1.28, B 0.93, DBL 1.80 mm.
- Dark frames: 7/7 detected, 6/7 within 0.7 mm. Clear/light frames: most failures.
- Mat v2 worse than v3 on clear frames.

## 6. Lessons / things that went wrong before
- Glare removal on the dark zone hurt the rim edge → removed (a0cc255).
- Shadows on the light paper looked like rim → shadow-aware walk + half weight on dark zone.
- Hinge/bridge bulges in the outline → radial closing+opening smoothing.
- Pad-corner rebuild by mirroring was tried and reverted; use `fillDents` instead.
- One change at a time, measured on all photos. Big multi-part changes broke working cases before.
- A confident wrong number must fall back to manual tap instead (e.g. 103440: A +7 mm after a fix).

## 7. Open problems (next work, in priority order)
1. Clear frames where the AI line hugs the hinge/outer rim (103440, 103518, 103355, 224532 still toTap).
2. Dark frame 225205: A +6.7, DBL −5.5 (line grabbed the outer rim).
3. 103604: DBL +2.8.
4. Rimless: tune `ai/rimless.js` on real rimless photos on the mat (Ihab to provide, with sizes).
5. Not verified: BiRefNet speed/memory on the phone (estimated 4–8 s).
