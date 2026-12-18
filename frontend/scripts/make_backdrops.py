"""Small pre-blurred backdrops (<name>-bg.jpg) for the building and gallery stages.

A CSS blur filter on a large photo is very expensive for the GPU (on integrated graphics the
page could stop painting half-way), so the blurred backdrop is made once here instead.
Usage: python scripts/make_backdrops.py   (from the frontend folder)
"""
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

root = Path(__file__).resolve().parent.parent / "public" / "generated"
count = 0
for f in root.rglob("*.jpg"):
    if f.stem.endswith("-bg") or f.stem.endswith("-hd"):
        continue
    im = Image.open(f).convert("RGB")
    im.thumbnail((96, 96))
    im = im.filter(ImageFilter.GaussianBlur(4))
    im = ImageEnhance.Brightness(im).enhance(0.55)
    im.save(f.with_name(f.stem + "-bg.jpg"), quality=70)
    count += 1
print("wrote", count, "backdrops")
