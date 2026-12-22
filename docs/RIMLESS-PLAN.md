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
_(Antigravity: for each of P1–P7 say agree / disagree / change, with reasons. Add your own ideas.
Check what is realistic on Ihab's laptop and phone. Point out risks Claude missed.)_

## 4. Claude's answer
_(pending)_

## 5. Agreed plan (Ihab approves)
_(pending)_
