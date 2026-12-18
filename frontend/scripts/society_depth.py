"""Builds a depth map for the 2.5D society view from the traced building outlines.

No ML model needed: an oblique aerial photo is mostly a ground plane receding upward,
so depth = a vertical gradient, and every building is a vertical surface at the depth
of its base (the lowest point of its outline). Optionally pass a depth PNG from a model
such as Depth Anything V2 as a 2nd argument to blend in finer detail.

    python scripts/society_depth.py public/generated/society [model_depth.png]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

folder = Path(sys.argv[1])
root = folder.parent.parent  # public/
meta = json.loads((folder / "buildings.json").read_text())


def build(view: dict) -> None:
    photo = Image.open(root / view["source"].lstrip("/"))
    W, H = 672, round(672 * photo.size[1] / photo.size[0])

    ys = np.linspace(0, 1, H)[:, None] * np.ones((1, W))
    depth = 0.08 + 0.92 * ys ** 1.15  # 0 = far (top), 1 = near (bottom)
    img = Image.fromarray((depth * 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)
    polys = [[(x / 100 * W, y / 100 * H) for x, y in poly] for b in view["buildings"] for poly in b["polygons"]]
    for pts in sorted(polys, key=lambda pts: max(y for _, y in pts)):  # far first, near drawn on top
        base = max(y for _, y in pts) / H
        draw.polygon(pts, fill=int((0.08 + 0.92 * base ** 1.15) * 255))
    img = img.filter(ImageFilter.GaussianBlur(2.5))
    if len(sys.argv) > 2 and view["id"] == "aerial":
        model = Image.open(sys.argv[2]).convert("L").resize((W, H))
        img = Image.blend(img, model, 0.35)
    img.save(root / view["depth"].lstrip("/"), optimize=True)
    print("wrote", view["depth"], img.size)


for v in meta["views"]:
    build(v)
