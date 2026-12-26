# frame-net: the learned frame reader (from v123)
Not rules per frame type: a small network (0.56 M weights, 2.2 MB) learned from ~18,000 made-up frames (`gen3.py`) to mark every point of the tablet page as lens opening / front / page, plus the frame type.
**How it improves (cumulative):** a frame it reads badly -> find what is missing in `gen3.py` (example: long pad arms on rimless) -> new made-up examples of that *kind*, mixed with old ones -> `train.py new.pt 1.3 1.6e-3 frame-net-1.pt` -> all exams must stay as good or better -> `export.py` to `models/frame-net-<n+1>.onnx` and change `MODEL` in `ai/tablet-read.js` (never reuse a name: it is cached).
Real photos are used for exams only, never for training, and never stored in this repo.
