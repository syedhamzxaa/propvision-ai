import json
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

DATA = Path(__file__).resolve().parent.parent / "data" / "properties.json"
PROPERTIES = json.loads(DATA.read_text(encoding="utf-8"))

app = FastAPI(title="PropVision AI API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.get("/api/properties")
def list_properties(city: str | None = None, min_price: int | None = None,
                    max_price: int | None = None, bedrooms: int | None = None,
                    type: str | None = None, min_area: int | None = None,
                    max_area: int | None = None, q: str | None = None):
    items = PROPERTIES
    if city:
        items = [p for p in items if p["city"].lower() == city.lower()]
    if min_price is not None:
        items = [p for p in items if p["price_pkr"] >= min_price]
    if max_price is not None:
        items = [p for p in items if p["price_pkr"] <= max_price]
    if bedrooms is not None:
        items = [p for p in items if p["bedrooms"] == bedrooms]
    if type:
        items = [p for p in items if p["type"].lower() == type.lower()]
    if min_area is not None:
        items = [p for p in items if p["area_sqft"] >= min_area]
    if max_area is not None:
        items = [p for p in items if p["area_sqft"] <= max_area]
    if q:
        needle = q.lower()
        items = [p for p in items if needle in " ".join(
            [p["name"], p["city"], p["location"], p["type"]]).lower()]
    return items

@app.get("/api/properties/{pid}")
def get_property(pid: str):
    for p in PROPERTIES:
        if p["id"] == pid:
            return p
    raise HTTPException(404, "Property not found")
