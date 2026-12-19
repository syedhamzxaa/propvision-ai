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

OPEN_TO_CORRIDOR = {"living", "dining", "lounge", "kitchen"}   # wide openings, no door leaf
OPEN_BETWEEN = {frozenset({"kitchen", "dining"}), frozenset({"dining", "living"}), frozenset({"kitchen", "living"}),
                frozenset({"drawing", "dining"})}

# Wall paint and floor per room type, varied per building so homes feel different.
PALETTES = {
    "crest":      {"wall": "#E9E5DE", "accent": "#5B6770", "wood": "#8A6A4F", "fabric": "#C9BFB0"},
    "pinewood":   {"wall": "#EFE6D8", "accent": "#2F4A3E", "wood": "#7A5235", "fabric": "#3E5C4C"},
    "hillview":   {"wall": "#ECEAE4", "accent": "#7C8C7A", "wood": "#9C7A55", "fabric": "#B8B2A2"},
    "courtyard":  {"wall": "#F1E9DD", "accent": "#A0663F", "wood": "#8B5E3C", "fabric": "#D7C3A5"},
    "orchid":     {"wall": "#F4F1EC", "accent": "#8E7AA8", "wood": "#C2A382", "fabric": "#D9D2E3"},
    "manor":      {"wall": "#E8E2D6", "accent": "#1F2F4A", "wood": "#5C3B24", "fabric": "#2C3E5C"},
    "terracotta": {"wall": "#F0E2CF", "accent": "#B5562E", "wood": "#7B4A2A", "fabric": "#C98B5E"},
    "garden":     {"wall": "#EDEAE2", "accent": "#5E7D5A", "wood": "#8C6A48", "fabric": "#A8B79A"},
    "garden-east": {"wall": "#EFE8DC", "accent": "#7A5C3E", "wood": "#6E4B30", "fabric": "#C8B08C"},
}
ROOM_WALL = {"bath": "#E6E9EA", "kitchen": "#F3F1EC", "corridor": None, "stairs": None, "store": "#E4E1DA",
             "laundry": "#E4E7E8", "servant": "#E7E3DA"}
ROOM_FLOOR = {"bath": ("tile", "#D9DADA"), "kitchen": ("tile", "#CFCAC2"), "laundry": ("tile", "#CFCFCF"),
              "living": ("marble", "#E8E3DA"), "dining": ("marble", "#E8E3DA"), "drawing": ("marble", "#E3DDD2"),
              "corridor": ("marble", "#E8E3DA"), "stairs": ("marble", "#E8E3DA"), "store": ("tile", "#C9C5BE"),
              "servant": ("tile", "#CBC6BD")}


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
    pal = PALETTES.get(bid, PALETTES["crest"])
    inner_d = D - CORRIDOR
    back_d = round(inner_d * 0.48, 2)
    rows_y = [(0.0, back_d), (back_d + CORRIDOR, D)]
    levels = []
    for li, rows in enumerate(levels_t):
        rooms, walls = [], []
        z = li * (CEILING + 0.25)
        corridor = {"id": f"L{li}-corridor", "type": "corridor", "label": "Corridor" if n == 1 or li else "Entrance hall",
                    "x": 0.0, "y": back_d, "w": W, "d": CORRIDOR}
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
                        ww, sill, hh = 0.6, 1.6, 0.6
                    elif big and edge == "front":
                        ww, sill, hh = min(room["w"] - 0.8, 3.6), 0.05, 2.4   # floor-to-ceiling glazing to the view
                    else:
                        ww, sill, hh = min(room["w"] - 0.8, 1.8), 0.9, 1.4
                    ops.append({"type": "window", "at": _r(room["x"] + room["w"] / 2 - ww / 2), "w": _r(ww), "sill": sill, "h": hh})
            else:
                if edge == "left" and li == 0:
                    ops.append({"type": "door", "at": _r(back_d + CORRIDOR / 2 - 0.55), "w": 1.1, "sill": 0, "h": DOOR_H, "entrance": True})
                for row in row_rooms:
                    room = row[0] if edge == "left" else row[-1]
                    if room["type"] in ("bedroom", "living", "lounge", "drawing", "study", "kitchen"):
                        ww = min(room["d"] - 1.2, 1.5)
                        ops.append({"type": "window", "at": _r(room["y"] + room["d"] / 2 - ww / 2), "w": _r(ww), "sill": 0.9, "h": 1.4})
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
                    ops.append({"type": "opening", "at": _r(room["x"] + room["w"] / 2 - ow / 2), "w": _r(ow), "sill": 0, "h": 2.4})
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
                    ow = a["d"] - 0.8
                    ops.append({"type": "opening", "at": 0.4, "w": _r(ow), "sill": 0, "h": 2.4})
                elif ("ensuite" in b["tags"] and a["type"] in ("bedroom", "closet")) or (b["type"] == "closet") or (a["type"] == "closet" and b["type"] == "bath"):
                    corridor_side = a["row"] == "back"
                    at = a["d"] - DOOR_W - 0.3 if corridor_side else 0.3
                    ops.append({"type": "door", "at": _r(at), "w": DOOR_W - 0.1, "sill": 0, "h": DOOR_H})
                walls.append({"x1": x, "y1": a["y"], "x2": x, "y2": _r(a["y"] + a["d"]), "t": INT, "ext": False, "openings": ops})

        for room in rooms:
            room["area_m2"] = _r(room["w"] * room["d"])
            room["wall_color"] = ROOM_WALL.get(room["type"]) or pal["wall"]
            if room["type"] in ("bedroom",) and "master" in room["tags"]:
                room["wall_color"] = pal["accent"] if bid in ("manor", "pinewood") else pal["wall"]
            if room["type"] == "study":
                room["wall_color"] = pal["accent"]
            room["floor"], room["floor_color"] = ROOM_FLOOR.get(room["type"], ("wood", pal["wood"]))
            room["furniture"] = _furnish(room, pal)
        levels.append({"index": li, "name": ["Ground floor", "First floor", "Second floor"][li] if n > 1 else "Apartment",
                       "z": _r(z), "rooms": rooms, "walls": walls})
    return {"key": f"{bid}-{beds}-{area_sqft}", "building_id": bid, "bedrooms": beds, "area_sqft": area_sqft,
            "width": W, "depth": D, "ceiling": CEILING, "palette": pal, "levels": levels,
            "note": "Illustrative layout generated for a fictional sample home; sizes are to scale."}


# ----------------------------------------------------------------- furniture
def _furnish(room: dict, pal: dict) -> list[dict]:
    """Furniture in room-local metres: lx along the room's width, ly from its outside (window) wall inward.
    Converted to plan x/y here. rot is the facing direction in degrees (0 = facing the corridor)."""
    w, d, t = room["w"], room["d"], room["type"]
    back = room.get("row") != "front"
    items: list[dict] = []

    def add(kind, lx, ly, iw, idp, h, color, rot=0, **kw):
        if lx < 0 or ly < 0 or lx + iw > w + 1e-6 or ly + idp > d + 1e-6:
            return
        cx, cy = lx + iw / 2, ly + idp / 2
        x = room["x"] + cx
        y = room["y"] + (cy if back else d - cy)
        r = rot if back else (rot + 180) % 360
        items.append({"kind": kind, "x": _r(x), "y": _r(y), "w": _r(iw), "d": _r(idp), "h": h, "rot": r, "color": color, **kw})

    wood, fabric, accent = pal["wood"], pal["fabric"], pal["accent"]
    if t == "bedroom":
        big = "master" in room["tags"]
        bw = 1.8 if big else (1.5 if w >= 3.2 else 1.1)
        by = max(0.2, d * 0.42 - 1.0)
        add("bed", 0.05, by, 2.05, bw, 1.0, fabric, rot=90)          # headboard against the left wall
        add("nightstand", 0.05, by - 0.5, 0.45, 0.45, 0.55, wood)
        add("nightstand", 0.05, by + bw + 0.05, 0.45, 0.45, 0.55, wood)
        add("lamp", 0.12, by - 0.42, 0.3, 0.3, 0.55, "#F3E3C3", on=True, base=0.55)
        add("rug", 1.1, by - 0.35, 1.6, bw + 0.7, 0.01, "#BFB4A3")
        add("wardrobe", w - 0.62, 0.25, 0.6, min(2.4, d - 1.6), 2.3, wood, rot=270)
        if w >= 3.4:
            add("desk", w - 1.6, 0.05, 1.0, 0.55, 0.76, wood)
            add("chair", w - 1.35, 0.65, 0.5, 0.5, 0.9, accent)
        add("plant", 0.6 if by > 1 else w - 1.2, 0.1, 0.4, 0.4, 1.1, "#4E7A4A")
    elif t in ("living", "lounge", "drawing"):
        sw = min(2.6, w - 1.4)
        add("sofa", w - 1.0, max(0.6, d / 2 - sw / 2), 0.95, sw, 0.85, fabric, rot=270)
        add("coffee_table", w - 2.25, d / 2 - 0.5, 0.7, 1.0, 0.42, "#E6E1D8" if t != "drawing" else wood)
        add("rug", w - 3.0, d / 2 - 1.2, 2.4, 2.4, 0.01, "#8C7B66" if t == "drawing" else "#CFC6B6")
        if t == "drawing":
            add("sofa", 0.1, max(0.6, d / 2 - sw / 2), 0.95, sw, 0.85, fabric, rot=90)
        else:
            add("tv_unit", 0.05, max(0.5, d / 2 - 0.9), 0.45, 1.8, 0.5, wood, rot=90)
            add("tv", 0.08, max(0.65, d / 2 - 0.75), 0.06, 1.5, 0.85, "#111111", rot=90, base=0.9)
            add("armchair", w - 2.5, max(0.2, d / 2 - 1.75), 0.8, 0.8, 0.8, accent, rot=0)
        add("plant", w - 0.55, 0.1, 0.45, 0.45, 1.4, "#4E7A4A")
        add("floor_lamp", w - 0.5, d - 0.6, 0.35, 0.35, 1.6, "#2B2B2B", on=True)
    elif t == "dining":
        tw = min(2.0, w - 1.6)
        add("dining_table", (w - tw) / 2, d / 2 - 0.5, tw, 1.0, 0.76, wood)
        for k in range(3 if tw > 1.7 else 2):
            off = (w - tw) / 2 + 0.2 + k * (tw - 0.4) / max(1, (3 if tw > 1.7 else 2) - 1) - 0.22
            add("chair", off, d / 2 - 1.05, 0.45, 0.45, 0.95, fabric, rot=0)
            add("chair", off, d / 2 + 0.6, 0.45, 0.45, 0.95, fabric, rot=180)
        add("sideboard", 0.05, 0.05, min(1.8, w - 0.6), 0.45, 0.85, wood)
        add("pendant", w / 2 - 0.3, d / 2 - 0.3, 0.6, 0.6, 0.3, "#C9A35C", on=True, base=CEILING - 0.9)
    elif t == "kitchen":
        add("counter", 0, 0, w, 0.62, 0.9, "#F4F2EE", top="#3A3A3A")
        add("upper_cabinets", 0.3, 0, w - 0.6, 0.35, 0.7, "#F4F2EE", base=1.5)
        add("counter", 0, 0.62, 0.62, min(2.2, d - 1.6), 0.9, "#F4F2EE", top="#3A3A3A", rot=90)
        add("fridge", w - 0.75, 0.62, 0.72, 0.7, 1.9, "#BFC3C6")
        add("hob", w / 2 - 0.3, 0.06, 0.6, 0.5, 0.02, "#151515", base=0.9)
        add("sink", 0.9, 0.06, 0.6, 0.45, 0.02, "#9EA4A8", base=0.9)
        if w > 3.0 and d > 3.4:
            add("island", w / 2 - 0.8, d / 2, 1.6, 0.85, 0.9, accent, top="#E9E6E0")
    elif t == "bath":
        add("vanity", 0.1, 0.05, min(1.2, w - 0.3), 0.5, 0.85, "#F2F0EC", top="#D8D2C8")
        add("mirror", 0.2, 0.02, min(0.9, w - 0.5), 0.04, 0.8, "#C9D3D8", base=1.15)
        add("wc", w - 0.55, d / 2 - 0.2, 0.4, 0.65, 0.4, "#FFFFFF", rot=270)
        if d > 2.2:
            add("shower", 0.05, d - 1.9, min(1.0, w - 0.7), 0.95, 2.0, "#BCD6DF")
    elif t == "study":
        add("desk", w / 2 - 0.75, 0.15, 1.5, 0.7, 0.76, wood)
        add("chair", w / 2 - 0.25, 0.9, 0.55, 0.55, 1.0, "#3A2A20", rot=180)
        add("bookshelf", 0.02, 0.4, 0.38, d - 1.2, 2.3, wood, rot=90)
        add("bookshelf", w - 0.4, 0.4, 0.38, d - 1.2, 2.3, wood, rot=270)
        add("armchair", w / 2 - 0.4, d - 1.5, 0.8, 0.8, 0.85, accent)
        add("rug", w / 2 - 1.0, 0.6, 2.0, 1.6, 0.01, "#7A5A44")
    elif t == "closet":
        add("wardrobe", 0.02, 0.1, 0.6, d - 1.3, 2.3, wood, rot=90)
        add("wardrobe", w - 0.62, 0.1, 0.6, d - 1.3, 2.3, wood, rot=270)
        add("ottoman", w / 2 - 0.35, d / 2 - 0.35, 0.7, 0.7, 0.45, fabric)
    elif t == "stairs":
        add("stairs", 0.15, 0.2, w - 0.3, d - 0.5, CEILING + 0.25, "#E8E3DA", steps=17)
    elif t == "laundry":
        add("washer", 0.1, 0.05, 0.6, 0.6, 0.85, "#F5F5F5")
        add("washer", 0.75, 0.05, 0.6, 0.6, 0.85, "#F5F5F5") if w > 1.6 else None
        add("shelf", w - 0.45, 0.6, 0.4, 1.2, 1.8, "#D9D4CB", rot=270)
    elif t == "store":
        add("shelf", 0.05, 0.1, 0.4, d - 0.8, 2.1, "#CFC8BC", rot=90)
    elif t == "servant":
        add("bed", 0.05, 0.3, 1.95, 1.0, 0.6, "#9FA6A0", rot=90)
        add("wardrobe", w - 0.6, 0.2, 0.55, 1.2, 2.0, "#B9A88E", rot=270)
    elif t == "corridor":
        add("console", 0.6, 0.05, 1.2, 0.35, 0.8, wood) if room["w"] > 4 else None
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
