import json
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from . import assistant  # noqa: E402  (reads env vars set above)
from . import society  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data" / "properties.json"
PROPERTIES = json.loads(DATA.read_text(encoding="utf-8"))

app = FastAPI(title="PropVision AI API")
app.add_middleware(
    CORSMiddleware,
    # Add the deployed frontend URL via FRONTEND_ORIGINS (comma-separated).
    allow_origins=["http://localhost:5173", *filter(None, os.getenv("FRONTEND_ORIGINS", "").split(","))],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(society.router)

@app.get("/api/health")
def health():
    return {"status": "ok", "assistant": os.getenv("LLM_PROVIDER", "demo")}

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

def _find(pid: str) -> dict:
    for p in PROPERTIES:
        if p["id"] == pid:
            return p
    unit = society.find_unit(pid)  # society units can be asked about like listings
    if unit:
        return unit
    raise HTTPException(404, "Property not found")


@app.get("/api/properties/{pid}")
def get_property(pid: str):
    return _find(pid)


class Turn(BaseModel):
    role: str
    content: str = Field(max_length=4000)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    history: list[Turn] = Field(default_factory=list, max_length=20)


@app.post("/api/properties/{pid}/ask")
def ask_about_property(pid: str, body: AskRequest):
    return assistant.ask(_find(pid), body.question, [t.model_dump() for t in body.history])
