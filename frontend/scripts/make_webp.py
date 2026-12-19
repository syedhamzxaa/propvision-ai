"""WebP copies of the photos shown as <img> (cards, galleries, strips), for srcset.

For every public/generated/interiors/<set>/<room>.jpg and public/generated/society/closeups/<id>.jpg
and public/generated/buildings/<id>/<angle>.jpg
writes <name>-640.webp and <name>-1280.webp next to it (skipping ones already newer than the jpg).
src/lib/img.ts builds the srcset from the same rule. The jpg stays as the fallback and for the
full-size viewers (gallery zoom, Explore inside textures).

    python scripts/make_webp.py   (from the frontend folder)
"""
from pathlib import Path

from PIL import Image

PUB = Path(__file__).resolve().parent.parent / "public" / "generated"
WIDTHS = (640, 1280)

photos = [p for p in (PUB / "interiors").glob("*/*.jpg") if not p.stem.endswith("-bg")]
photos += [p for p in (PUB / "society" / "closeups").glob("*.jpg") if not p.stem.endswith("-bg")]
photos += list((PUB / "buildings").glob("*/*.jpg"))
made = 0
for f in sorted(photos):
    im = None
    for w in WIDTHS:
        out = f.with_name(f"{f.stem}-{w}.webp")
        if out.exists() and out.stat().st_mtime >= f.stat().st_mtime:
            continue
        im = im or Image.open(f).convert("RGB")
        h = round(w * im.height / im.width)
        im.resize((w, h), Image.LANCZOS).save(out, "WEBP", quality=80, method=6)
        made += 1
print(f"{len(photos)} photos, {made} webp files written")
