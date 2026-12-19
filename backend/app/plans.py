"""Measured floor plans for every Noor Vista home, generated from each layout's bedrooms and real area.

One plan per layout (15 layouts cover all 152 homes). A plan is plain data, used by:
  * the website: a drawn floor plan with measurements, and the 3D walk-through (three.js);
  * tools/blender_build.py: rebuilds the same home in Blender and exports a .glb and a render.

Geometry is in metres. x runs along the facade, y runs from the back wall (y=0) to the front (view) wall.
Every level has a back row of rooms, a 1.2 m corridor, and a front row. Rooms in a row share the full row depth.
"""
from __future__ import annotations

import math
from functools import lru_cache

from fastapi import APIRouter, HTTPException

from . import society

SQFT = 0.092903          # m² per sqft
EXT, INT = 0.23, 0.115   # 9" exterior and 4.5" interior brick walls
CEILING = 3.05           # 10 ft
CORRIDOR = 1.2
DOOR_W, DOOR_H = 0.9, 2.15

# Rooms per row: (type, label, weight) or (type, label, weight, extra). A fixed width in metres is "w=2.4".
# "ensuite" on a bath puts its door in the wall it shares with the bedroom on its left.
ONE_BED = [
    [("bedroom", "Bedroom", 3.0), ("bath", "Bathroom", 1.4, "ensuite")],
    [("kitchen", "Kitchen", 1.6), ("living", "Living & dining", 3.4)],
]
TWO_BED = [
    [("bedroom", "Master bedroom", 3.0, "master"), ("bath", "Ensuite", 1.3, "ensuite"),
     ("bedroom", "Bedroom 2", 2.6), ("bath", "Bathroom", 1.25)],
    [("kitchen", "Kitchen", 1.8), ("dining", "Dining", 1.9), ("living", "Living room", 3.1)],
]
THREE_BED = [
    [("bedroom", "Master bedroom", 3.0, "master"), ("bath", "Ensuite", 1.3, "ensuite"),
     ("bedroom", "Bedroom 2", 2.5), ("bath", "Bathroom", 1.2), ("bedroom", "Bedroom 3", 2.5)],
    [("kitchen", "Kitchen", 2.0), ("dining", "Dining", 2.0), ("living", "Living room", 3.4), ("bath", "Powder room", 0.9)],
]
VILLA_4 = [  # two levels
    [[("stairs", "Stairs", "w=2.2"), ("bedroom", "Guest bedroom", 3.0), ("bath", "Guest bath", 1.3, "ensuite"),
      ("kitchen", "Kitchen", 2.6), ("store", "Store", 1.0)],
     [("drawing", "Drawing room", 3.0), ("dining", "Dining", 2.4), ("living", "Living room", 3.4)]],
    [[("stairs", "Stairs", "w=2.2"), ("bedroom", "Master bedroom", 3.2, "master"), ("bath", "Ensuite", 1.4, "ensuite"),
      ("bedroom", "Bedroom 2", 2.8), ("bath", "Bathroom", 1.2)],
     [("bedroom", "Bedroom 3", 2.8), ("bath", "Bathroom", 1.2, "ensuite"), ("lounge", "Family lounge", 3.0)]],
]
VILLA_5 = [
    [[("stairs", "Stairs", "w=2.4"), ("bedroom", "Guest bedroom", 3.0), ("bath", "Guest bath", 1.3, "ensuite"),
      ("kitchen", "Kitchen", 2.8), ("laundry", "Laundry", 1.2)],
     [("drawing", "Drawing room", 3.2), ("dining", "Dining", 2.6), ("living", "Living room", 3.6)]],
    [[("stairs", "Stairs", "w=2.4"), ("bedroom", "Master bedroom", 3.3, "master"), ("closet", "Walk-in closet", 1.3),
      ("bath", "Ensuite", 1.5, "ensuite"), ("bedroom", "Bedroom 2", 2.8), ("bath", "Bathroom", 1.2, "ensuite")],
     [("bedroom", "Bedroom 3", 2.8), ("bath", "Bathroom", 1.2, "ensuite"), ("bedroom", "Bedroom 4", 2.8),
      ("bath", "Bathroom", 1.2, "ensuite"), ("lounge", "Family lounge", 3.0)]],
]
VILLA_6 = [  # three storeys
    [[("stairs", "Stairs", "w=2.4"), ("bedroom", "Guest bedroom", 3.0), ("bath", "Guest bath", 1.3, "ensuite"),
      ("kitchen", "Kitchen", 3.0), ("servant", "Staff room", 1.7)],
     [("drawing", "Drawing room", 3.4), ("dining", "Dining", 2.8), ("living", "Living room", 3.4)]],
    [[("stairs", "Stairs", "w=2.4"), ("bedroom", "Master bedroom", 3.4, "master"), ("closet", "Walk-in closet", 1.4),
      ("bath", "Ensuite", 1.6, "ensuite"), ("bedroom", "Bedroom 2", 2.8), ("bath", "Bathroom", 1.2, "ensuite")],
     [("bedroom", "Bedroom 3", 2.8), ("bath", "Bathroom", 1.2, "ensuite"), ("bedroom", "Bedroom 4", 2.8),
      ("bath", "Bathroom", 1.2, "ensuite"), ("lounge", "Sitting room", 2.4)]],
    [[("stairs", "Stairs", "w=2.4"), ("bedroom", "Bedroom 5", 3.0), ("bath", "Bathroom", 1.3, "ensuite"), ("store", "Store", 1.0),
      ("laundry", "Laundry", 1.2)],
     [("study", "Library", 2.6), ("lounge", "Family lounge", 3.6)]],
]

END_WINDOW = ("bedroom", "living", "lounge", "drawing", "study", "kitchen")   # rooms at a row end get a side window


def _open_w(d: float) -> float:
    """Width of the opening between two open-plan rooms (kitchen-dining, dining-living)."""
    return min(d - 0.8, max(1.4, d - 2.4))


OPEN_TO_CORRIDOR = {"living", "dining", "lounge", "kitchen"}   # wide openings, no door leaf
OPEN_BETWEEN = {frozenset({"kitchen", "dining"}), frozenset({"dining", "living"}), frozenset({"kitchen", "living"}),
                frozenset({"drawing", "dining"})}

# Wall paint and floor per room type, varied per building so homes feel different.
# One interior style per photo set, taken from that building's own interior pictures (frontend/public/generated/interiors).
# floors: (material, colour); materials: wood, herringbone, marble, travertine, tile, terracotta.
STYLES: dict[str, dict] = {
    "crest": {"label": "Modern luxury: oak, cream and marble, floor-to-ceiling glass",
              "wall": "#EEEAE3", "bath_wall": "#E9E4DC", "kitchen_wall": "#EFEBE5", "accent_wall": "#EEEAE3",
              "floors": {"default": ("wood", "#B8916A"), "bath": ("marble", "#E7E1D7"), "kitchen": ("wood", "#B8916A"), "corridor": ("wood", "#B8916A")},
              "wood": "#7B5638", "fabric": "#E9E2D6", "sofa": "modern", "bed": "upholstered", "bedding": "#F3EEE6", "throw": "#C9B59A",
              "accent": "#9C7B5A", "cab": "#7B5638", "top": "#EDE8E0", "island": "#E9E4DC", "ceiling": "cove", "light": "pendant",
              "light_color": "#FFE3BC", "frame": "#E6E3DE", "arch": False, "tall": True, "curtain": "#EFE9DF", "rug": "#D9CFC0",
              "panel": "slats", "panel_color": "#8A6444", "tub": True, "fireplace": False, "art": ["#C9B59A", "#8FA08A"]},
    "pinewood": {"label": "Moody walnut: green velvet, jaali screens, coffered ceilings",
                 "wall": "#E7DED0", "bath_wall": "#E4DCCF", "kitchen_wall": "#E7DED0", "accent_wall": "#3B2A1E",
                 "floors": {"default": ("herringbone", "#7A5637"), "bath": ("marble", "#E2DACD"), "kitchen": ("wood", "#8A6646"), "corridor": ("herringbone", "#7A5637")},
                 "wood": "#4A3022", "fabric": "#2F4A3B", "sofa": "velvet", "bed": "upholstered", "bedding": "#EFE7DA", "throw": "#2F4A3B",
                 "accent": "#B08A4E", "cab": "#4A3022", "top": "#E8E1D6", "island": "#E5DED2", "ceiling": "coffered", "light": "ring",
                 "light_color": "#FFD9A3", "frame": "#2A2A2A", "arch": False, "tall": True, "curtain": "#D8CCB8", "rug": "#6E5A45",
                 "panel": "jaali", "panel_color": "#4A3022", "tub": True, "fireplace": False, "art": ["#B08A4E", "#2F4A3B"]},
    "hillview": {"label": "Warm contemporary: oak slats, white kitchen, sliding balcony doors",
                 "wall": "#F1EEE8", "bath_wall": "#EDE9E2", "kitchen_wall": "#F3F1EC", "accent_wall": "#F1EEE8",
                 "floors": {"default": ("wood", "#C29B70"), "bath": ("tile", "#DAD4CA"), "kitchen": ("wood", "#C29B70"), "corridor": ("wood", "#C29B70")},
                 "wood": "#A47B52", "fabric": "#EDE6DA", "sofa": "modern", "bed": "upholstered", "bedding": "#F4EFE7", "throw": "#B9A58A",
                 "accent": "#7F9172", "cab": "#F4F2EE", "top": "#E8E3DA", "island": "#EDE8E0", "ceiling": "cove", "light": "pendant",
                 "light_color": "#FFE6C4", "frame": "#2B2B2B", "arch": False, "tall": True, "curtain": "#F2EEE6", "rug": "#E0D6C6",
                 "panel": "slats", "panel_color": "#A47B52", "tub": True, "fireplace": False, "art": ["#7F9172", "#D9C3A0"]},
    "city": {"label": "City modern: soft greys, white lacquer kitchen, cool evening light",
             "wall": "#ECECEA", "bath_wall": "#E8E7E4", "kitchen_wall": "#EFEFED", "accent_wall": "#E3E1DD",
             "floors": {"default": ("wood", "#C9B193"), "bath": ("marble", "#E9E7E3"), "kitchen": ("marble", "#ECEAE6"), "corridor": ("wood", "#C9B193")},
             "wood": "#8C7A66", "fabric": "#C9C7C3", "sofa": "modern", "bed": "upholstered", "bedding": "#F5F5F3", "throw": "#9DA3A8",
             "accent": "#5D6B7A", "cab": "#F6F6F4", "top": "#E9E7E3", "island": "#EFEEEB", "ceiling": "cove", "light": "pendant",
             "light_color": "#FFF0DC", "frame": "#3A3A3A", "arch": False, "tall": True, "curtain": "#E6E6E3", "rug": "#CFCDC8",
             "panel": "moulding", "panel_color": "#E3E1DD", "tub": True, "fireplace": False, "art": ["#5D6B7A", "#C9C7C3"]},
    "hills": {"label": "Travertine and walnut: curved sofas, warm stone, hill views",
              "wall": "#EEE6DA", "bath_wall": "#E8DFD2", "kitchen_wall": "#EEE6DA", "accent_wall": "#6B4A33",
              "floors": {"default": ("travertine", "#E1D5C3"), "bath": ("travertine", "#DFD2BF"), "kitchen": ("travertine", "#E1D5C3"), "corridor": ("travertine", "#E1D5C3")},
              "wood": "#6B4A33", "fabric": "#EFE7DA", "sofa": "curved", "bed": "upholstered", "bedding": "#F3ECE1", "throw": "#B88B5E",
              "accent": "#A97B52", "cab": "#6B4A33", "top": "#E6DCCB", "island": "#E3D8C6", "ceiling": "cove", "light": "pendant",
              "light_color": "#FFE0B3", "frame": "#2E2E2E", "arch": False, "tall": True, "curtain": "#EEE6D9", "rug": "#D7C8B2",
              "panel": "walnut", "panel_color": "#6B4A33", "tub": True, "fireplace": False, "art": ["#A97B52", "#6E7F64"]},
    "lavender": {"label": "Scandinavian: white oak, soft lavender, built-in storage",
                 "wall": "#F6F5F3", "bath_wall": "#F3F2F0", "kitchen_wall": "#F6F5F3", "accent_wall": "#F6F5F3",
                 "floors": {"default": ("wood", "#D3BC9C"), "bath": ("tile", "#E6E4E0"), "kitchen": ("wood", "#D3BC9C"), "corridor": ("wood", "#D3BC9C")},
                 "wood": "#C7A983", "fabric": "#D8D6D2", "sofa": "modern", "bed": "upholstered", "bedding": "#FAF9F7", "throw": "#B9A6D3",
                 "accent": "#B9A6D3", "cab": "#F8F8F6", "top": "#EEECE8", "island": "#F6F5F2", "ceiling": "flat", "light": "pendant",
                 "light_color": "#FFF2DE", "frame": "#F2F2F0", "arch": False, "tall": False, "curtain": "#F1EFEA", "rug": "#E4E0DA",
                 "panel": "none", "panel_color": "#F6F5F3", "tub": False, "fireplace": False, "art": ["#B9A6D3", "#A9C2A4"]},
    "manor": {"label": "Classic manor: panelled walls, herringbone oak, crystal chandeliers, navy",
              "wall": "#F1EDE5", "bath_wall": "#EFEAE2", "kitchen_wall": "#F1EDE5", "accent_wall": "#1F2E4A",
              "floors": {"default": ("herringbone", "#9A6B43"), "bath": ("marble", "#ECE8E2"), "kitchen": ("herringbone", "#9A6B43"), "corridor": ("marble", "#ECE8E2")},
              "wood": "#5C3B24", "fabric": "#F0EBE2", "sofa": "chesterfield", "bed": "tufted", "bedding": "#F7F3EC", "throw": "#1F2E4A",
              "accent": "#1F2E4A", "cab": "#1F2E4A", "top": "#EDE9E3", "island": "#1F2E4A", "ceiling": "moulding", "light": "crystal",
              "light_color": "#FFE3B5", "frame": "#1E1E1E", "arch": False, "tall": True, "curtain": "#EDE6D8", "rug": "#B9A58A",
              "panel": "moulding", "panel_color": "#F1EDE5", "tub": True, "fireplace": True, "art": ["#1F2E4A", "#B08A4E"]},
    "terracotta": {"label": "Spanish hacienda: beamed ceilings, arches, iron chandeliers",
                   "wall": "#EEDFC8", "bath_wall": "#ECDDC6", "kitchen_wall": "#EEDFC8", "accent_wall": "#EEDFC8",
                   "floors": {"default": ("wood", "#8A5A36"), "bath": ("terracotta", "#B8714A"), "kitchen": ("terracotta", "#B8714A"), "corridor": ("terracotta", "#B8714A")},
                   "wood": "#5E3A22", "fabric": "#EFE6D6", "sofa": "rustic", "bed": "wood", "bedding": "#F3EADB", "throw": "#B5562E",
                   "accent": "#B5562E", "cab": "#6A4127", "top": "#E8DCC6", "island": "#6A4127", "ceiling": "beams", "light": "iron",
                   "light_color": "#FFCF8F", "frame": "#3A2A1E", "arch": True, "tall": True, "curtain": "#EADCC4", "rug": "#B88B5E",
                   "panel": "plaster", "panel_color": "#E8D6BC", "tub": True, "fireplace": True, "art": ["#B5562E", "#6E7F4A"]},
    "garden": {"label": "Garden modern: beamed ceilings, travertine, light oak, garden glass",
               "wall": "#F0ECE5", "bath_wall": "#ECE6DC", "kitchen_wall": "#F0ECE5", "accent_wall": "#C9A57D",
               "floors": {"default": ("travertine", "#E6DCCB"), "bath": ("travertine", "#E3D8C5"), "kitchen": ("travertine", "#E6DCCB"), "corridor": ("travertine", "#E6DCCB")},
               "wood": "#9C7550", "fabric": "#ECE4D6", "sofa": "modern", "bed": "upholstered", "bedding": "#F5F0E8", "throw": "#B79A74",
               "accent": "#8C6A48", "cab": "#A57E57", "top": "#EAE3D6", "island": "#E6DED0", "ceiling": "beams", "light": "pendant",
               "light_color": "#FFE6C2", "frame": "#2B2B2B", "arch": False, "tall": True, "curtain": "#F0EBE2", "rug": "#DDD1BE",
               "panel": "walnut", "panel_color": "#9C7550", "tub": True, "fireplace": False, "art": ["#8C6A48", "#7F9172"]},
    "garden-east": {"label": "Resort modern: dark wood, coffered majlis, poolside glass",
                    "wall": "#EFE8DD", "bath_wall": "#EBE3D7", "kitchen_wall": "#EFE8DD", "accent_wall": "#4A3122",
                    "floors": {"default": ("marble", "#E6DED1"), "bath": ("marble", "#E3DACB"), "kitchen": ("marble", "#E6DED1"), "corridor": ("marble", "#E6DED1")},
                    "wood": "#4A3122", "fabric": "#EDE5D8", "sofa": "modern", "bed": "upholstered", "bedding": "#F4EEE4", "throw": "#A9552E",
                    "accent": "#A9552E", "cab": "#4A3122", "top": "#E6DED2", "island": "#E3DACC", "ceiling": "coffered", "light": "cluster",
                    "light_color": "#FFDDA8", "frame": "#222222", "arch": False, "tall": True, "curtain": "#EAE1D2", "rug": "#8C4A2E",
                    "panel": "walnut", "panel_color": "#4A3122", "tub": True, "fireplace": False, "art": ["#A9552E", "#D8C3A0"]},
}
# Layout character per building (different from one building to the next)
BUILDING_LAYOUT = {
    "crest":       {"balcony": 2.0, "ceiling": 3.05, "flip": False, "back": 0.46, "exterior": "#E4E2DD", "view": "hills"},
    "pinewood":    {"balcony": 1.8, "ceiling": 3.05, "flip": True,  "back": 0.50, "exterior": "#D9CBB4", "view": "pines"},
    "hillview":    {"balcony": 1.6, "ceiling": 3.0,  "flip": False, "back": 0.44, "exterior": "#E9E3D6", "view": "hills"},
    "courtyard":   {"balcony": 1.4, "ceiling": 3.0,  "flip": True,  "back": 0.47, "exterior": "#E2D6C3", "view": "city"},
    "orchid":      {"balcony": 0,   "ceiling": 2.9,  "flip": False, "back": 0.49, "exterior": "#F1EFEA", "view": "garden"},
    "manor":       {"balcony": 0,   "ceiling": 3.6,  "flip": False, "back": 0.48, "exterior": "#F2EFE8", "view": "garden", "garden": True},
    "terracotta":  {"balcony": 0,   "ceiling": 3.4,  "flip": True,  "back": 0.47, "exterior": "#EEDCC0", "view": "garden", "garden": True, "pool": True},
    "garden":      {"balcony": 0,   "ceiling": 3.35, "flip": False, "back": 0.45, "exterior": "#EFEDE8", "view": "garden", "garden": True},
    "garden-east": {"balcony": 0,   "ceiling": 3.35, "flip": True,  "back": 0.50, "exterior": "#E4D8C4", "view": "garden", "garden": True, "pool": True},
}
UTILITY_WALL = {"store": "#E4E1DA", "laundry": "#E4E7E8", "servant": "#E7E3DA"}


def _style_key(bid: str, beds: int) -> str:
    """The interior photo set this home uses on the site, so its 3D model matches its own pictures."""
    b = next((b for b in society.SOCIETY.get("buildings", []) if b["id"] == bid), {})
    return (b.get("interior_by_beds") or {}).get(str(beds)) or b.get("interior") or bid


def _floor_for(sty: dict, typ: str) -> tuple[str, str]:
    f = sty["floors"]
    if typ in ("bath",):
        return f["bath"]
    if typ in ("kitchen",):
        return f["kitchen"]
    if typ in ("laundry", "store", "servant"):
        return ("tile", "#CFCBC4")
    if typ in ("corridor", "stairs"):
        return f["corridor"]
    return f["default"]


def _mirror(level: dict, W: float) -> None:
    """Mirror a level left to right (x -> W - x), so neighbouring buildings don't share the same layout."""
    for r in level["rooms"]:
        r["x"] = _r(W - r["x"] - r["w"])
        for it in r["furniture"]:
            it["x"] = _r(W - it["x"])
            it["rot"] = (360 - it["rot"]) % 360
    for w in level["walls"]:
        if abs(w["y1"] - w["y2"]) < 1e-6:          # runs along x: flip the openings along it
            for o in w["openings"]:
                o["at"] = _r(W - o["at"] - o["w"])
        else:
            w["x1"] = w["x2"] = _r(W - w["x1"])


def _layout_key(unit: dict) -> tuple[str, int, int]:
    return unit["building_id"], unit["bedrooms"], unit["area_sqft"]


def _template(bid: str, beds: int):
    if beds >= 6:
        return VILLA_6
    if beds == 5:
        return VILLA_5
    if beds == 4:
        return VILLA_4
    return [{1: ONE_BED, 2: TWO_BED, 3: THREE_BED}[beds]]


def _split(total: float, items: list) -> list[float]:
    fixed = sum(float(i[2][2:]) for i in items if isinstance(i[2], str))
    weights = sum(i[2] for i in items if not isinstance(i[2], str))
    out = [float(i[2][2:]) if isinstance(i[2], str) else (total - fixed) * i[2] / weights for i in items]
    out = [round(w / 0.05) * 0.05 for w in out]
    out[-1] = round(total - sum(out[:-1]), 3)  # rounding goes to the last room so the row closes exactly
    return out


def _r(v: float) -> float:
    return round(v, 3)


@lru_cache(maxsize=64)
def build_plan(bid: str, beds: int, area_sqft: int) -> dict:
    levels_t = _template(bid, beds)
    n = len(levels_t)
    gross = area_sqft * SQFT / n                       # m² per level, measured to the outside of the walls
    depth = max(math.sqrt(gross / 1.7), 7.6)           # deep enough for 3 m rooms on both sides of the corridor
    width = gross / depth
    W, D = round(width, 2), round(depth, 2)
    style_key = _style_key(bid, beds)
    sty = STYLES.get(style_key, STYLES["crest"])
    lay = BUILDING_LAYOUT.get(bid, BUILDING_LAYOUT["crest"])
    H = lay["ceiling"]
    inner_d = D - CORRIDOR
    back_d = round(inner_d * lay.get("back", 0.48), 2)
    balcony = lay.get("balcony", 0) if n == 1 else 0
    rows_y = [(0.0, back_d), (back_d + CORRIDOR, D)]
    levels = []
    for li, rows in enumerate(levels_t):
        rooms, walls = [], []
        z = li * (H + 0.25)
        corridor = {"id": f"L{li}-corridor", "type": "corridor", "label": "Corridor" if n == 1 or li else "Entrance hall",
                    "x": 0.0, "y": back_d, "w": W, "d": CORRIDOR, "tags": []}
        row_rooms: list[list[dict]] = []
        for ri, row in enumerate(rows):
            y0, y1 = rows_y[ri]
            xs = 0.0
            built = []
            for k, (spec, w) in enumerate(zip(row, _split(W, row))):
                typ, label, _wt, *extra = spec
                room = {"id": f"L{li}-r{ri}-{k}", "type": typ, "label": label, "x": _r(xs), "y": _r(y0), "w": _r(w),
                        "d": _r(y1 - y0), "row": "back" if ri == 0 else "front", "tags": extra}
                built.append(room)
                xs += w
            row_rooms.append(built)
            rooms.extend(built)
        if any(r["type"] == "stairs" for r in rooms):
            corridor["tags"] = ["stairs"]
        rooms.append(corridor)

        # exterior walls with windows; entrance door on the left end of the ground-floor corridor
        def ext_openings(edge: str) -> list[dict]:
            ops = []
            if edge in ("back", "front"):
                for room in row_rooms[0 if edge == "back" else 1]:
                    if room["type"] in ("stairs", "store", "closet"):
                        continue
                    big = room["type"] in ("living", "lounge", "drawing", "dining")
                    if room["type"] in ("bath", "laundry", "servant"):
                        ops.append({"type": "window", "at": _r(room["x"] + room["w"] - 0.85), "w": 0.6, "sill": 1.6, "h": 0.6})
                        continue
                    if room["type"] == "kitchen":
                        ww, sill, hh = min(room["w"] - 0.8, 1.8), 1.05, min(1.1, H - 1.6)
                    elif (big or (balcony and room["type"] == "bedroom")) and edge == "front":
                        ww, sill, hh = min(room["w"] - 0.8, 3.6), 0.05, min(2.6, H - 0.4)   # floor-to-ceiling glazing to the view
                    else:
                        ww, sill, hh = min(room["w"] - 0.8, 1.8), 0.75, min(1.75, H - 1.25)
                    ops.append({"type": "window", "at": _r(room["x"] + room["w"] / 2 - ww / 2), "w": _r(ww), "sill": sill, "h": hh})
            else:
                if edge == "left" and li == 0:
                    ops.append({"type": "door", "at": _r(back_d + CORRIDOR / 2 - 0.55), "w": 1.1, "sill": 0, "h": DOOR_H, "entrance": True})
                for row in row_rooms:
                    room = row[0] if edge == "left" else row[-1]
                    if room["type"] in END_WINDOW:
                        ww = min(room["d"] - 1.2, 1.5)
                        k = room["type"] == "kitchen"
                        ops.append({"type": "window", "at": _r(room["y"] + room["d"] / 2 - ww / 2), "w": _r(ww),
                                    "sill": 1.05 if k else 0.75, "h": 1.0 if k else min(1.75, H - 1.25)})
            return ops

        walls += [
            {"x1": 0, "y1": 0, "x2": W, "y2": 0, "t": EXT, "ext": True, "openings": ext_openings("back")},
            {"x1": 0, "y1": D, "x2": W, "y2": D, "t": EXT, "ext": True, "openings": ext_openings("front")},
            {"x1": 0, "y1": 0, "x2": 0, "y2": D, "t": EXT, "ext": True, "openings": ext_openings("left")},
            {"x1": W, "y1": 0, "x2": W, "y2": D, "t": EXT, "ext": True, "openings": ext_openings("right")},
        ]
        # corridor walls: a door per room (en-suite baths open from their bedroom instead)
        for ri, yy in ((0, back_d), (1, back_d + CORRIDOR)):
            ops = []
            for room in row_rooms[ri]:
                if "ensuite" in room["tags"] or room["type"] == "closet":
                    continue
                if room["type"] in OPEN_TO_CORRIDOR or room["type"] == "stairs":
                    ow = min(room["w"] - 0.6, 2.4 if room["type"] != "stairs" else room["w"] - 0.3)
                    ops.append({"type": "opening", "at": _r(room["x"] + room["w"] / 2 - ow / 2), "w": _r(ow), "sill": 0, "h": min(2.6, H - 0.45)})
                else:
                    at = room["x"] + room["w"] - DOOR_W - 0.25 if room["type"] == "bedroom" else room["x"] + room["w"] / 2 - DOOR_W / 2
                    ops.append({"type": "door", "at": _r(at), "w": DOOR_W, "sill": 0, "h": DOOR_H, "room": room["id"],
                                "swing": "in-back" if ri == 0 else "in-front"})
            walls.append({"x1": 0, "y1": yy, "x2": W, "y2": yy, "t": INT, "ext": False, "openings": ops})
        # walls between neighbouring rooms in a row
        for row in row_rooms:
            for a, b in zip(row, row[1:]):
                x = b["x"]
                ops = []
                if frozenset({a["type"], b["type"]}) in OPEN_BETWEEN:
                    ow = _open_w(a["d"])
                    at = 0.3 if a["row"] == "front" else a["d"] - 0.3 - ow
                    ops.append({"type": "opening", "at": _r(at), "w": _r(ow), "sill": 0, "h": min(2.6, H - 0.45)})
                elif ("ensuite" in b["tags"] and a["type"] in ("bedroom", "closet")) or (b["type"] == "closet") or (a["type"] == "closet" and b["type"] == "bath"):
                    corridor_side = a["row"] == "back"
                    at = a["d"] - DOOR_W - 0.3 if corridor_side else 0.3
                    ops.append({"type": "door", "at": _r(at), "w": DOOR_W - 0.1, "sill": 0, "h": DOOR_H})
                walls.append({"x1": x, "y1": a["y"], "x2": x, "y2": _r(a["y"] + a["d"]), "t": INT, "ext": False, "openings": ops})

        for room in rooms:
            room["area_m2"] = _r(room["w"] * room["d"])
            typ = room["type"]
            room["wall_color"] = (sty["bath_wall"] if typ == "bath" else sty["kitchen_wall"] if typ == "kitchen"
                                  else UTILITY_WALL.get(typ) or (sty["accent_wall"] if typ == "study" else sty["wall"]))
            room["floor"], room["floor_color"] = _floor_for(sty, typ)
            main = typ in ("living", "dining", "drawing", "lounge", "bedroom", "study", "kitchen")
            room["ceiling"] = sty["ceiling"] if main else ("cove" if typ == "corridor" and sty["ceiling"] != "flat" else "flat")
            room["furniture"] = _furnish(room, sty, H, W)
        level = {"index": li, "name": ["Ground floor", "First floor", "Second floor"][li] if n > 1 else "Apartment",
                 "z": _r(z), "rooms": rooms, "walls": walls}
        if lay.get("flip"):
            _mirror(level, W)
        levels.append(level)
    return {"key": f"{bid}-{beds}-{area_sqft}", "building_id": bid, "bedrooms": beds, "area_sqft": area_sqft,
            "width": W, "depth": D, "ceiling": H, "levels": levels,
            "style": {k: v for k, v in sty.items() if k != "floors"} | {"key": style_key},
            "outdoor": {"balcony": balcony, "garden": bool(lay.get("garden")), "pool": bool(lay.get("pool")),
                        "exterior": lay["exterior"], "view": lay["view"]},
            "note": "Illustrative layout generated for a fictional sample home; sizes are to scale. "
                    "Finishes follow this building's own interior pictures."}


# ----------------------------------------------------------------- furniture
def _furnish(room: dict, sty: dict, H: float = CEILING, W: float = 1e9) -> list[dict]:
    """Furniture in room-local metres: lx along the room's width, ly from its outside (window) wall inward.
    Converted to plan x/y here. rot is the facing direction in degrees (0 = facing the corridor)."""
    w, d, t = room["w"], room["d"], room["type"]
    back = room.get("row") != "front"
    items: list[dict] = []

    # half wall thicknesses, so things placed "against a wall" sit on its face, not inside it
    il = (EXT if room["x"] < 1e-6 else INT) / 2
    ir = (EXT if room["x"] + w > W - 1e-6 else INT) / 2
    ib = (INT if t == "corridor" else EXT) / 2

    def add(kind, lx, ly, iw, idp, h, color, rot=0, **kw):
        if kind not in ("stairs",):
            if lx < 0.15:
                lx += il
            elif lx + iw > w - 0.15:
                lx -= ir
            if ly < 0.15:
                ly += ib
            elif ly + idp > d - 0.15:
                ly -= INT / 2
        if lx < 0 or ly < 0 or lx + iw > w + 1e-6 or ly + idp > d + 1e-6:
            return
        cx, cy = lx + iw / 2, ly + idp / 2
        x = room["x"] + cx
        y = room["y"] + (cy if back else d - cy)
        r = rot if back else (180 - rot) % 360
        items.append({"kind": kind, "x": _r(x), "y": _r(y), "w": _r(iw), "d": _r(idp), "h": h, "rot": r, "color": color, **kw})

    wood, fabric, accent, rug = sty["wood"], sty["fabric"], sty["accent"], sty["rug"]
    art = sty["art"]
    lwin = room["x"] < 1e-6 and t in END_WINDOW            # a window in the left / right end wall
    rwin = room["x"] + w > W - 1e-6 and t in END_WINDOW
    solid = d - 0.3 - _open_w(d) - 0.1                     # solid side wall by the window, next to an open-plan opening
    light = sty["light"]
    if t == "bedroom":
        big = "master" in room["tags"]
        bw = 1.8 if big else (1.5 if w >= 3.2 else 1.1)
        by = max(0.2, d * 0.42 - 1.0)
        if sty["panel"] != "none" and by + bw + 0.6 < d and not lwin:
            add("wall_panel", 0.0, by - 0.6, 0.06, bw + 1.2, min(2.6, H - 0.3), sty["panel_color"], rot=90, variant=sty["panel"])
        add("bed", 0.07, by, 2.05, bw, 1.0, sty["bedding"], rot=90, variant=sty["bed"], frame=wood, throw=sty["throw"])
        add("nightstand", 0.07, by - 0.5, 0.45, 0.45, 0.55, wood)
        add("nightstand", 0.07, by + bw + 0.05, 0.45, 0.45, 0.55, wood)
        add("lamp", 0.14, by - 0.42, 0.3, 0.3, 0.55, "#F3E3C3", on=True, base=0.55)
        add("lamp", 0.14, by + bw + 0.13, 0.3, 0.3, 0.55, "#F3E3C3", on=True, base=0.55) if big else None
        add("rug", 1.2, by - 0.4, 1.9, bw + 0.8, 0.01, rug)
        if big and w >= 4.2:
            add("bench", 2.17, by + 0.15, 0.45, bw - 0.3, 0.45, sty["throw"], rot=90)
        wc = sty["cab"] if sty["cab"] != "#F8F8F6" else "#EDEBE6"
        if rwin:   # window in the right wall: wardrobe along the corridor wall instead
            add("wardrobe", 0.35, d - 0.62, min(2.2, w - 1.9), 0.6, min(2.4, H - 0.4), wc, rot=180)
        else:
            add("wardrobe", w - 0.62, 0.25, 0.6, min(2.4, d - 1.6), min(2.4, H - 0.4), wc, rot=270)
        if big:
            add("armchair", w - 1.75 - (0.7 if not rwin else 0), 0.2, 0.8, 0.8, 0.8, fabric, rot=315)
        elif w >= 3.4:
            add("desk", w - 1.6, 0.05, 1.0, 0.55, 0.76, wood)
            add("chair", w - 1.35, 0.65, 0.5, 0.5, 0.9, accent)
        add("art", 0.03, by + bw / 2 - 0.45, 0.03, 0.9, 0.6, art[0], rot=90, base=1.45) if sty["panel"] == "none" and not lwin else None
        add("plant", 0.6 if by > 1 else w - 1.2, 0.1, 0.4, 0.4, 1.1, "#4E7A4A")
        add("ceiling_light", w / 2 - 0.3, d / 2 - 0.3, 0.6, 0.6, 0.25, accent, on=True, base=H - 0.55, variant=light) if light in ("crystal", "iron") and big else None
    elif t in ("living", "lounge", "drawing"):
        sofa = sty["sofa"]
        # the living room opens to the dining room on its left: the TV (or fireplace) goes on the solid part by the window
        L = min(1.8, solid - 0.1) if t == "living" else 1.8
        zc = (0.15 + L / 2) if t == "living" else d / 2
        sw = min(2.6, w - 1.4, max(1.8, 2 * zc + 0.2) if t == "living" else 9)
        add("sofa", w - 1.0, max(0.15, zc - sw / 2), 0.95, sw, 0.85, fabric, rot=270, variant=sofa)
        add("art", w - 0.04, max(0.2, zc - 0.55), 0.03, 1.1, 0.75, art[0], rot=270, base=1.35) if not rwin else None
        add("coffee_table", w - 2.3, max(0.3, zc - 0.5), 0.7, 1.0, 0.42, "#E6E1D8" if sofa not in ("rustic", "chesterfield", "velvet") else wood)
        add("rug", w - 3.1, max(0.15, zc - 1.3), 2.5, 2.6, 0.01, rug)
        fire = sty["fireplace"] and t == "living"
        if t == "drawing":
            add("sofa", 0.1, max(0.6, d / 2 - sw / 2), 0.95, sw, 0.85, fabric, rot=90, variant=sofa)
            add("armchair", w / 2 - 0.4, 0.15, 0.8, 0.8, 0.85, accent, rot=0)
        elif fire:
            add("fireplace", 0.02, zc - min(0.8, L / 2), 0.45, min(1.6, L), 1.15, "#EFEAE0" if sofa == "chesterfield" else "#E3D2B8", rot=90)
            add("art", 0.03, zc - 0.55, 0.03, 1.1, 0.8, art[1], rot=90, base=1.55)
            add("armchair", 1.3, zc + 0.9, 0.8, 0.8, 0.85, accent, rot=135)
        else:
            if sty["panel"] in ("slats", "walnut", "jaali") and not lwin:
                add("wall_panel", 0.0, max(0.15, zc - L / 2 - 0.2), 0.06, L + 0.4 if t != "living" else L, min(2.6, H - 0.3), sty["panel_color"], rot=90, variant=sty["panel"])
            add("tv_unit", 0.07, zc - L / 2, 0.45, L, 0.5, wood, rot=90)
            add("tv", 0.1, zc - min(1.5, L - 0.1) / 2, 0.06, min(1.5, L - 0.1), 0.85, "#111111", rot=90, base=1.0)
            add("armchair", w - 2.6, zc + 0.75, 0.8, 0.8, 0.8, accent, rot=225)
        add("plant", w - 0.55, d - 1.2 if t == "living" else 0.1, 0.45, 0.45, 1.5, "#4E7A4A")
        add("floor_lamp", 0.5, d - 0.6, 0.35, 0.35, 1.6, "#2B2B2B", on=True) if t == "lounge" else add("floor_lamp", w - 0.5, max(0.15, zc + sw / 2 + 0.05), 0.35, 0.35, 1.6, "#2B2B2B", on=True)
        if light in ("crystal", "iron", "ring", "cluster"):
            add("ceiling_light", w - 2.4, max(0.2, zc - 0.45), 0.9, 0.9, 0.5, accent, on=True, base=H - 0.85, variant=light)
    elif t == "dining":
        tw = min(2.2, w - 1.6)
        n = 3 if tw > 1.7 else 2
        add("rug", (w - tw) / 2 - 0.5, d / 2 - 1.3, tw + 1.0, 2.6, 0.01, rug) if sty["rug"] else None
        add("dining_table", (w - tw) / 2, d / 2 - 0.5, tw, 1.0, 0.76, wood)
        for k in range(n):
            off = (w - tw) / 2 + 0.2 + k * (tw - 0.4) / max(1, n - 1) - 0.22
            add("chair", off, d / 2 - 1.05, 0.45, 0.45, 0.95, fabric, rot=0, variant="dining")
            add("chair", off, d / 2 + 0.6, 0.45, 0.45, 0.95, fabric, rot=180, variant="dining")
        add("sideboard", w / 2 - min(1.8, w - 0.6) / 2, 0.05, min(1.8, w - 0.6), 0.45, 0.85, wood)
        add("ceiling_light", w / 2 - 0.45, d / 2 - 0.45, 0.9, 0.9, 0.4, "#C9A35C", on=True, base=H - 0.95, variant=light)
    elif t == "kitchen":
        cab, top, island = sty["cab"], sty["top"], sty["island"]
        ww = min(w - 0.8, 1.8)                          # the window over the sink (raised sill, counter below it)
        wl, wr = w / 2 - ww / 2 - 0.05, w / 2 + ww / 2 + 0.05
        hob = wr + 0.1 if wr + 0.8 <= w - 0.1 else max(0.7, wl - 0.75)
        add("counter", 0, 0, w, 0.62, 0.9, cab, top=top)
        add("counter", 0, 0.62, 0.62, min(2.2, d - 1.6), 0.9, cab, top=top, rot=90) if not lwin else None
        add("sink", w / 2 - 0.3, 0.06, 0.6, 0.45, 0.02, "#9EA4A8", base=0.9)
        add("hob", hob, 0.06, 0.6, 0.5, 0.02, "#151515", base=0.9)
        add("hood", hob - 0.1, 0.02, 0.8, 0.5, 0.45, "#D8D8D6" if not sty["arch"] else "#E8DCC6", base=1.55)
        # wall cabinets and splashback either side of the window, clear of the hood
        segs = [(0.25, wl), (wr, w - 0.25)]
        for a, b in segs:
            for x0, x1 in ((a, min(b, hob - 0.12)), (max(a, hob + 0.72), b)) if a <= hob <= b else ((a, b),):
                if x1 - x0 > 0.45:
                    add("upper_cabinets", x0, 0, x1 - x0, 0.35, 0.75, cab, base=1.55)
            if b - a > 0.3:
                add("backsplash", a, 0, b - a, 0.02, 0.6, top, base=0.92)
        add("fridge", w - 0.75, 0.62, 0.72, 0.7, 2.0, "#BFC3C6" if cab in ("#F4F2EE", "#F6F6F4", "#F8F8F6") else cab) if solid > 1.4 or not rwin else None
        if w > 3.0 and d > 3.4:
            add("island", w / 2 - 0.9, d / 2 - 0.1, 1.8, 0.9, 0.9, island, top=top)
            for k in range(3):
                add("stool", w / 2 - 0.75 + k * 0.6, d / 2 + 0.95, 0.42, 0.42, 0.75, fabric, rot=180)
            add("pendant", w / 2 - 0.55, d / 2 + 0.1, 0.3, 0.3, 0.3, accent, on=True, base=H - 1.2)
            add("pendant", w / 2 + 0.25, d / 2 + 0.1, 0.3, 0.3, 0.3, accent, on=True, base=H - 1.2)
    elif t == "bath":
        tub = sty["tub"] and w >= 1.9 and d >= 3.2 and "ensuite" in room["tags"]
        add("vanity", 0.1, 0.05, min(1.4 if tub else 1.2, w - 0.3), 0.5, 0.85, sty["cab"], top=sty["top"])
        add("mirror", 0.2, 0.02, max(0.4, min(1.0, w - 1.15)), 0.04, 0.85, "#C9D3D8", base=1.15, variant="arch" if sty["arch"] or sty["light"] == "crystal" else "")
        add("wc", w - 0.55, d / 2 - 0.2, 0.4, 0.65, 0.4, "#FFFFFF", rot=270)
        if tub:
            add("bathtub", 0.15, d - 1.95, 0.8, 1.7, 0.6, "#FFFFFF" if sty["accent"] != "#1F2E4A" else "#1F2E4A", rot=90)
        elif d > 2.2:
            add("shower", 0.05, d - 1.9, min(1.0, w - 0.7), 0.95, 2.0, "#BCD6DF")
        add("towel", w - 0.06, 0.5, 0.04, 0.5, 0.7, sty["throw"], rot=270, base=0.9)
    elif t == "study":
        shelf = sty["accent_wall"] if sty["accent_wall"] == "#1F2E4A" else wood
        add("desk", w / 2 - 0.8, 0.15, 1.6, 0.75, 0.76, wood)
        add("chair", w / 2 - 0.25, 0.95, 0.55, 0.55, 1.0, "#3A2A20", rot=180, variant="office")
        add("bookshelf", 0.02, 0.4, 0.38, d - 1.2, min(2.5, H - 0.3), shelf, rot=90) if not lwin else None
        add("bookshelf", w - 0.4, 0.4, 0.38, d - 1.2, min(2.5, H - 0.3), shelf, rot=270) if not rwin else None
        add("bookshelf", 0.5, d - 0.4, w - 2.0, 0.38, min(2.5, H - 0.3), shelf, rot=180) if lwin or rwin else None
        add("armchair", w / 2 - 0.4, d - 1.5, 0.8, 0.8, 0.85, fabric if sty["sofa"] == "chesterfield" else accent)
        add("rug", w / 2 - 1.0, 0.6, 2.0, 1.6, 0.01, rug)
        add("lamp", w / 2 + 0.45, 0.22, 0.3, 0.3, 0.45, "#3E5C4C", on=True, base=0.76)
        add("ceiling_light", w / 2 - 0.3, d / 2 - 0.3, 0.6, 0.6, 0.4, accent, on=True, base=H - 0.85, variant=light) if light in ("crystal", "iron") else None
    elif t == "closet":
        add("wardrobe", 0.02, 0.1, 0.6, d - 1.3, min(2.4, H - 0.3), wood, rot=90, variant="open")
        add("wardrobe", w - 0.62, 0.1, 0.6, d - 1.3, min(2.4, H - 0.3), wood, rot=270, variant="open")
        add("ottoman", w / 2 - 0.35, d / 2 - 0.35, 0.7, 0.7, 0.45, fabric)
    elif t == "stairs":
        add("stairs", 0.15, 0.2, w - 0.3, d - 0.5, H + 0.25, "#E8E3DA", steps=max(17, round((H + 0.25) / 0.18)), rail=wood)
    elif t == "laundry":
        add("washer", 0.1, 0.05, 0.6, 0.6, 0.85, "#F5F5F5")
        add("washer", 0.75, 0.05, 0.6, 0.6, 0.85, "#F5F5F5") if w > 1.6 else None
        add("shelf", w - 0.45, 0.6, 0.4, 1.2, 1.8, "#D9D4CB", rot=270)
    elif t == "store":
        add("shelf", 0.05, 0.1, 0.4, d - 0.8, 2.1, "#CFC8BC", rot=90)
    elif t == "servant":
        add("bed", 0.05, 0.3, 1.95, 1.0, 0.6, "#E8E4DC", rot=90, variant="simple", frame="#8C7A66", throw="#9FA6A0")
        add("wardrobe", w - 0.6, 0.2, 0.55, 1.2, 2.0, "#B9A88E", rot=270)
    elif t == "corridor":
        if room["w"] > 4 and "stairs" not in room["tags"]:
            add("console", 0.6, 0.05, 1.2, 0.35, 0.8, wood)
            add("art", 0.75, 0.01, 0.9, 0.03, 0.65, art[1], base=1.35)
        add("plant", 0.25, 0.1, 0.35, 0.35, 1.0, "#4E7A4A")
    return [i for i in items if i]


def plan_for_unit(uid: str) -> dict:
    u = society.find_unit(uid)
    if not u:
        raise HTTPException(404, "Home not found")
    return {**build_plan(*_layout_key(u)), "unit_id": uid}


def all_layouts() -> list[dict]:
    seen = {}
    for us in society.UNITS.values():
        for u in us:
            seen.setdefault(_layout_key(u), u["id"])
    return [{"key": f"{k[0]}-{k[1]}-{k[2]}", "building_id": k[0], "bedrooms": k[1], "area_sqft": k[2], "example_unit": v}
            for k, v in sorted(seen.items())]


router = APIRouter(prefix="/api/plans")


@router.get("")
def list_plans():
    return all_layouts()


@router.get("/unit/{uid}")
def get_plan(uid: str):
    return plan_for_unit(uid)
