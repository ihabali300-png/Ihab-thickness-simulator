# Synthetic mat photos (Blender) — exact edges for tuning the mat pipeline
- `gen.py`: Blender (bpy 5.3) renders frames on the mat v3 with random shape/rim/material/light/camera, and writes the exact inner opening, outer rim, A/B/DBL to JSON. Needs `mat3.png` (mat v3 PDF at 8 px/mm) next to it.
- `tsyn.py`: runs the app (headless Chrome) on the renders and scores inner/outer edge error in mm and A/B/DBL.
- `agg.py`: summary table.
Holdout (42 renders, v99 → v100): |A| 2.20→0.95 mm, |B| 2.53→0.88, |DBL| 3.01→0.76, inner edge 1.34→0.75, outer edge 0.87→0.67.
