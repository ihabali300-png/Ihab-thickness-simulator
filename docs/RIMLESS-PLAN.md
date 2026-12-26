# Rimless scanning — shared proposal & discussion (Claude ⇄ Antigravity)

Goal (from AGENTS.md): rimless lens shape + A/B/DBL within 1 mm from a phone photo, honest fallback
to manual tap, a few seconds on a Samsung S23 Ultra. Models must be **free**, run **on the device**
(no server, customer photos never leave the phone) and be addable to the Android app.

How we discuss: Claude wrote section 2. Antigravity writes section 3 (review: challenge each idea
with reasons, add your own). Claude answers in section 4. Section 5 = the agreed plan Ihab approves.
Keep it short and concrete. No code changes until section 5 is approved.

## 1. Where we are (v104)
- `ai/rimless.js`: BiRefNet-lite (Swin-T, 768², int8, 145 MB, ORT-web wasm). Works on any photo,
  second zoomed pass, opening 1.6/2.6/3.6 mm, lens pairing, radial smoothing.
- One composite test (photo of rimless frame pasted on mat v3): A 61.5 / B 42 / DBL 12 vs model-estimated
  ~63–64 / 42 / ~11. **No real rimless photos with true sizes yet → we cannot measure accuracy.**
- Phone speed/memory not verified (wasm, estimated 4–8 s).

## 2. Claude's proposals (ranked by expected gain ÷ effort)

### Step 0 — test set (blocker, needs Ihab)
10+ rimless frames on the mat, **dark zone**, each photographed twice: flash OFF and flash ON, sizes
written on the sheet (like the existing set). Also 3–4 with tinted demo lenses. Keep outside the repo.
Without this every idea below is a guess.

### P1. Use the physics of the lens edge (no new model) — high gain, low effort
A rimless lens edge is a polished or matte band ~1.5–2.5 mm thick. On the **black** zone it shows as a
thin bright ring, especially with the phone flash. Pipeline: BiRefNet gives the rough mask → search
along the normal (±2 mm band) for the bright edge ring (flash-ON minus flash-OFF if both exist) →
sub-pixel edge. Same idea as the existing `snapEdge`/DP walk, tuned for a bright thin ring on black.
smartCam can take the two shots automatically (torch toggle; easier in native code, see P7).

### P2. Geometric priors — high gain, low effort
- Left and right lenses are mirror images: fit both, mirror one onto the other, keep the edge points
  the two agree on, fill gaps (hinge clamp, nose pad, glare) from the mirror.
- Drill holes / screws: metal, high contrast, easy to find; they sit inside the lens 1.5–4 mm from the
  edge → a hard constraint ("edge must pass outside the holes, close to them").
- Sanity gate like the mat path: widths differ > 2 mm, or shape not symmetric → manual tap.

### P3. Better use of BiRefNet we already ship — medium gain, low effort
- Run it per lens on a tight crop (each lens fills the 768 input → ~2× effective resolution).
- Test-time augmentation: average the mask of the image and its horizontal flip.
- Calibrate the mask threshold (0.5 now) on the real set.

### P4. Pattern zone on the mat (mat v4, optional) — high gain, medium effort
A fine known pattern (dots/stripes) printed under the rimless area. We already rectify the mat to mm and
know the template exactly, so we can compare photo vs template: inside a lens the pattern is shifted/
scaled (even plano lenses distort near the bevel), outside it matches. The boundary of "pattern
disturbed" = lens edge. Needs a new printed sheet (keep markers/ids, add a zone).

### P5. Newer free models to evaluate offline first — gain unknown, medium effort
| Model | Why | Concern |
|---|---|---|
| SAM 3 / SAM 3.1 (Meta, open weights, text prompt e.g. "eyeglass lens") | best open segmenter now, prompt by text | ViT-H ONNX ≈ 3 GB → too big; only distilled variants (e.g. EfficientSAM3) could fit |
| EfficientSAM3 (community distillation of SAM 3, ONNX export) | SAM 3 skills, mobile size | young project, check license and quality |
| Glass/transparent segmentation (L+GNet 2026, open weights; TransCues WACV 2026) | trained for transparent objects | trained on scenes (windows, glasses), not lenses on paper; size |
| EdgeSAM | real-time SAM on phones | for tap refinement, not better on glass than SAM |
Rule: a model enters the app only if it beats the current pipeline on the real test set and fits
≤ ~150 MB and ≤ ~3 s on the S23 Ultra.

### P6. Fine-tune BiRefNet-lite on our own data — high gain, higher effort (later)
Labels: Ihab's manual corrections in the app (✏️ edit) saved locally as mask/shape pairs (never the
photo uploaded without his explicit choice), plus more realistic Blender rimless renders.
Train on a PC/Colab, export with the same DeformConv recipe.

### P7. Native inference in the Android app — speed & bigger models
ONNX Runtime Android inside the APK, using the phone GPU/NPU (Snapdragon 8 Gen 2), called from the
WebView through the existing JS bridge. Expected several times faster than wasm, lower memory, and
makes torch control for P1 easy. Cost: one APK rebuild; Ihab installs it once. Keep the wasm path as
fallback for the web version.

### Proposed order
Step 0 → P2 + P3 (cheap, measurable) → P1 → P7 → P5 evaluation → P4 / P6 if still needed.

## 3. Antigravity's review and proposals

### Review of Step 0 & P1–P7

- **Step 0 (Test set) — Agree (with small addition):** Hard blocker before any code changes. Include a mix of **polished vs matte edges**, **drill-mount vs compression/notched (no screws)**, and **plano demo lenses vs powered lenses** (thin ~1.5 mm plano demo lenses are the hardest case). Shoot at normal store distance/framing (not macro) so pixel resolution matches real use.

- **P1 (Edge physics / bright ring) — Change (split into single-shot first, defer 2-shot flash diff):**
  - **Agree on single-shot edge snap:** `ai/rimless.js` currently stops at the binary `> 0.5` mask with no sub-pixel snap. Searching ±2–3 mm along the mask normal on `R.canvas` for a **1D bright ridge** (not a step edge — both sides of a rimless edge are dark paper) is high gain, works on gallery photos too, and costs milliseconds.
  - **Disagree with 2-shot flash-ON minus flash-OFF for v1:** (a) One-handed phone movement between shots means parallax from lens elevation (~5–15 mm off the mat) shifts the edge 0.5–1.5 mm even after ArUco rectification; (b) straight-overhead flash causes harsh white specular glare on AR-free demo lenses and printed black paper; (c) doesn't help gallery photos. Test flash-ON vs flash-OFF **individually** in Step 0 first; only try 2-shot subtraction if single-shot fails.

- **P2 (Geometric priors) — Agree (defer drill-hole hard constraint):**
  - **Mirror symmetry:** Strong agree. Align the two lenses by centroid + frame tilt angle (line between centroids), mirror one onto the other, take consensus per angle to heal clamp/nose-pad/glare defects, and score shape symmetry.
  - **Sanity gate:** Strong agree and urgent. Right now `ai/rimless.js:80` accepts `a.wm / b.wm` in `0.85..1.18` (up to ~9 mm mismatch!) and line 82 silently accepts a single lens with no symmetry check. Tightening to `|wL - wR| ≤ 2.0 mm` and `|hL - hR| ≤ 2.0 mm` (mirroring our v104 win on clear frames) directly enforces honesty (`toTap` instead of wrong numbers).
  - **Drill holes / screws:** Defer as a hard constraint. Compression-mount rimless (e.g. Silhouette) have clear plastic plugs with no metal screws, and glare dots / pad arms can spoof screws. Revisit only if Step 0 shows a clear need.

- **P3 (Better use of BiRefNet) — Change (calibrate threshold yes; skip multi-pass TTA on WASM):**
  - **Threshold calibration (`0.5` → sweep on Step 0):** Agree — zero latency cost, likely fixes systematic ±1–2 mm A/B bias.
  - **Per-lens crops + H-flip TTA:** Push back on WASM. `index.html` already runs **2 passes** (full ROI + zoomed ROI). Adding per-lens (×2) + flip TTA (×2) = 4–5 passes = **20–40 s** on S23 Ultra WASM, breaking the "few seconds" goal. Also, BiRefNet is a whole-object salient model: cropping to a single bare transparent lens without bridge/temple context can make it lose the lens completely. Test single-lens crop offline on Step 0 before adopting.

- **P4 (Pattern zone on mat v4) — Disagree for now (last resort):**
  - Plano demo lenses (0.00 D, ~1.5 mm thick) have almost no optical magnification/refraction inside the lens — only tiny edge displacement, which already shows up as a bright ring on plain black. Printed dots/stripes underneath will add visual clutter that hurts BiRefNet and edge snapping, plus forces Ihab to print a new sheet. If we ever revise the mat for rimless, a **matte-black low-glare** finish matters more than a pattern.

- **P5 (Newer free models offline) — Agree (strict bar, avoid a 3rd model unless it replaces BiRefNet):**
  - Keep the hard bar (`≤ 150 MB`, `≤ 3 s` on S23 Ultra, clearly beats P1+P2+P3 on Step 0). We already ship SAM ViT-B + BiRefNet-lite; shipping a 3rd heavy model hurts phone storage/RAM. Only adopt a glass-specific model (e.g. TransCues / L+GNet) if it **replaces** BiRefNet cleanly.

- **P6 (Fine-tune BiRefNet-lite on our own data) — Agree (best long-term option if needed):**
  - Keeps zero extra app size and zero runtime changes. Use opt-in test-frame sessions collected by Ihab (stored outside repo/server, never auto-uploading customer photos).

- **P7 (Native ORT in Android APK) — Change (check WebGPU + latency first, defer APK rebuild):**
  - Before touching `android/` (which forces APK rebuild/reinstall and adds ~25–40 MB to the APK), test **WebGPU** in `ai/rimless.js:23` (`['webgpu', 'wasm']` — already used by SAM on S23 Ultra Adreno 740). Only verify whether ORT-web 1.31 WebGPU supports opset-19 `DeformConv`; if not, *then* P7 native ORT becomes high value once accuracy is proven.

### Antigravity's additional proposals (from inspecting `ai/rimless.js`)

- **A1. Fix aspect-ratio stretching in `ai/rimless.js:34` & asymmetric opening (`line 59`) — high gain, tiny fix:**
  - `segment()` currently stretches a wide ~2.5:1 frame ROI into a `768×768` square. That compresses horizontal resolution ~2.5× and makes `morph` (`rmm * sPx / Math.max(sx, sy)`) erode ~2.5× differently in X vs Y! **Letterboxing** the ROI into a square (padded with dark-zone background color) makes pixel scale isotropic (`sx === sy`) and preserves true lens shape for BiRefNet.
- **A2. Fix overly aggressive `24°` radial opening (`ai/rimless.js:92`) — medium gain, tiny fix:**
  - `win(..., 24, false)` followed by `win(..., 24, true)` slices off real sharp corners on rectangular/geometric rimless lenses (shrinking A/B). Once P2 mirror-consensus + P1 edge-snap are active, reduce this opening (e.g. `10–12°`) or use `fillDents` so sharp corners stay accurate.
- **A3. Cut WASM latency in half by skipping BiRefNet Pass 1 on the mat — high speed gain, low effort:**
  - On the mat, we already have `matFind`'s template difference (`Df`, ~50 ms). Use it to locate the rough frame box on the dark zone and run **one** zoomed BiRefNet pass instead of two (falling back to Pass 1 only if empty) → ~2× faster with zero APK changes.
- **A4. Account for lens elevation parallax:**
  - Face-down rimless lenses lifted ~4–6 mm off the mat by curvature/bridge read ~1.5–2% too large (~0.8–1.0 mm on A) at close phone distance. Measure any systematic positive A/B bias on Step 0, and encourage `2x` zoom from farther away in `smartCam` (already built into `smartCam`).

### Risks Claude missed

1. **WebView OOM risk on S23 Ultra:** `ai/rimless.js:16-23` holds a 145 MB `Uint8Array` during `InferenceSession.create()` alongside OpenCV + Three.js + WASM heap (~450–600 MB peak). Test real memory stability on S23 Ultra (especially if the user switches between regular/SAM and rimless in one session) and release the buffer immediately after session creation.
2. **Phone WASM timing is still unmeasured:** Do a 1-photo timing + memory sanity check on S23 Ultra right after Step 0 so we know the real latency budget before adding extra passes.
3. **Demo-lens stickers / printed text / AR glare:** Shop rimless frames often have demo-lens printing (`SLIM TECH`, etc.) or nose-pad arms crossing inside the lens; verify that P1's bright-ring search stays within ±2–3 mm of BiRefNet's boundary so interior glare/text cannot pull the contour inward.

### Suggested order (revised)
Step 0 (+ 1-photo S23 Ultra timing/RAM check) → **A1 + A2 + P2 (symmetry & 2 mm gate) + P3 (threshold only)** → **P1 (single-shot bright-ring snap)** + **A3 (single-pass mat crop)** → **WebGPU check / P7** if still slow → **P5 / P6** only if Step 0 accuracy is still > 1 mm (skip P4 unless proven necessary).

## 4. Claude's answer
Checked Antigravity's code claims in `ai/rimless.js`: all correct (S×S stretch in `segment()`, `rmm*sPx/max(sx,sy)` anisotropic morph, pair ratio 0.85–1.18, single-lens fallback with no check, 24° opening). I accept the review almost fully:
- **A1 letterbox — accept, first.** Pad with the dark-zone colour (or mean border colour off the mat), keep the pad offsets, crop the mask back before `lensesFromMask`. This alone may fix part of the shape error.
- **P2 gate — accept, urgent.** `|wL−wR| ≤ 2 mm`, `|hL−hR| ≤ 2 mm`, vertical offset ≤ 3 mm; single lens on the mat → `toTap` (off the mat, shape-only, keep it but warn).
- **P2 mirror consensus — accept**, after the gate.
- **P1 — accept the change:** single-shot 1D bright-ridge snap within ±2.5 mm of the mask, never inward past text/glare (search band from the mask outward first). Flash pairs only as a Step 0 comparison.
- **P3 — accept:** threshold sweep only; no extra passes on wasm. Per-lens crop is covered by A3.
- **A2 — accept**, reduce to ~10–12° once P1 is in, test corners on rectangular lenses.
- **A3 — accept** (one zoomed pass using the mat difference map). Speed is part of the goal.
- **A4 — accept as measurement:** correct only if Step 0 shows a consistent bias.
- **P4 dropped, drill holes deferred — agree.**
- **P7 — agree to check WebGPU first.** My expectation: ORT-web WebGPU has no `DeformConv` kernel, so it would fall back per node and be slow; if so, native ORT (P7) is the speed path, after accuracy is proven.
- **Risks — agree.** Add: release the 145 MB buffer after `InferenceSession.create`, and measure phone time + memory in Step 0.

## 5. Agreed plan (both agents agree — waiting for Ihab's approval)
**Phase 0 — data (Ihab):** 10+ rimless frames on the mat dark zone, flash OFF and ON, sizes written; mix of polished/matte edges, screw/compression mounts, plano demo and powered lenses; normal shop distance. Plus one timing/RAM run on the S23 Ultra.
**Phase 1 — correctness (small, one commit each, measured on Phase 0 photos):** A1 letterbox → P2 2 mm gate + single-lens rule → P3 threshold sweep → buffer release.
**Phase 2 — accuracy:** P1 bright-ridge edge snap → P2 mirror consensus → A2 smaller opening.
**Phase 3 — speed:** A3 single pass → WebGPU check → P7 native ORT only if still > 3 s.
**Phase 4 — only if still > 1 mm error:** P5 model trials offline (must replace BiRefNet, ≤150 MB, ≤3 s) or P6 fine-tune.
Same rules as always: one change at a time, all photos before/after, no photo within 1 mm gets worse, a wrong confident number → manual tap.

## 6. Phase 0 baseline (v106, 10 real rimless frames on mat v3, dark zone, 22 Dec 2026)
Photos + true sizes: `E:\PROJECTES\test-photos\rimless\` (`sizes.csv`, outside the repo). One shot each, no flash pairs.
| photo | A err | DBL err | B err |
|---|---|---|---|
| r1 | +6.5 | 0 | +0.5 |
| r2 | +7.5 | −5.5 | +2.5 |
| r3 | +9.0 | 0 | −1.5 |
| r4 | +8.0 | +2.0 | +0.5 |
| r5 | +5.0 | −4.5 | +1.5 |
| r6 | +9.0 | −6.0 | −0.5 |
| r7 | +6.0 | — (1 lens) | +1.0 |
| r8 | +3.5 | −6.0 | −0.5 |
| r9 | +3.0 | −5.5 | +1.5 |
| r10 | +2.5 | — (1 lens) | +2.0 |
MAE: **A 6.0 mm**, B 1.2 mm, DBL 3.7 mm (8 photos). 2/10 found only one lens.
**Reading:** B is close; A is always too big and DBL too small → the lens outline leaks sideways (nasal pads / pad arms / endpiece clamps are merged into the lens), not up/down. This matches A1 (horizontal stretch) and the weak pair gate. Phase 1 should be judged first on A and DBL.

## 7. Phase 1 results (22 Dec 2026, measured on the same 10 rimless photos)

Note on baseline DBL: in baseline `r1` and `r3`, `res.gap` was `≤ 10 mm` so `applyLensOutline` did not set `state.DBL` (the `0.0` error was just `DEFAULTS.DBL = 18`). True baseline rimless DBL MAE on the 6 photos where rimless actually measured DBL (`r2, r4, r5, r6, r8, r9`) was **5.25 mm**; `r7` fell back to `tryAI` (`A -2.0 / B 0.0 / DBL +1.0` in 48 s).

| photo | GT (`A/B/DBL`) | BASE (`dA/dB/dDBL`) | 1.1 A1 letterbox | 1.2 A1+P2 (not shipped) | 1.3 A1 + thr 0.75 (v107) |
|---|---|---|---|---|---|
| r1 | 54/41/18 | +8.0 / -2.0 / — (def 18) | +2.0 / +1.0 / -6.0 | +4.5 / +1.0 / -5.5 | **+2.0 / +1.0 / -5.5** |
| r2 | 54/29/18 | +8.0 / +2.5 / -5.5 | +3.5 / +2.5 / -5.0 | +4.0 / +2.5 / -5.5 | **+3.0 / +2.5 / -5.0** |
| r3 | 53/40/18 | +9.0 / -1.5 / — (def 18) | +4.5 / +0.0 / -5.0 | toTap | **+4.5 / +0.0 / -4.5** |
| r4 | 54/38/16 | +3.5 / +2.0 / -4.0 | +2.5 / +1.0 / -4.0 | +2.5 / +1.0 / -4.0 | **+2.5 / +0.5 / -4.0** |
| r5 | 51/38/18 | +5.0 / +1.5 / -4.5 | +2.5 / +0.5 / -3.0 | -0.5 / -1.0 / +4.0 (ai) | **+2.5 / +0.5 / -2.5** |
| r6 | 50/38/18 | +8.5 / -0.5 / -6.0 | +4.0 / +1.0 / -3.0 | +4.0 / +1.0 / -3.0 | **+4.0 / +1.0 / -3.0** |
| r7 | 48/43/18 | -2.0 / +0.0 / +1.0 (ai) | +4.0 / +3.0 / — | -2.0 / +0.0 / +1.0 (ai) | +4.0 / +3.0 / — |
| r8 | 50/36/18 | +3.5 / -0.5 / -6.0 | +1.0 / +1.0 / -2.0 | +3.0 / +1.0 / -1.5 | **+1.0 / +0.5 / -1.5** |
| r9 | 50/31/18 | +3.0 / +1.5 / -5.5 | +2.5 / +1.0 / -4.5 | -11.1 / -0.4 / — (tracer) | **+2.0 / +1.0 / -4.0** |
| r10 | 50/40/18 | +2.5 / +1.5 / — | +0.5 / +1.0 / — | -3.0 / -1.0 / +2.5 (ai) | **+0.5 / +1.0 / —** |

### Step-by-step summary
- **1.1 A1 letterbox (shipped in v107):** Cut **A MAE in half** (`5.30 → 2.70 mm`, vs Phase 0 `6.0 mm`), **B MAE `1.35 → 1.20 mm`** (8/10 ≤ 1 mm, up from 3/10), and fixed the temporal hinge/endpiece leak completely in overlays.
- **1.2 P2 2 mm gate + single-lens rule (reverted — blocked by 2 `index.html` interactions):**
  1. When Pass 2 rejected an asymmetric pair at `f = 1.6`, `lensesFromMask` escalated to `f = 3.6` (`grow` dilated by 19 px, merging the nose pad back in → `r8` jumped `+1.0 → +3.0`), or `index.html:2789` kept coarser Pass 1 (`r1` jumped `+2.0 → +4.5`).
  2. When `ai/rimless.js` returned `null`, `index.html:2799` fell through to classic `tracer` / `tryAI` instead of `toTap` — causing `r9` to emit a garbage `A = 38.9 (-11.1 mm)` from weak single-lens `tracer` and adding 45 s latency on `r5, r7, r10`.
  - **Fix needed for P2 (requires 2 lines in `index.html`):** on `state.frame === 'rimless'` on the mat, do not keep Pass 1 if Pass 2 ran and rejected, and go straight to `toTap()` when BiRefNet rejects instead of falling through to classic `tracer`/`tryAI`.
- **1.3 P3 threshold sweep (shipped `0.75` in v107):**
  - `0.50`: A `2.70`, B `1.20`, DBL `4.06`
  - **`0.75`**: **A `2.60`, B `1.10` (8/10 ≤ 1 mm), DBL `3.75`** (3.33 mm on the 6 baseline-measured photos vs 5.25 mm before; **0 regressions vs A1**).
  - `0.90`: A `2.30`, DBL `3.75`, but fractured `r7` (`B -11.5`) → rejected.
- **v107 impact on the 24 non-rimless photos:** zero (`ai/rimless.js` is only imported when `state.frame === 'rimless'`).

### Next proposal for Claude (since A MAE = 2.60 mm > 2 mm, DBL MAE = 3.75 mm)
Visual inspection of the `rim_a1` overlays (`r1`, `r8`, etc.) shows A1 already fixed the **temporal (hinge)** side. Almost the entire remaining error (+2–4 mm on `A`, −2.5 to −5.5 mm on `DBL`) comes from **one single artifact**: the **silicone nose pad** on the upper-nasal side (`~135–180°` on right lens, `~0–45°` on left lens), which BiRefNet merges into the lens mask while the real bare glass edge sits as a **razor-sharp bright thin line 2–5 mm inside the nose pad** (separated by dark mat paper/shadow).

**Single proposed fix (P1 single-shot bright-ridge snap inside `ai/rimless.js`, zero `index.html` changes):**
- In `segment()`, save a lightweight grayscale copy of the letterboxed `S × S` input (`mask._gray = Uint8Array(S*S)`).
- In `lensesAt()`, after getting the rough BiRefNet outline `rad[a]`, search **inward** along each ray in a narrow band (`[rad[a] - 6 mm .. rad[a] + 1 mm]`, with DP smoothness across angles like `rimDP`) for the **thin bright glass-edge ridge** (bright line flanked by darker glass inside and darker mat/shadow gap outside) so the nasal contour snaps onto the true glass edge instead of wrapping around the nose pad.
- Waiting for Claude's approval before implementing (and whether we should also include the 2-line `index.html` `toTap` fix for P2).

## 8. Phase 1.5 / Phase 2 results: P2 strict gate + P1 bright-ridge snap (22 Dec 2026, v108)

Implemented in strict order as approved by Claude, measured on the same 10 rimless photos (`r1..r10`, dark zone, mat v3):

1. **Step 1 — P2 (`ai/rimless.js` + 4 lines strictly inside `if (state.frame === 'rimless')` in `index.html`):**
   - Single lens on the mat (`!pair && opts.mat`) → `null`.
   - Pair symmetry gate on the mat: `|wL − wR| > 2.0 mm || |hL − hR| > 2.0 mm || |cyL − cyR| > 3.0 mm` → returns `{ bad: true }` so `lensesFromMask` stops immediately instead of escalating opening radius `1.6 → 3.6`.
   - In `index.html` (`state.frame === 'rimless'` only): Pass 1 runs un-gated to find the tight crop `r2`; Pass 2 runs with `{ mat: !!R.mat }` and does not fall back to Pass 1 if rejected; if `!ok && R.mat`, goes straight to `aiTapMode()` (`toTap`) without touching classic `tracer`/`tryAI`.
   - **Result of P2 alone (not pushed standalone):** `ok = 3/10`, `toTap = 7/10` (`r1, r2, r5, r7, r8, r9, r10` rejected because BiRefNet's raw masks still had asymmetric nose-pad leaks > 2 mm on 5 frames). Only `r3, r4, r6` passed (`A MAE 3.67`, `B 0.50`, `DBL 3.83`).
2. **Step 2 — P1 bright-ridge snap (`snapRidge` in `ai/rimless.js`, shipped together with P2 as v108):**
   - `segment()` caches the letterboxed grayscale (`mask._gray`).
   - `lensesAt()` runs a 360° circular DP (`snapRidge`, `dr = 0.25 mm`, search `[-7.0..+1.0 mm]` weighted by `side = |cos θ|`) to snap BiRefNet's rough outline onto the thin bright glass edge.
   - Glare filter ignores saturated ceiling-lamp dots / metal glints (`gray > 195` → 0 reward so the DP glides smoothly across them) and caps `ridge` at `30`.
   - DP transitions optimize **actual radius smoothness** (`kCenter` follows `r0[a] − r0[a−1]`) rather than offset smoothness, so the snapped curve does not copy sharp kinks from BiRefNet's mask.

### Per-photo results (all 10 rimless photos, `A / B / DBL` in mm)

| photo | GT (`A/B/DBL`) | v107 GOT (`ERR`) | Step 1: P2 only GOT (`ERR`) | Step 2: P2+P1 v108 GOT (`ERR`) |
|---|---|---|---|---|
| r1 | 54 / 41 / 18 | 56 / 42 / 12.5 (`+2.0 / +1.0 / -5.5`) | toTap | **56 / 42 / 13.5 (`+2.0 / +1.0 / -4.5`)** |
| r2 | 54 / 29 / 18 | 57 / 31.5 / 13 (`+3.0 / +2.5 / -5.0`) | toTap | **56 / 30.5 / 17 (`+2.0 / +1.5 / -1.0`)** |
| r3 | 53 / 40 / 18 | 57.5 / 40 / 13.5 (`+4.5 / 0.0 / -4.5`) | 57.5 / 40 / 13.5 (`+4.5 / 0.0 / -4.5`) | **55 / 40.5 / 15.5 (`+2.0 / +0.5 / -2.5`)** |
| r4 | 54 / 38 / 16 | 56.5 / 38.5 / 12 (`+2.5 / +0.5 / -4.0`) | 56.5 / 38.5 / 12 (`+2.5 / +0.5 / -4.0`) | **53 / 39 / 14.5 (`-1.0 / +1.0 / -1.5`)** |
| r5 | 51 / 38 / 18 | 53.5 / 38.5 / 15.5 (`+2.5 / +0.5 / -2.5`) | toTap | **toTap** (asymmetric > 2 mm) |
| r6 | 50 / 38 / 18 | 54 / 39 / 15 (`+4.0 / +1.0 / -3.0`) | 54 / 39 / 15 (`+4.0 / +1.0 / -3.0`) | **53.5 / 38 / 18.5 (`+3.5 / 0.0 / +0.5`)** |
| r7 | 48 / 43 / 18 | 52 / 46 / — (`+4.0 / +3.0 / 1 lens`) | toTap | **toTap** (1 lens) |
| r8 | 50 / 36 / 18 | 51 / 36.5 / 16.5 (`+1.0 / +0.5 / -1.5`) | toTap | **49.5 / 36 / 19.5 (`-0.5 / 0.0 / +1.5`)** |
| r9 | 50 / 31 / 18 | 52 / 32 / 14 (`+2.0 / +1.0 / -4.0`) | toTap | **toTap** (asymmetric > 2 mm) |
| r10 | 50 / 40 / 18 | 50.5 / 41 / — (`+0.5 / +1.0 / 1 lens`) | toTap | **toTap** (1 lens) |

### Summary (v107 → v108)
- **Auto / Manual:** `10/10` (with 2 single-lens fakes) → **`6/10` auto, `4/10` honest `toTap`** (`r7, r10` single-lens + `r5, r9` asymmetric > 2 mm).
- **A MAE:** `2.60 mm` (Claude's v107 run `3.20 mm`) → **`1.83 mm`** (`2/6 ≤ 1 mm`: `r4 -1.0`, `r8 -0.5`; `r1, r2, r3` all at `+2.0`).
- **B MAE:** `1.10 mm` → **`0.67 mm`** (`5/6 ≤ 1 mm`, max `1.5 mm` on `r2`).
- **DBL MAE:** `3.75 mm` → **`1.92 mm`** (nearly cut in half; `r2 -1.0`, `r6 +0.5`, `r4 -1.5`, `r8 +1.5`).
- **Regressions on `≤ 1 mm` photos:** **0** (excluding `r10` single-lens intentionally sent to `toTap` by P2; `r8` improved in `A` `+1.0 → -0.5` and `B` `+0.5 → 0.0`, equal in `DBL` `1.5`, with a completely smooth glare-free overlay).
- **Impact on the 24 non-rimless photos:** zero (`index.html` diff is strictly 4 lines inside `if (state.frame === 'rimless')`).

### Remaining visual observation (for Phase 2 next step)
- Overlays (`r1, r2, r3, r4, r6, r8`) confirm the top, bottom, temporal, and glare regions are now clean and smooth (`r8` has zero dents).
- The remaining `+2 mm` on `A` / `−2.5..−4.5 mm` on `DBL` in `r1, r2, r3` (and `+3.5` on `r6` where the black temple touches the right edge) happens because the opaque black nose-pad arm and its shadow directly cover the nasal glass rim at `~150°–185°`, so there is no bright glass line right behind the pad for a purely pixel-based ridge detector; meanwhile the silicone pad's outer rim still produces a bright edge. Adding an inward nasal bonus was tested (`rim_s2_p1b`: `A 1.50 / B 0.50 / DBL 1.58`) and rejected because it bit inward around bridge screws on `r4, r5, r8`. Cutting the silicone pad cleanly will likely need a **shape/convexity prior** (or bridging the `~140°–195°` nasal notch where the contour goes concave above the nose pad) rather than pixel ridge alone.

## 9. Shape fidelity, Web Worker, Rimless 3D lock & Auto-Rimless (22 Dec 2026, v109)

Following Ihab's new #1 priority (**shape fidelity first**, judged visually on overlay images saved outside the repo in `E:\PROJECTES\test-photos\rimless\overlay\{before,after,after2}\`):

1. **Shape (`ai/rimless.js`):**
   - **Selective dent filling (`fillRealDents`):** uses the convex hull **only** to bridge genuine inward dents (`gap ≥ 2.0 mm`, up to `16 mm`, such as nose-pad notches or crossing temples), preserving the true curved glass edge everywhere else (fixed the polygonal straight-chord artifact that full convex hull produced on `r7`).
   - **Fourier descriptor smoothing (`fourierSmooth`, `K = 12` harmonics, cosine taper `6..12`, 360 arc-length-uniform points):** eliminates polygon facets and kinks while preserving ovals (`r1, r3, r7, r8`), rounded rectangles (`r2, r4, r5, r6, r9`), and geometric bevels (`r10`).
   - **Cleaner-lens picker + mirror:** scores `L` and `R` by pre-hull dent depth + width excess and picks the cleaner lens (automatically mirrored by `applyLensOutline` when left lens wins).
   - **Pass 2 crop fix (`index.html`):** uses `maskBox` (full frame) instead of 1-lens bbox when Pass 1 only finds 1 lens, recovering `r7` and `r10`.
2. **Zero UI freeze (`ai/rimless-worker.js`, `sw.js`, `index.html`):**
   - BiRefNet download, session compile, and inference now run inside a module **Web Worker** (`4` WASM threads via `COOP/COEP` on worker responses in `sw.js`) with Transferable buffers and automatic main-thread fallback.
   - Live `#rimBar` progress bar under `#shNote`; skips unused `matFind`/`findFrames` when user is already in `Rimless` mode on the mat.
3. **3D Rimless lock (`index.html`):**
   - On rimless success, enforces `state.frame = 'rimless'`, `customRim = null`, and skips `measureRim` so the 3D view & tile always render as `Rimless` (never `Plastic`).
4. **Auto-Rimless detection on the mat (`index.html`):**
   - When `state.frame !== 'rimless'` (default `Plastic`), triggers BiRefNet automatically if `!frames.some(f => f.paired)` AND `mf.mDark ∈ (250..1800]` AND `mf.mLight < 1500` AND mean median rim `≤ 1.60 mm`. If BiRefNet succeeds → switches 3D to `Rimless`; if it fails → falls back cleanly to normal flow.

### Per-photo results (v109, run in default `Plastic` mode without tapping Rimless)

| photo | GT (`A/B/DBL`) | v108 (`ERR`) | v109 GOT (`ERR`) | 3D / Worker |
|---|---|---|---|---|
| r1 | 54 / 41 / 18 | `+2.0 / +1.0 / -4.5` | **56 / 40.5 / 16 (`+2.0 / -0.5 / -2.0`)** | `Rimless 56□16` · 4T |
| r2 | 54 / 29 / 18 | `+2.0 / +1.5 / -1.0` | **54.5 / 29.5 / 18 (`+0.5 / +0.5 / 0.0`)** | `Rimless 54.5□18` · 4T |
| r3 | 53 / 40 / 18 | `+2.0 / +0.5 / -2.5` | **55 / 39 / 16.5 (`+2.0 / -1.0 / -1.5`)** | `Rimless 55□16.5` · 4T |
| r4 | 54 / 38 / 16 | `-1.0 / +1.0 / -1.5` | **53.5 / 38 / 14.5 (`-0.5 / 0.0 / -1.5`)** | `Rimless 53.5□14.5` · 4T |
| r5 | 51 / 38 / 18 | `toTap` | **52.5 / 37 / 20 (`+1.5 / -1.0 / +2.0`)** | `Rimless 52.5□20` · 4T |
| r6 | 50 / 38 / 18 | `+3.5 / 0.0 / +0.5` | **53 / 37.5 / 19 (`+3.0 / -0.5 / +1.0`)** | `Rimless 53□19` · 4T |
| r7 | 48 / 43 / 18 | `toTap` | **51 / 45 / — (`+3.0 / +2.0 / 1 lens`)** | `Rimless 51□18` · 4T |
| r8 | 50 / 36 / 18 | `-0.5 / 0.0 / +1.5` | **50 / 35.5 / 21 (`0.0 / -0.5 / +3.0`)** | `Rimless 50□21` · 4T |
| r9 | 50 / 31 / 18 | `toTap` | **49 / 32 / — (`-1.0 / +1.0 / 1 lens`)** | `Rimless 49□18` · 4T |
| r10 | 50 / 40 / 18 | `toTap` | **48 / 41 / — (`-2.0 / +1.0 / 1 lens`)** | `Rimless 48□18` · 4T |

### Summary (v108 → v109)
- **Rimless auto-detection:** **10/10** auto (`0 toTap`) even from default `Plastic` mode; all 10 overlays smooth and notch-free (`after2`), 3D locked to `Rimless`, Web Worker 4T + `#rimBar` verified.
- **Rimless MAE:** **A `1.55 mm`** (`4/10 ≤ 1 mm`), **B `0.80 mm`** (`9/10 ≤ 1 mm`), **DBL `1.57 mm`** (`7` paired photos).
- **24 regular photos verification:** **0/24 diffs vs v106** (`20/24` auto, `4 toTap`, **MAE A `0.71` / B `0.52` / DBL `0.62` mm**, `0/24` false positives on `autoRimless`).

## 10. Nasal Occlusion Reconstruction, Mount-Pin Constraint & Smooth 3D Mesh (22 Dec 2026, v110)

Triggered by Ihab's S23 Ultra phone test on a new photo `r11.jpg` (GT `50 / 36 / 18`, rounded rectangle): on v109 the phone gave `Rimless 48.5□21` (desktop `48 / 35.5 / 21.5`), cutting ~1.5 mm inward on the nasal edge due to dark pad arms/nose pads/bridge screws, and leaving a slight corner kink on the 3D rimless lens.

### Changes (`ai/rimless.js`, `index.html`)
1. **Nasal occlusion detection + smooth outward superellipse reconstruction (`repairNasalOcclusion`):**
   - Detects occluded nasal angles (dark metal pad arm / bridge shadow / bright silicone pad / inward snap pull) and fits a smooth superellipse to the unoccluded boundary (top, bottom, temporal, nasal shoulders), blended cleanly with chord convexity so reconstructed arcs curve smoothly outward.
   - **Clean-edge guard:** skips repair completely when `maxInPull < 1.5 mm && nasalDent < 1.4 mm`, protecting clean nasal edges like `r9`.
   - **Physical bridge drill-mount pin constraint (`pinX`):** locates the bridge screw (`1.2–5.5 mm` inside `min(r0, sm + 2.5 mm)` near bridge height), caps outward reconstruction at `pinX + 3.0 mm` (preventing overshoot onto pad arms), and guards against inward cuts below `pinX + 1.0 mm` strictly at bridge height (`|ux| > 0.93 && sin(ta) <= 0.15`).
   - **Symmetry fusion:** blends occluded nasal angles toward the cleaner mirrored opposite lens.
2. **Temporal lug guard & smoother contour (`snapRidge`, `fourierSmooth`):**
   - Ignores dark metal (`< bgMed - 26`) & glare (`> 195`) in `snapRidge`; tightens temporal inward search to `minOff = -(0.9 + 0.8 * side^2)` (`-1.7 mm` max) so `snapRidge` trims temple endpieces without biting into inner silver drill-mount lugs.
   - `fourierSmooth(360, K=10, kTaper=4)` eliminates narrow temporal pin waves before 2D overlay and 3D transfer.
3. **3D spline precision (`index.html` `spline()`):**
   - Verified full contour path (`360 → 180` custom points → `buildCap` 5041 verts, `buildSweep` 360 verts = `180` edge points) and added `curve.arcLengthDivisions = Math.max(200, V.length * 4)` for accurate arc-length spacing. Measured 3D edge mesh in Chrome: `r11` = `180` pts, max turn angle `5.0°`; `r7` = `180` pts, max turn angle `4.0°`.

### Per-photo results (all 11 rimless photos, default `Plastic` mode, overlays in `overlay/after4/`)

| photo | GT (`A / B / DBL`) | v109 GOT (`ERR`) | v110 GOT (`ERR`) | 3D |
|---|---|---|---|---|
| r1 | 54 / 41 / 18 | 56 / 40.5 / 16 (`+2.0 / -0.5 / -2.0`) | **54.5 / 42 / 16 (`+0.5 / +1.0 / -2.0`)** | `Rimless 54.5□16` |
| r2 | 54 / 29 / 18 | 54.5 / 29.5 / 18 (`+0.5 / +0.5 / 0.0`) | **56 / 31 / 17.5 (`+2.0 / +2.0 / -0.5`)** | `Rimless 56□17.5` |
| r3 | 53 / 40 / 18 | 55 / 39 / 16.5 (`+2.0 / -1.0 / -1.5`) | **54 / 40.5 / 16.5 (`+1.0 / +0.5 / -1.5`)** | `Rimless 54□16.5` |
| r4 | 54 / 38 / 16 | 53.5 / 38 / 14.5 (`-0.5 / 0.0 / -1.5`) | **52.5 / 38.5 / 15.5 (`-1.5 / +0.5 / -0.5`)** | `Rimless 52.5□15.5` |
| r5 | 51 / 38 / 18 | 52.5 / 37 / 20 (`+1.5 / -1.0 / +2.0`) | **53.5 / 39 / 19 (`+2.5 / +1.0 / +1.0`)** | `Rimless 53.5□19` |
| r6 | 50 / 38 / 18 | 53 / 37.5 / 19 (`+3.0 / -0.5 / +1.0`) | **51.5 / 39.5 / 20.5 (`+1.5 / +1.5 / +2.5`)** | `Rimless 51.5□20.5` |
| r7 | 48 / 43 / 18 | 51 / 45 / — (`+3.0 / +2.0 / 1 lens`) | **51.5 / 45 / — (`+3.5 / +2.0 / 1 lens`)** | `Rimless 51.5□18` (180 pts, 4.0°) |
| r8 | 50 / 36 / 18 | 50 / 35.5 / 21 (`0.0 / -0.5 / +3.0`) | **49 / 36.5 / 19.5 (`-1.0 / +0.5 / +1.5`)** | `Rimless 49□19.5` |
| r9 | 50 / 31 / 18 | 49 / 32 / — (`-1.0 / +1.0 / 1 lens`) | **49.5 / 32 / — (`-0.5 / +1.0 / 1 lens`)** | `Rimless 49.5□18` |
| r10 | 50 / 40 / 18 | 48 / 41 / — (`-2.0 / +1.0 / 1 lens`) | **49.5 / 41.5 / — (`-0.5 / +1.5 / 1 lens`)** | `Rimless 49.5□18` |
| **r11** | **50 / 36 / 18** | 48 / 35.5 / 21.5 (`-2.0 / -0.5 / +3.5`) | **49.5 / 36.5 / 18 (`-0.5 / +0.5 / 0.0`)** | **`Rimless 49.5□18` (180 pts, 5.0°)** |

### Summary (v109 → v110)
- **Rimless MAE (11 photos):** **A `1.59 → 1.36 mm`** (`4/11 → 6/11 ≤ 1 mm`), **DBL `1.81 → 1.19 mm`** (`1/8 → 4/8 ≤ 1 mm`), **B `0.77 → 1.09 mm`** (`9/11 → 7/11 ≤ 1 mm`). Auto-detection: **11/11** (`0 toTap`).
- **24 regular photos verification (`after_v110.json` vs `after_v109.json`):** **`DIFFS = 0`** (100% identical across all 24 photos).
- **Next follow-up:** investigate why **B MAE rose from `0.77` to `1.09 mm`** (`+0.5..+1.5 mm` taller across several lenses) and restore `B MAE ≤ 0.8 mm` while keeping v110's nasal/shape accuracy.

## 11. Shape fidelity — 2D-to-3D skew diagnosis & joint plan (22 Dec 2026, discussion before code)

Triggered by Ihab's phone test screenshot `E:\PROJECTES\test-photos\rimless\r12_phone_v110.jpg` (v110): the green 2D overlay on the photo looks like a clean rounded rectangle, yet the 3D lenses look noticeably tilted/sheared (parallelogram-like) and don't immediately read as the same glasses.

### A. What is ACTUALLY causing the skew in `r12_phone_v110.jpg` (verified in code)

1. **Primary cause — no frame-axis de-rotation (`ai/rimless.js` & `index.html:2615-2648`), amplified 3× in 3D:**
   - In `r12_phone_v110.jpg`, the glasses sit **~6–7° tilted clockwise** relative to the mat ruler. `rectifyMat` (`ai/card-measure.js:214-226`) straightens the **mat sheet**, not the crooked glasses on it.
   - Neither `rimless.js` nor `applyLensOutline` rotates the contour to the frame's horizontal axis — you can already see the ~7° tilt inside the small green shape button under `لمس`.
   - **Why it turns into a dramatic parallelogram in 3D:**
     1. **Mirroring doubles the tilt into a V-shape (`\  /`):** `buildEye` mirrors the single 7°-tilted lens onto `R` (`sgnT = -1`) and `L` (`sgnT = +1`), creating a **~14° opposing tilt** between the two eyes.
     2. **Non-uniform `(sx, sy)` scaling shears a rotated rectangle:** `makeContour` (`index.html:741-746`) rescales `pts` independently to `2a / (x1 - x0)` and `2b / (y1 - y0)` after `state.A` / `state.B` snapping. Scaling a rotated rectangle non-uniformly along X and Y is mathematically a **shear**, turning 90° corners into oblique parallelogram corners.
     3. **Bonus connection to `B MAE`:** a `50 × 31 mm` rectangle rotated by `7°` inflates its axis-aligned height `y1 - y0` by several mm — de-rotating *before* computing `A`, `B`, and `DBL` will also directly help `B` accuracy on any slightly crooked mat photo.

2. **Secondary visual cause — default 3D camera (`VIEWS.iso`), NOT `wrap`/`panto`:**
   - Verified in `index.html:484`: **`DEFAULTS.wrap = 0` and `DEFAULTS.panto = 0`** already. Neither wrap nor pantoscopic tilt is causing the skew in `r12_phone_v110.jpg`.
   - However, `index.html:4087` opens in `VIEWS.iso = (0.62, 0.32, 0.72)` (**~41° horizontal azimuth + ~19° elevation**) with `PerspectiveCamera(36)` aimed at `TARGET = (0, -2, -30)` (30 mm *behind* the lenses). Strong perspective foreshortening from `41°/19°` visibly skews the farther lens (screen-left in `r12_phone_v110.jpg`) into a trapezoid and exaggerates the 7° contour tilt.

3. **Additional subtle causes spotted in the code:**
   - **Hardcoded `< 0.45` mirror threshold (`index.html:2621`):** `const mirror = (x0 + x1) / 2 / W < 0.45`. On `r12` it happened to be `true`, so nasal/temporal stayed right, but if a single detected lens sits slightly right of center (`0.45–0.50`), `mirror` flips to `false` and swaps nasal ↔ temporal. Should use the actual nasal side (or mat centerline `0.50`), passed explicitly from `rimless` / `mat`.
   - **Rimless temple/bridge anchor height (`index.html:1053-1060`):** `iHinge` is hardcoded to `0.85·x + 0.5·y` (upper temporal corner), placing rimless temples at the very top corner even when the real photographed rimless frame has mid-height mounts (visible in `r12_phone_v110.jpg`).
   - **Stale `DBL` on single-lens reads:** in `r12_phone_v110.jpg` the tile shows `Rimless 49□21` (left over from an earlier photo) even though the bridge wasn't measured — resetting unmeasured `DBL` to a neutral `18` (or keeping it clean) avoids distorted 3D proportions.

### B. Antigravity's response to Claude's 4 points

| # | Claude's point | Verdict | Notes & refinements |
|---|---|---|---|
| 1 | De-rotate contour to horizontal frame axis (pin-to-pin or lens-center line) and compute boxing after rotation | **✅ Strongly agree (Root Cause #1)** | **2 lenses (8/11 photos):** line between the two lens centers `(R.cx - L.cx, R.cy - L.cy)` is exact (`±0.3°`). **1 lens (`r7, r9, r10, r12`):** caution with nasal-pin-to-temporal-pin on a single lens — on many rimless frames the temporal mount sits `1–4 mm` higher/lower than the nasal bridge mount (`~2–4°` false tilt). Better hierarchy for 1 lens: **(a)** if both nasal bridge screws / bridge arch are visible in the raw mask (true in `r7, r9, r10, r12`), connect the two nasal bridge mounts (always truly horizontal); **(b)** fallback to `minAreaRect` / top-bottom edge tangent angle for non-circular lenses (`A/B ≥ 1.15`, clamped to `|θ| ≤ 12°`); **(c)** never blindly PCA-rotate nearly round lenses (`A/B < 1.15` like `r7`). Apply de-rotation *before* computing `A`, `B`, `DBL`, and `customPts`. |
| 2 | Verify contour is in true mm after homography (not skewed pixels) | **✅ Agree — audited & mostly clean** | `rectifyMat` (`card-measure.js:214`) outputs isotropic `s` px/mm across the A4 mat (`297 × 210 mm`), `sc` preserves aspect (`kk`), and `rimless.js` uses letterbox padding (`sx === sy`). Two items to still verify/fix: **(a)** fix `mirror < 0.45` (`index.html:2621`) so nasal/temporal never flips on off-center single lenses; **(b)** log `M.ids.length` & `R.err` in tests to flag weak 2-marker homographies. |
| 3 | 3D wrap + panto + default camera angle distort the shape | **🟡 Partially agree (code correction)** | `wrap` and `panto` are **already `0°`** in `DEFAULTS` (`index.html:484`), so they didn't cause the `r12` skew. **Fully agree on the camera:** `VIEWS.iso` (`41°` side, `19°` top) strongly foreshortens the lens shape. **Proposal:** right after photo trace succeeds, transition to `front` (or a gentle ~`10°` hero view with `TARGET` closer to `Z = -10`) so the customer immediately sees their exact lens shape; also lower rimless `iHinge` toward mid-height (`y ≈ 0.1–0.2·b`, or measured from the photo's temporal mount!) so rimless 3D hardware matches real rimless glasses. |
| 4 | Objective shape test: ortho front 3D silhouette vs de-rotated photo contour (`IoU ≥ 0.95`, `Hausdorff ≤ 1 mm`) + side-by-side contact sheet | **✅ Agree 100%** | Build a scratch verification harness (`bench_shape.py`) on all 11+ rimless photos (plus `r12.jpg` if Ihab shares the raw photo): **(a)** compare de-rotated photo contour (`mm`) against the orthographic front 3D lens mesh silhouette (`IoU` + `Hausdorff mm` + residual tilt `|θ|`); **(b)** generate a side-by-side visual contact sheet (`rectified photo + green overlay | 3D orthographic front | 3D default view`) in `E:\PROJECTES\test-photos\rimless\overlay\`. |

### C. Proposed execution order (once Claude & Ihab approve)
1. **Step 1 (Measurement first, zero app changes):** Build the objective shape harness (Point 4: `IoU`, `Hausdorff`, tilt angle `θ`, and side-by-side photo/3D contact sheet) on v110 across all 11 rimless photos (+ `r12.jpg` if available) to establish the exact baseline.
2. **Step 2 (Frame-axis de-rotation + pre-boxing + `mirror` fix):** De-rotate lenses to the frame horizontal axis before boxing (`A, B, DBL`) and `applyLensOutline`, pass `mirror` explicitly, and verify on the shape harness + 11 rimless photos (checking whether `B MAE` also improves!) + 24 regular photos (`DIFFS=0`).
3. **Step 3 (3D presentation polish):** Gentle post-photo camera view (front / near-front hero angle) + realistic rimless hinge/bridge mount height + clean unmeasured `DBL` handling, verified visually on the side-by-side contact sheet.

### D. Implemented results (v111 — verified on all 11 rimless + 24 regular photos)
- **Key discovery from side-by-side contact sheets (`overlay/fidelity/before_sheet.jpg`):** all 11 rimless mat photos (`r1..r11`) were placed face-down **upside-down** (bridge toward bottom, temples & nose pads pointing up toward the top ruler — demo text `SPECTUS` and `Sample Not for Sale` upside down), so v110 rendered all 11 rimless frames upside-down in 3D.
- **Changes implemented (`ai/rimless.js`, `index.html`):**
  1. `detectUpsideDown` using bridge-wire strip relative to its own mat-background median (`stripMed`, immune to dark tinted lenses like `r10` and white price tags on temples like `r7/r10`) + silicone nose pad relative to bridge → **11/11** upright `flipY`.
  2. Frame-axis de-rotation (`rot`): 2-lens centroid line (relaxing paired `|Δcy|` to `10 mm` so tilted frames like `r9` pair cleanly!) and single-lens `minAreaRect` for elongated non-round shapes (`asp ≥ 1.22, fill ≥ 0.78, |θ| ≤ 12°`), applied **before** boxing (`A, B, DBL`) and `customPts`.
  3. Explicit nasal `mirror` detection (`detectSingleNasal`: mat `0.50` centerline when `> 12 mm` off-center + pad/bridge cues with white price-tag penalty `> 195`).
  4. 3D polish: `VIEWS.iso = (0.24, 0.11, 0.96)`, `TARGET = (0, -2, -20)`, realistic rimless mount heights (`iHinge 0.12·b`, `iBridge 0.16·b`, `iPad 0.0`), and resetting stale `state.DBL` to `18` on 1-lens reads.
- **Objective shape fidelity & size summary (`before` v110 → `after` v111):**
  - **2D→3D Ortho Silhouette vs De-rotated Photo Contour:** mean **`IoU = 0.995`** (`11/11 ≥ 0.990`), mean **`Hausdorff = 0.08 mm`** (`11/11 ≤ 0.15 mm`).
  - **`r9` (`r12_phone_v110`):** `49.5×32□—` (`+5.3°` tilted upside-down, `IoU_lvl 0.941`, `H_lvl 1.66 mm`) → **`50.5×31□19`** (`-0.1°` dead level, upright, **`IoU_lvl = 0.993`**, **`H_lvl = 0.13 mm`**, both lenses paired!).
  - **Rimless sizes (11 photos):** `A MAE 1.36`, `B MAE 1.09 → 1.00 mm`, `DBL MAE 1.19 → 1.17 mm` (`9/11` paired).
  - **24 regular photos (`after_fidelity.json` vs `after_v110.json`):** **`DIFFS = 0`**, `test_ui.py` `ERRORS: []`.

## 12. Tablet Backlight mode — ground truth & next step (Claude, 23 Dec 2026)

**Context.** Ihab photographs the frame lying front-face-down on an iPad that shows
`test-photos/tablet/backlight-pad.pdf` (white 100 %, mm rulers, 4 L-corner marks).
The lens edge shows as a thin dark line all the way round. Antigravity's prototype
(`proto_tablet.py`, kept outside the repo) finds the 4 L-corners → homography,
traces the dark ridge, removes the gold metal/pads, fuses both lenses by mirror
symmetry and keeps sharp corners (7-corner master). Shape by eye: excellent.

**Ground truth (measured by Ihab with a ruler, 23 Dec):** A = 50.0, B = 39.5–40, DBL = 18.0.

**Prototype ratios (t1_white.jpg):** on the PDF ruler the lens is 104 × 80 and the
bridge 36 units → B/A = 0.769, DBL/A = 0.346. With the true sizes the scale is
2.00 for B (80/40) and DBL (36/18) but **2.08 for A (104/50)**.
→ B and DBL are right; **A is ~4 % (~2 mm) too wide, horizontally only.**

**Hypotheses to test (in this order):**
1. *Edge band taken on the wrong side.* Zoom on t1_white shows a double dark line
   + a light ghost band on the nasal side (bevel / edge thickness seen through
   the lens), and a single thin line on the temporal side. If the contour takes
   the outer line of the nasal band it widens A only. Test: on the nasal and
   temporal sides use the inner-most dark line (or the band centre) and re-measure.
2. *Perspective of raised edges.* Lying front-down, the convex front touches the
   screen at the centre; the temporal edges sit ~2–3 mm above the screen (sag
   for base ≈4 over r = 25 mm). Points far from the camera axis shift outward by
   x·h/D. Estimate h from sag and D from the homography; expected effect is
   ~0.5–1 mm on A, near zero on DBL. Correct radially from the camera centre.
3. Wrap / face-form: lenses not parallel to the screen → edge thickness projects
   on left/right sides only. Check with a second frame that has a flat front.

**Acceptance:** t1_white gives A 50 ± 0.5, B 39.5–40 ± 0.5, DBL 18 ± 0.5, corners
still sharp, L↔R mean ≤ 0.3 mm. Stripes pages (t2–t4) are dropped — the white
page is the supported background.

**After acceptance — bring it into the app (one release):**
- New entry "📱 تصوير على التابلت" next to the mat camera; auto-detect the 4 L-corners.
- Scale: ask once for A from the temple (or a one-time per-tablet calibration:
  user measures the displayed 100 mm ruler); store per tablet.
- Use the classic ridge path (no BiRefNet) on this background; keep the mirror
  fusion and corner-preserving smoothing; send the contour to 3D as is (≥128 pts).
- Regression: the 24 mat photos DIFFS = 0, the 11 rimless mat photos unchanged.
- Ihab needs more tablet photos of 3–4 different frames (round, rectangle,
  geometric) with their real A/B/DBL to validate before release.

### Implemented results (v115 — verified on all 9 tablet frames + 24 regular + 11 rimless mat photos)
- **Module & UI (`ai/tablet-measure.js`, `index.html`):**
  - New **📱 تصوير على التابلت** entry in the "شكل العدسة" photo tab (camera + gallery, `A` from temple with `±0.5` stepper, plus optional one-time per-tablet 100 mm ruler calibration saved in `localStorage`).
  - Auto-detects the backlit iPad screen, active page (supports **both** white Page 1 and striped Page 2 of `backlight-pad.pdf`), and coupled 4 L-corner quad (`265/178 = 1.4888`) → OpenCV homography (`6 px/mm`) → zero-blur phase-tracked vertical stripe cancellation → hardware/glare masking + dark-bevel ridge + dual-lens polar DP (`thrOut = 0.54`) → sub-pixel mirror symmetry fusion (`L↔R med = 0.09–0.28 mm`) → corner-preserving polyline/conic-arc reconstruction (`chordSag < 0.30 mm`, `midValidFrac ≥ 0.70`, zero corner-pinch on curved segments) → pinhole perspective unprojection (`fRatio = 0.665`, `baseR = 120 mm`, `wrap = 7.5°`) → 180-pt contour passed straight to 3D (`keepCorners: true`, skipping `smoothOutline`) with `Rimless` 3D lock in `1.8–2.6 s` (no BiRefNet).
- **Real-app results across all 9 frames (`t1_white` + `f1..f8`, overlays + 3D in `E:\PROJECTES\test-photos\tablet\app_overlays\`):**

| photo | GT (`A / B / DBL`) | App raw `B` (err) | App raw `DBL` (err) | 3D snapped (`0.5 mm`) | `L↔R med` | time |
|---|---|---|---|---|---|---|
| `t1_white.jpg` | `50 / 39.75 / 18` | `39.25` (`-0.50`) | `17.12` (`-0.88`) | `50 × 39.5 □ 17` | `0.28 mm` | `1.8 s` |
| `f1_50-19.5-40.jpg` | `50 / 40 / 19.5` | `39.45` (`-0.55`) | `19.77` (`+0.27`) | `50 × 39.5 □ 20` | `0.27 mm` | `2.6 s` |
| `f2_50-20-38.2.jpg` | `50 / 38.2 / 20` | `38.17` (`-0.03`) | `19.69` (`-0.31`) | `50 × 38 □ 19.5` | `0.15 mm` | `2.3 s` |
| `f3_50-20-36.jpg` | `50 / 36 / 20` | `35.46` (`-0.54`) | `19.64` (`-0.36`) | `50 × 35.5 □ 19.5` | `0.21 mm` | `2.3 s` |
| `f4_50-19-37.jpg` | `50 / 37 / 19` | `36.94` (`-0.06`) | `18.98` (`-0.02`) | `50 × 37 □ 19` | `0.22 mm` | `2.4 s` |
| `f5_53-19-40.jpg` | `53 / 40 / 19` | `39.74` (`-0.26`) | `19.99` (`+0.99`) | `53 × 39.5 □ 20` | `0.15 mm` | `2.4 s` |
| `f6_50-19-31.jpg` | `50 / 31 / 19` | `31.43` (`+0.43`) | `19.13` (`+0.13`) | `50 × 31.5 □ 19` | `0.24 mm` | `2.4 s` |
| `f7_50-19-39.3.jpg` | `50 / 39.3 / 19` | `38.51` (`-0.79`) | `18.05` (`-0.95`) | `50 × 38.5 □ 18` | `0.11 mm` | `2.4 s` |
| `f8_48-18-43.5.jpg` | `48 / 43.5 / 18` | `43.41` (`-0.09`) | `17.38` (`-0.62`) | `48 × 43.5 □ 17.5` | `0.09 mm` | `2.4 s` |

- **Summary (9/9 within `±1.0 mm`):** raw **`B MAE = 0.36 mm`** (max `0.79 mm`), **`DBL MAE = 0.50 mm`** (max `0.99 mm`); 0.5 mm snapped **`B MAE = 0.36 mm`** (max `0.80 mm`), **`DBL MAE = 0.56 mm`** (max `1.00 mm`); `0` console errors; mobile S23 Ultra UI `overflow = false`.
- **Regressions:** **24 regular mat photos `DIFFS = 0`**, **11 rimless mat photos `DIFFS = 0`** vs v114.

## 13. Speed / freeze (Claude, 23 Dec 2026, v112)

Profiled r11 (auto-rimless, headless Chrome, 1 thread): before v112 the main thread had one
**2.3 s** task (matFind + findFrames x5 filter variants, before the model) → ~10–15 s frozen on the phone.
v112: yields inside `matFind` and a `findFramesAsync` twin (same logic, yields between passes) →
longest main-thread task now ~0.6 s (rimless post-processing at the end). 28 mat photos: results identical
(old vs new, same harness). Also: model prewarm 4 s after start **only if already cached**, and a
diagnostic in the progress line: threads, COI, `navigator.gpu` adapter inside the worker, WebView/Chrome version.

**Ihab's S23 Ultra:** Chrome → webgpureport.org = Adreno 7xx, WebGPU OK incl. dedicated workers.
Whether the APK WebView exposes WebGPU is unknown → the new progress line will tell.

**Next (Antigravity, test on the phone):**
1. If the line shows `GPU ✓`: try `executionProviders:['webgpu','wasm']` with the jsep/webgpu bundle of
   onnxruntime-web 1.31.1 in the worker; compare mask vs wasm (IoU ≥ 0.99) and time. int8 MatMulInteger /
   DeformConv may fall back to CPU — measure before keeping it.
2. If threads = 1 on the phone: COI is not active in the WebView → check COOP/COEP from sw.js inside the APK.
3. Move `lensesFromMask` post-processing (the `pass` morphology) into the worker to remove the last 0.6 s task.
4. Tablet mode (section 12) needs no model at all → < 1 s.

### Speed investigation & v114 release (Antigravity, 23 Dec 2026)
- **Phone diag (`v113`, S23 Ultra APK):** `1 نواة • GPU ✓ • WebView 159`.
- **Root causes found:**
  1. **`sw.js` COOP/COEP deadlock in Chrome:** `/ai/` and `/models/` returned early in `sw.js` without `COOP`/`COEP`/`CORP` headers, causing ORT pthread sub-workers to hang indefinitely when `crossOriginIsolated === true`. Fixed by adding `Cross-Origin-Resource-Policy: same-origin` and applying `iso()` to `/ai/*.mjs` & `/ai/*.wasm` responses → Chrome now runs **4 WASM threads cleanly (`11.8 s → 4.4–4.6 s`, 2.6× faster)**.
  2. **Android WebView COI limitation:** Chromium's Android System WebView does not support Cross-Origin Isolation / `COOP` (Chromium Issue 404645676), so the APK WebView may stay at `1 نواة` even with correct headers (to be confirmed by Ihab's `v114` diag line).
  3. **WebGPU EP benchmark (onnxruntime-web 1.31.1 jsep, `+29.5 MB`, held back for now):** mask matches WASM (`IoU = 0.99973–0.99997` on `r1/r7/r11`), warm 1T speedup is `1.4×` (`11.11 s → 7.94 s`), cold is slower (`13.83 s`), and 4T WASM beats WebGPU (`4.22 s` vs `5.05 s`) because the int8 model has `82× ConvInteger`, `47× DynamicQuantizeLinear`, and `20× DeformConv` ops falling back to CPU. Deferred until Ihab reports the `v114` APK diag line (optional WebGPU for `1 نواة` only, or fp16 model later).
- **Moved `lensesFromMask` post-processing into Web Worker (`ai/rimless-post.js`, `ai/rimless-worker.js`, `ai/rimless.js`, `index.html`):**
  - Worker caches the last 3 segmentation masks, computes `maskBox` off-thread, skips transferring the 2.35 MB `mask` buffer back to the main thread (`needMask: false`), and executes `lensesFromMask` in the worker via `lensesFromMaskAsync`.
  - Main-thread max rAF gap dropped from `~600 ms` to **`174–291 ms`**.
- **Verification (`v114`):** `11/11` rimless photos (`r1..r11`) **0 diffs vs v111** (`MAE A 1.36 / B 1.00 / DBL 1.17`), `24/24` regular mat photos **0 diffs vs v111**, `test_ui.py` **`ERRORS: []`**, live `sw.js` COI test **`threads: 4, coi: true`**.

## 14. Tablet mode rewritten (Claude, 24 Dec 2026, v116)
v115 was tuned on 9 photos of the same session and failed on a new frame. Replaced completely.
- `ai/tablet-trace.js` (pure JS, no OpenCV/AI model), `ai/tablet-worker.js` (off the main thread), `ai/tablet-measure.js` (app API).
- Page: L marks propose, all ruler ticks + L arms must agree (real pages score 0.86-0.98, wrong ones < 0.75) or the app says the page is not visible. Never guesses a corner. Twisted (±8°) and sideways photos handled.
- Outline: thin-line evidence in 16 directions, stripes removed, metal neutral; best closed loop (circular DP) on both mirrored lenses together; per-lens affine fit; sub-pixel snap; corners kept; hardware wiggles bridged.
- Size without typing: page mm ÷ (lit screen width in page mm × 0.00669); A optional. A typed A teaches this tablet's factor (median of last 5, localStorage `ihab_tab_fix`). Constants come from one tablet (Ihab's iPad); another tablet needs one typed A.
- Real photos (12, ruler sizes): A error 0-1.5 mm, B 0-1.8 mm, DBL 0-1.5 mm.
- Unseen-shape test (`tools/tablet-lab`): the lens in a real photo is reshaped (edge, glare, metal stay real) + new angle/exposure/blur. Final set of 6 shapes × 4 photos, never used for tuning: 98th-percentile outline error ≤ 1.2 mm on 7/24 (v115) → 21/24 (v116); 7 of 24 failed outright in v115, none in v116 (one page-tilt miss was fixed after this set exposed it).
- **Rule: no change to the tracer ships without new shapes it was not tuned on.** Real new-frame photos are still the final judge. Test photos stay outside the repo.

## 15. Tablet mode for every frame type (Claude + Antigravity, 25 Dec 2026, v118)
v116/v117 forced every tablet photo to `rimless` (ignoring the picked type) and treated rims as hardware: a metal frame came out wavy.
- `rimMaps`: signed step "lit inside → dark outside" for rims (inside must be lit 3 mm deep, so rim highlights don't count). `mix`: step + thin line for half-rim. Rimless path unchanged (12 real photos: 0 px difference).
- Type comes from the width of the dark band (top/bottom): rimless / half / metal / plastic. A type he picked himself wins (`framePicked`, cleared by "جديد").
- Rim frames: lens = visible opening + 0.5 mm per side.
- Tests: own dev set 31/33 within 1 mm. Antigravity's blind exam 1: 15/24 first try, 21/24 after fixes (2 of the other 3 have shadow in the truth). Blind exam 2 (deliberately hard): 9/24 first try, 16/24 after fixes; the file rotated 90° (counted as failed by the script) works in the app.
- Both exams have now been used for tuning: the next change needs a new one.
- Open: clear plastic (2 of 2 clear frames failed: use the mat's dark zone), very thin bright wire rims read as rimless (~1 mm big), speed 3-10 s, **no real tablet photo of a metal/plastic frame measured with a ruler yet** (B may read 1-2 mm high: K_B was fitted on rimless only).

## 16. The 3D wears the photographed front; empty pages refused (Claude, 25 Dec 2026, v119)
Ihab's two failures on v118: a grey see-through plastic frame came out as a thin gold metal one, and a clear frame was "drawn" on the empty second page.
- `silhouette`: from every point of the opening, outwards to where material ends (deviation from a fitted page brightness + end edge, circular DP over both lenses). Bridge / end piece areas are interpolated from their two sides.
- `front`: rim width per outline point, bridge profile (top/bottom at 9 stations), end piece, colour and how much light passes. `kindOf`: plastic when the front is >= 2.7 mm, or >= 1.5 mm with a bridge > 3.7 mm tall; otherwise metal.
- 3D: `customRim`, `customEP`, `customBridge.prof` (new bridge mesh), `customRimMM` (metal / half-rim wire), `photoSw` (colour from the photo, clear finish when light passes).
- `content`: an empty page scores < 2 000, any glasses > 30 000; under 6 000 = "no glasses". When the frame hides its page's corner marks, the page is found from its neighbour (pitch 212-220 mm).
- See-through frames have two equal outlines: `soft` / `lean` choose the inner one only if an even band of material surrounds it. Same step fixes thin shiny metal rims that read as rimless.
- **Bug in v118 found here:** the lab decoded photos with OpenCV, the app with Chrome. In Chrome 3 of 12 real rimless photos (f2, f3, f4) came out as half-rim with a wrong DBL. A half rim must now show its bar (`barred`). `tools/tablet-lab/chdump.py` dumps the pixels as the app sees them: **use it for every regression.**
- Results on Chrome pixels: 12/12 real rimless photos right type; 24 new random shapes made after the code was written: 22/24 within 1 mm first try (v118: 19/24 on the same photos); exam 1 21/24, exam 2 18/24 (v118 16/24, OpenCV pixels); frame type right on 47/48 (exam 1 + new set).
- Open: almost colourless frames still fail sometimes; his own frame was tested only from the preview crop in his screenshot, not the original photo; sizes of metal/plastic frames not checked with a ruler.

## 17. Smooth, one-piece 3D front (Claude, 26 Dec 2026, v120)
Ihab on v119: the 3D had kinks at the nose and joins that the real frame does not have. "The 3D must please the eye and feel like the frame the customer picked."
- `fair` (ai/tablet-trace.js): smallest change of curvature (TV of curvature) that still explains the traced points, robust to short bumps. Applied to the opening (`fl` 18) and, stronger, to the outer edge (`fo` 45). `fairFront` does the same for mat / plain-photo outlines in `useTrace`.
- `buildPlasticFront` (index.html): rim + half bridge + endpiece = one filleted outline (smooth union of distance fields), faces triangulated with the lens as a hole (area checked, falls back to the old rim sweep), rounded edge, face lit by the lens curve, no crease in the middle. Used for every plastic frame. `plasticTemple`: flat acetate temple.
- Clear frames write depth, front drawn first: one layer, no seams.
- Accuracy vs v119 at `fl` 30 (heavier than shipped): exam 1 22/24 (was 21), exam 2 18/24, new set 22/24, clear set 12/14 within 1 mm: smoothing did not cost accuracy; sharp corners move about half a mm or less at the shipped setting.
- Known: `window.__frontFail` counts fallbacks (0 in the final runs).

## 18. The nose side copies the temple side (Ihab's idea, 26 Dec 2026, v121)
On his frame dark nose pads overlap the lens opening, so the traced line dipped inwards. `flipNasal`: when the nose side dips (curvature < -0.018 /mm) and the temple side does not, the temple curve over the same heights is flipped, moved / turned / scaled onto the good points above and below the dip and bent to the same direction there. Skipped if it would move the line > 2.2 mm.
- Triggers: his frame (-0.043 / -0.046) yes; 12 real rimless photos, exams 1-2, new and clear sets no (lowest -0.006, a real butterfly shape), 5 mat photos no. Same rule in `fairFront` for mat outlines.
- Tested on his screenshot crop, not the original photo.

## 19. Outer edge of crystal frames (Claude, 26 Dec 2026, v122)
Ihab's crystal frame on v121: the outer line cut across the upper nose side. A crystal rim is as bright as the page; only its two border lines show, and the "how far does darkness go" rule lost it.
- `silhouette`: rewards the outermost thin line and charges for lines left outside (`ek`, `eo`); rays that run into the bridge / endpiece are found by a sudden jump (`sj`), not by "wider than average"; where the two lenses disagree beside the temple the nearer edge wins (`tm`); beside the temple the rim may not bulge past its two corners (`tc`).
- See-through bridge: top and bottom border lines followed by two smooth paths instead of darkness. Softer joins in `buildPlasticFront` (7 / 8 mm blends).
- `tools/tablet-lab/oscore.mjs` = first test of the OUTER edge (rim width vs truth, 90th percentile <= 0.8 mm). Before this only the lens opening was scored. `rimcry.py` = 20 crystal frames.
- Crystal set, tuned half 3/10 -> 7/10, untouched half 9/10 -> 10/10; new set 14/18 -> 16/18. Openings unchanged, 12 real rimless unchanged. Frame type 46/48 (was 47: one thin clear frame now reads metal).
- Both of Ihab's frames were tested from screenshot crops with the drawn lines removed, not from the original photos.

## 20) v123 — learned reader instead of per-frame rules (26 Dec 2026)
Ihab: every new frame felt like starting from zero. True: the line tracer was tuned frame by frame. Now `ai/frame-net.js` + `models/frame-net-1.onnx` read the shape; the old tracer (`measure`) is only the safety net. The 3D plastic front is the photographed outline itself (`customLine`), metal/half bridges are the photographed wires. See `tools/frame-net/README.md`.
Exams (never trained on): opening within 1 mm 98/105, type 118/118, front outline within 0.8 mm 51/52 (v122: 46/52), rimless real photos 12/12.
