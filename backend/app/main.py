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
from . import plans  # noqa: E402
from . import tour  # noqa: E402
from . import llm  # noqa: E402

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
app.include_router(plans.router)
if not (os.getenv("SPACE_ID") or os.getenv("VERCEL")):  # the video-kit export writes files: never on a public host
    app.include_router(tour.router)

@app.get("/api/health")
def health():
    return {"status": "ok", "assistant": llm.provider(), "model": llm.model_name()}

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


# ---------------------------------------------------------------- AI tools
from . import tools  # noqa: E402


@app.get("/api/tools/estimate/options")
def estimate_options():
    m = tools.model()
    return {"localities": list(tools.LOCALITIES), "model": {"training_rows": m.n, "test_error_pct": round(m.test_mape * 100, 1)},
            "prefill": {p["id"]: {"locality": tools.locality_for(p), "type": p["type"], "area_sqft": p["area_sqft"],
                                  "bedrooms": p["bedrooms"], "bathrooms": p["bathrooms"], "price_pkr": p["price_pkr"],
                                  "name": p["name"]} for p in PROPERTIES}}


class EstimateRequest(BaseModel):
    locality: str
    type: str = Field(pattern="^(apartment|house)$")
    area_sqft: float = Field(ge=200, le=20000)
    bedrooms: int = Field(ge=0, le=12)
    bathrooms: int = Field(ge=1, le=12)
    age_years: int = Field(default=5, ge=0, le=80)
    parking: bool = True


@app.post("/api/tools/estimate")
def estimate(body: EstimateRequest):
    try:
        return tools.estimate_price(body.locality, body.type, body.area_sqft, body.bedrooms, body.bathrooms,
                                    body.age_years, body.parking)
    except ValueError as e:
        raise HTTPException(422, str(e))


class InvestRequest(BaseModel):
    price: float = Field(gt=0, le=1e11)
    monthly_rent: float = Field(ge=0, le=1e9)
    down_payment_pct: float = Field(default=30, ge=0, le=100)
    loan_rate_pct: float = Field(default=14, ge=0, le=60)
    loan_years: int = Field(default=15, ge=1, le=30)
    maintenance_pct: float = Field(default=1, ge=0, le=20)
    vacancy_pct: float = Field(default=8, ge=0, le=100)
    tax_and_fees_pct: float = Field(default=0.5, ge=0, le=20)
    management_pct: float = Field(default=0, ge=0, le=50)
    appreciation_pct: float = Field(default=7, ge=-20, le=50)
    hold_years: int = Field(default=5, ge=1, le=30)
    closing_costs_pct: float = Field(default=3, ge=0, le=20)


@app.get("/api/tools/invest/defaults/{pid}")
def invest_defaults(pid: str):
    p = _find(pid)
    return {"price": p["price_pkr"], "monthly_rent": tools.default_rent(p), "name": p["name"]}


@app.post("/api/tools/invest")
def invest(body: InvestRequest):
    return tools.investment(**body.model_dump())


class RecommendRequest(BaseModel):
    query: str = Field(min_length=2, max_length=500)


@app.post("/api/tools/recommend")
def recommend(body: RecommendRequest):
    # every home in the society (152 units), not just the three stand-alone listings
    return tools.recommend(body.query, list(society.UNIT_INDEX.values()))


class DesignRequest(BaseModel):
    style: str = Field(max_length=40)
    room: str = Field(default="living room", max_length=60)
    prompt: str = Field(default="", max_length=300)
    room_sqft: float = Field(default=200, ge=40, le=3000)
    image_path: str | None = Field(default=None, max_length=200)   # a photo the site serves, e.g. /generated/interiors/...
    image_data: str | None = Field(default=None, max_length=6_000_000)  # an uploaded photo as a data: URL (JPEG/PNG/WebP)


def _design_image(body: DesignRequest) -> tuple[str, bytes] | None:
    import base64
    import binascii
    import re as _re

    if body.image_data:
        m = _re.match(r"data:(image/(?:jpeg|png|webp));base64,(.+)$", body.image_data, _re.S)
        if not m:
            raise HTTPException(422, "Photo must be a JPEG, PNG or WebP image")
        try:
            return m.group(1), base64.b64decode(m.group(2), validate=True)
        except binascii.Error:
            raise HTTPException(422, "Photo data is not valid base64")
    if body.image_path:
        return llm.load_public_image(body.image_path)
    return None


@app.post("/api/tools/design")
def design(body: DesignRequest):
    return tools.design(body.style, body.room, body.prompt, body.room_sqft, image=_design_image(body))


# ---------------------------------------------------------------- Noor Vista price model
from . import valuation  # noqa: E402


@app.get("/api/tools/estimate/society/options")
def society_estimate_options():
    blds = []
    for b in society.SOCIETY["buildings"]:
        us = society.UNITS[b["id"]]
        types = sorted({(u["bedrooms"], u["area_sqft"]) for u in us})
        blds.append({"id": b["id"], "name": b["name"], "kind": b["kind"], "floors": b.get("floors") if b["kind"] != "villa" else None,
                     "unit_types": [{"bedrooms": bd, "area_sqft": sq} for bd, sq in types]})
    return {"buildings": blds, "model": valuation.model().info(), "ai": llm.label()}


class SocietyEstimateRequest(BaseModel):
    building: str = Field(max_length=20)
    bedrooms: int = Field(ge=0, le=10)
    area_sqft: float = Field(ge=200, le=20000)
    floor: int | None = Field(default=None, ge=1, le=40)
    view: str | None = Field(default=None, max_length=30)


@app.post("/api/tools/estimate/society")
def society_estimate(body: SocietyEstimateRequest):
    try:
        est = valuation.model().estimate(body.building, body.bedrooms, body.area_sqft, body.floor, body.view)
    except ValueError as e:
        raise HTTPException(422, str(e))
    est["explanation"], est["explained_by"] = valuation.explain(est)
    return est


# ---------------------------------------------------------------- AI property agent
from fastapi.responses import StreamingResponse  # noqa: E402

from . import agent  # noqa: E402


class AgentTurn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(max_length=4000)


class AgentRequest(BaseModel):
    message: str = Field(min_length=1, max_length=800)
    history: list[AgentTurn] = Field(default_factory=list, max_length=30)
    session_id: str = Field(default="", max_length=64)


@app.post("/api/agent")
def run_agent(body: AgentRequest):
    """Streams the agent's steps as NDJSON, one event per line."""
    return StreamingResponse(agent.run(body.message, [t.model_dump() for t in body.history], body.session_id),
                             media_type="application/x-ndjson", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/agent/tools")
def agent_tools():
    mode, model = agent.provider()
    return {"tools": agent.tool_catalog(), "mode": mode, "model": model, "chain": llm.chain()}


class VisitConfirm(BaseModel):
    unit_id: str = Field("", max_length=40)
    slot: str = Field("", max_length=32)


@app.post("/api/agent/visits/{vid}/confirm")
def confirm_visit(vid: str, body: VisitConfirm | None = None):
    v = agent.confirm_visit(vid, body.unit_id if body else "", body.slot if body else "")
    if not v:
        raise HTTPException(404, "Visit draft not found")
    return v


@app.get("/api/agent/shortlist")
def get_shortlist(session_id: str = ""):
    return {"homes": agent.shortlist(session_id)}


# ---------------------------------------------------------------------------
# One-host deployment: when the built website is present (frontend/dist), serve it too, so the site and the
# API share one address (a Hugging Face Space). Locally the Vite dev server serves the site instead.
from fastapi.responses import FileResponse  # noqa: E402

_DIST = Path(os.getenv("FRONTEND_DIST", Path(__file__).resolve().parents[2] / "frontend" / "dist")).resolve()

if (_DIST / "index.html").exists():

    @app.get("/{path:path}", include_in_schema=False)
    def site(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Not found")
        f = (_DIST / path).resolve()
        if path and f.is_file() and _DIST in f.parents:
            immutable = path.startswith(("assets/", "generated/", "walkthroughs/"))
            return FileResponse(f, headers={"Cache-Control": "public, max-age=31536000, immutable" if immutable else "no-cache"})
        return FileResponse(_DIST / "index.html", headers={"Cache-Control": "no-cache"})
