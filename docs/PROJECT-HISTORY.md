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

## 7. Open problems (next work, in priority order)
1. **Next task — `dblFrom` on dark frames:** `225205` (v3, DBL **−3.0 mm**: `15.0` vs `18.0`, solid bridge gave 1 run `0.3..16.3 mm` minus `1.5 mm`) and `103604` (v2, DBL **+2.8 mm**: `dblMat = 20.75` vs `18.0`; `mf.gap` was `18.1`).
2. Clear frames still `toTap` (4/24): `103440` (v2, SAM leaks into hinge → `|w0 − w1| = 2.72 mm`), `103518` & `103355` (v2, SAM finds only 1 lens before 40 s timeout), `224532` (v3, `isOuter = 0.167`, SAM finds 1 lens). Also `222920` & `223950` (v3, weak single-lens `tracer` → missing `DBL` because `f.bridge` is null, plus lamp glare dent > 4 mm).
3. Rimless: execute agreed plan in `docs/RIMLESS-PLAN.md` Section 5 once Ihab approves and provides Phase 0 test photos + S23 Ultra timing/RAM check.
