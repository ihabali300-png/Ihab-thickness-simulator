# IHAB LensForm 3D — rules for AI coding agents (Claude, Antigravity, others)

Owner: Ihab (optician, Tabuk). He speaks Egyptian Arabic and is not a programmer: explain results simply, in Arabic.
Two agents work on this repo (Claude and Google Antigravity). Follow these rules so you don't break each other's work.

## Working together
- **First read `docs/PROJECT-HISTORY.md`**: how the photo pipeline works, what was tried and failed, the test rules, the baseline numbers and the open problems. Continue from there; add what you learn to its sections 6 and 7.
- Always `git pull` before you start, and push small commits as soon as a change works. Never force-push.
- Before editing, read the latest commit messages (`git log -10`) to see what the other agent just did.
- Don't rewrite or "clean up" code you were not asked to touch. `index.html` is large on purpose: change only the part you need.
- Commit messages: English, say what changed and why.

## What the app is
- A PWA on GitHub Pages (https://ihabali300-png.github.io/Ihab-thickness-simulator/), wrapped in an Android APK (WebView) in `android/`.
- Purpose: read a lens/frame shape from a photo and show realistic 3D lens thickness to customers.
- Stack: plain HTML/CSS/JS (no build step), Three.js 0.160 from CDN, OpenCV.js (`ai/opencv.js`), transformers.js (`ai/`) for SAM, onnxruntime-web 1.31 (`ai/ort/`) for BiRefNet.

## File map
- `index.html` — everything: UI, 3D, photo pipeline (`traceFrame`, `cardMeasure`, `matFind`, `applyLensOutline`, `smartCam`).
- `ai/card-measure.js` — bank-card detection, measuring-mat markers (`findMat`, ArUco ids 0–3 = mat v2, 4–7 = mat v3), `rectifyMat`.
- `ai/lens-ai.js` — SAM (segment anything) loading and `autoLenses`.
- `ai/rimless.js` — BiRefNet-lite for rimless lenses (`loadRimless`, `segment`, `lensesFromMask`). Model: `models/birefnet/part0..3` (int8, 768×768, split into ≤45 MB parts).
- `ai/mat-tpl*.png`, `ai/mat-spec*.json` — the printed measuring mat (template used to subtract the print). The PDF is `IHAB-measuring-mat-A4-v3.pdf`. Do not change marker ids or positions: printed sheets already exist.
- `sw.js` — service worker. Cache-first for `/models/` and big `/ai/` binaries; network-first for code. Adds COOP/COEP headers (needed for wasm threads).
- `bump.sh` — release script (see below). `version.json` — version + update notes shown in the app.
- `tools/synth/` — Blender generator of synthetic mat photos with exact edges + scoring harness (`tsyn.py`, `agg.py`).
- `android/` — APK wrapper (Java). Changing it triggers the APK build workflow; the user must then install a new APK, so avoid it unless needed.

## Releasing a change (required)
1. Test in a browser (headless Chrome is fine). The page must load with no console errors.
2. Run `./bump.sh "note 1" "note 2"` — it bumps the version, the SW cache and `version.json`, and computes the update size.
3. Update notes are shown to Ihab in the app: write them in Egyptian Arabic, short, each note starting with an emoji then Arabic words (never start or end a line with an English word).
4. `git add` the changed files, commit, push. Check that the push really succeeded.

## Must not break
- Measuring on the mat (A, B, DBL within ~1 mm on real photos) and the card mode.
- Clear/tinted frames on the dark zone, outer rim on the mat, rimless detection.
- Files over 100 MB can't go to GitHub: split models into ≤45 MB parts (see `models/split.json` and `models/birefnet/`).
- Privacy: never upload or store customer photos.
