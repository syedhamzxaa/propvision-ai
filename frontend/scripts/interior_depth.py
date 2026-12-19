"""Depth maps for the interior photos, used by the 2.5D WASD walk (src/pages/Walk.tsx).

Runs Depth Anything V2 Small (ONNX, Apache-2.0, https://huggingface.co/onnx-community/depth-anything-v2-small)
once per photo, offline. The model is NOT part of the repo or the website; download model.onnx separately.
Writes <room>-depth.png next to each public/generated/interiors/<set>/<room>.jpg: 8-bit greyscale,
white = near, black = far (relative inverse depth, normalised per photo).

    pip install onnxruntime pillow numpy
    python scripts/interior_depth.py path/to/model.onnx   (from the frontend folder)
"""
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

model = sys.argv[1]
root = Path(__file__).resolve().parent.parent / "public" / "generated" / "interiors"
sess = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
OUT_W = 384

photos = sorted(p for p in root.rglob("*.jpg") if not p.stem.endswith(("-bg", "-hd")))
for i, f in enumerate(photos, 1):
    im = Image.open(f).convert("RGB")
    h = 518
    w = round(h * im.width / im.height / 14) * 14
    x = (np.asarray(im.resize((w, h), Image.BICUBIC), dtype=np.float32) / 255 - MEAN) / STD
    x = x.transpose(2, 0, 1)[None]
    disp = sess.run(None, {"pixel_values": x})[0][0]
    lo, hi = np.percentile(disp, [1, 99.5])
    d = np.clip((disp - lo) / (hi - lo + 1e-6), 0, 1)
    out = Image.fromarray((d * 255).astype(np.uint8)).resize((OUT_W, round(OUT_W * im.height / im.width)), Image.BILINEAR)
    out = out.filter(ImageFilter.MedianFilter(3))
    out.save(f.with_name(f.stem + "-depth.png"), optimize=True)
    print(f"[{i}/{len(photos)}] {f.relative_to(root)}")
print("done")
