"""Noor Vista Enclave: a FICTIONAL sample society (society -> buildings -> units).

Buildings come from data/society.json; units are generated deterministically from each
building's floors, unit mix and rate, so the numbers are stable between restarts.
Each unit is shaped like a listing (same keys as properties.json), so the listing
assistant can answer questions about a unit too.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from fastapi import APIRouter, HTTPException

DATA = Path(__file__).resolve().parent.parent / "data"
SOCIETY: dict = json.loads((DATA / "society.json").read_text(encoding="utf-8"))
LISTINGS: dict[str, dict] = {p["id"]: p for p in json.loads((DATA / "properties.json").read_text(encoding="utf-8"))}

# Interior image set -> existing 360° photo tour id.
TOUR_FOR_INTERIOR = {"hills": "p1", "city": "p2", "garden": "p3", "arches": "p4",
                     "pine": "p5", "lavender": "p6", "blush": "p7", "navy": "p8",
                     # per-building sets from the owner's interiors (closeups/interiors/)
                     "crest": "p1", "pinewood": "p5", "hillview": "p7", "manor": "p8",
                     "terracotta": "p4", "garden-east": "p3"}
LETTERS = "ABCDEFGH"


def _roll(key: str) -> float:
    return int(hashlib.sha1(key.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def _status(key: str) -> str:
    r = _roll(key)
    return "available" if r < 0.62 else "reserved" if r < 0.82 else "sold"


def _round_price(v: float) -> int:
    return int(round(v / 100_000) * 100_000)


def _society_ref(b: dict) -> dict:
    return {"id": SOCIETY["id"], "name": SOCIETY["name"], "building_id": b["id"], "building": b["name"],
            "location": SOCIETY["location"], "amenities": SOCIETY["amenities"], "nearby": SOCIETY["nearby"],
            "note": "Fictional sample society for demonstration only."}


def _unit_base(b: dict) -> dict:
    return {"city": SOCIETY["city"], "location": f"{SOCIETY['name']}, near Faisal Mosque", "facilities": b["facilities"],
            "images": [], "has_3d_tour": True, "is_sample": True, "building_id": b["id"], "society": _society_ref(b)}


def _apartment_units(b: dict) -> list[dict]:
    listing = LISTINGS.get(b.get("listing_id", ""))
    featured = None
    if listing:  # the listing is one specific unit of this building
        featured = (listing["society_unit"]["floor"], listing["society_unit"]["unit"])
    units = []
    for floor in range(1, b["floors"] + 1):
        for i, (beds, sqft) in enumerate(b["unit_types"]):
            letter = LETTERS[i]
            uid = f"nv-{b['id']}-{floor}{letter}"
            is_listing = featured == (floor, letter)
            price = listing["price_pkr"] if is_listing else _round_price(sqft * b["rate_per_sqft"] * (1 + 0.01 * (floor - 1)))
            interior = b["interior_by_beds"][str(beds)]
            corner = i in (0, len(b["unit_types"]) - 1)
            label = "Studio" if beds == 0 else f"{beds}-bed"
            units.append({
                **_unit_base(b),
                "id": uid,
                "name": f"Residence {floor}{letter}, {b['name']}",
                "type": "apartment",
                "bedrooms": beds,
                "bathrooms": max(1, beds),
                "area_sqft": sqft,
                "price_pkr": price,
                "floor": floor,
                "unit": letter,
                "position": i,
                "status": "available" if is_listing else _status(uid),
                "view": "Margalla Hills" if i % 2 == 0 else "Central park and lake",
                "interior": interior,
                "tour_id": TOUR_FOR_INTERIOR[interior],
                "listing_id": listing["id"] if is_listing else None,
                "description": (f"A {label} {'corner ' if corner else ''}apartment on floor {floor} of {b['name']}, "
                                f"facing the {'Margalla Hills' if i % 2 == 0 else 'central park and lake'}. "
                                "FICTIONAL SAMPLE UNIT in a fictional society: not a real property or offer."),
            })
    return units


def _villa_units(b: dict) -> list[dict]:
    units = []
    for n in range(1, b["villas"] + 1):
        uid = f"nv-{b['id']}-v{n}"
        units.append({
            **_unit_base(b),
            "id": uid,
            "name": f"{b['name']} · Villa {n}",
            "type": "house",
            "bedrooms": b["beds"],
            "bathrooms": b["beds"],
            "area_sqft": b["sqft"],
            "price_pkr": _round_price(b["sqft"] * b["rate_per_sqft"] * (1 + 0.03 * (n - 1))),
            "floor": None,
            "floors": b["floors"],
            "unit": f"V{n}",
            "position": n - 1,
            "status": "available" if b["villas"] == 1 else _status(uid),
            "view": "Private garden",
            "interior": b["interior"],
            "tour_id": TOUR_FOR_INTERIOR[b["interior"]],
            "listing_id": None,
            "description": (f"A {b['floors']}-storey, {b['beds']}-bedroom villa in {b['name']}. "
                            "FICTIONAL SAMPLE VILLA in a fictional society: not a real property or offer."),
        })
    return units


UNITS: dict[str, list[dict]] = {
    b["id"]: _villa_units(b) if b["kind"] == "villa" else _apartment_units(b) for b in SOCIETY["buildings"]
}
UNIT_INDEX: dict[str, dict] = {u["id"]: u for us in UNITS.values() for u in us}


def _summary(b: dict) -> dict:
    us = UNITS[b["id"]]
    avail = [u for u in us if u["status"] == "available"]
    beds = sorted({u["bedrooms"] for u in us})
    return {**b, "total_units": len(us), "available_units": len(avail),
            "price_from": min((u["price_pkr"] for u in avail), default=min(u["price_pkr"] for u in us)),
            "beds": beds}


def find_unit(uid: str) -> dict | None:
    return UNIT_INDEX.get(uid)


router = APIRouter(prefix="/api/society")


@router.get("")
def get_society():
    return {**{k: v for k, v in SOCIETY.items() if k != "buildings"},
            "buildings": [_summary(b) for b in SOCIETY["buildings"]]}


@router.get("/buildings/{bid}")
def get_building(bid: str):
    for b in SOCIETY["buildings"]:
        if b["id"] == bid:
            return {**_summary(b), "units": UNITS[bid]}
    raise HTTPException(404, "Building not found")


@router.get("/units")
def list_units(building: str | None = None, type: str | None = None, bedrooms: int | None = None,
               min_price: int | None = None, max_price: int | None = None, status: str | None = None,
               sort: str = "price"):
    """Every unit in the society, filtered (the Listings page)."""
    names = {b["id"]: b["name"] for b in SOCIETY["buildings"]}
    items = [u for us in UNITS.values() for u in us]
    if building:
        items = [u for u in items if u["building_id"] == building]
    if type:
        t = {"villa": "house", "villas": "house", "flat": "apartment", "apartments": "apartment"}.get(type.lower(), type.lower())
        items = [u for u in items if u["type"] == t]
    if bedrooms is not None:
        items = [u for u in items if (u["bedrooms"] >= bedrooms if bedrooms >= 5 else u["bedrooms"] == bedrooms)]
    if min_price is not None:
        items = [u for u in items if u["price_pkr"] >= min_price]
    if max_price is not None:
        items = [u for u in items if u["price_pkr"] <= max_price]
    if status:
        items = [u for u in items if u["status"] == status]
    order = {"price": lambda u: u["price_pkr"], "price-desc": lambda u: -u["price_pkr"],
             "size": lambda u: -u["area_sqft"]}.get(sort)
    if order:
        items = sorted(items, key=order)
    return [{**u, "building_name": names[u["building_id"]]} for u in items]


@router.get("/units/{uid}")
def get_unit(uid: str):
    u = find_unit(uid)
    if not u:
        raise HTTPException(404, "Unit not found")
    b = next(b for b in SOCIETY["buildings"] if b["id"] == u["building_id"])
    return {**u, "building": _summary(b)}
