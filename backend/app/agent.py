"""PropVision AI property agent.

An agent that plans its own steps: Claude decides which tools to call (search, compare, fair-price
check, investment maths, affordability, design ideas, visit requests), reads the results and calls
more tools until it can answer. Every step is streamed to the browser as it happens, so the user
sees what the agent did and on what data its answer rests.

- LLM_PROVIDER=anthropic -> Claude runs the loop (manual tool-use loop, official `anthropic` SDK).
- LLM_PROVIDER=gemini, or no provider set and GEMINI_API_KEY present -> Gemini runs the same loop
  (function calling over the REST API).
- otherwise, or if the API is unavailable -> an offline planner picks the tools with rules and
  runs the SAME tool functions, so the demo works without a key and the steps are real.

All homes are FICTIONAL sample units in Noor Vista Enclave, a fictional society.
"""

from __future__ import annotations

import json
import logging
import os
import re
import statistics
import time
import uuid
from collections.abc import Iterator
from datetime import date, datetime, timedelta

from . import assistant, society, tools

log = logging.getLogger("propvision.agent")

MODEL = assistant.MODEL
MAX_STEPS = 8            # model calls per user message (each may run several tools)
MAX_HISTORY_TURNS = 8
MAX_MESSAGE_CHARS = 800

BUILDINGS = {b["id"]: b for b in society.SOCIETY["buildings"]}
VIEWS = {"lake": "Central park and lake", "hills": "Margalla Hills", "garden": "Private garden"}

# In-memory demo stores (reset when the server restarts).
SHORTLIST: dict[str, list[str]] = {}
VISITS: dict[str, dict] = {}


# ---------------------------------------------------------------- helpers
def crore(v: float) -> str:
    if v >= 10_000_000:
        return f"PKR {v / 10_000_000:.2f} crore"
    if v >= 100_000:
        return f"PKR {v / 100_000:.1f} lakh"
    return f"PKR {v:,.0f}"


def _units() -> list[dict]:
    return list(society.UNIT_INDEX.values())


def _bname(u: dict) -> str:
    return BUILDINGS.get(u["building_id"], {}).get("name", u["building_id"])


def card(u: dict) -> dict:
    """Compact unit record: what the model reads and what the UI draws as a card."""
    return {
        "id": u["id"], "name": u["name"], "building_id": u["building_id"], "building": _bname(u),
        "type": u["type"], "bedrooms": u["bedrooms"], "bathrooms": u["bathrooms"], "area_sqft": u["area_sqft"],
        "price_pkr": u["price_pkr"], "price": crore(u["price_pkr"]),
        "price_per_sqft": round(u["price_pkr"] / u["area_sqft"]),
        "floor": u.get("floor"), "view": u.get("view"), "status": u["status"],
    }


def _find_unit(ref: str) -> dict | None:
    """Accepts an id (nv-crest-5A) or a loose reference like 'crest 5A' / 'manor v2'."""
    ref = (ref or "").strip()
    if ref in society.UNIT_INDEX:
        return society.UNIT_INDEX[ref]
    s = ref.lower().replace("residence", " ").replace("villa", " v")
    bid = next((b for b in sorted(BUILDINGS, key=len, reverse=True) if b.replace("-", " ") in s.replace("-", " ")), None)
    m = re.search(r"\b(v\s?\d+|\d{1,2}\s?[a-h])\b", s)
    if bid and m:
        uid = f"nv-{bid}-{m.group(1).replace(' ', '').upper().replace('V', 'v')}"
        return society.UNIT_INDEX.get(uid)
    return None


class ToolError(Exception):
    pass


def _need_unit(ref: str) -> dict:
    u = _find_unit(ref)
    if not u:
        raise ToolError(f"No unit '{ref}'. Use an id from search_homes, like nv-crest-5A or nv-manor-v1.")
    return u


# ---------------------------------------------------------------- tools
def t_search_homes(type: str | None = None, min_bedrooms: int | None = None, max_bedrooms: int | None = None,
                   min_price: float | None = None, max_price: float | None = None, building: str | None = None,
                   view: str | None = None, floor: str | None = None, only_available: bool = True,
                   sort: str = "best_value", limit: int = 6) -> dict:
    us = _units()
    applied = []
    if type in ("apartment", "house"):
        us = [u for u in us if u["type"] == type]; applied.append(type)
    if min_bedrooms is not None:
        us = [u for u in us if u["bedrooms"] >= min_bedrooms]; applied.append(f"≥{min_bedrooms} bed")
    if max_bedrooms is not None:
        us = [u for u in us if u["bedrooms"] <= max_bedrooms]; applied.append(f"≤{max_bedrooms} bed")
    if min_price:
        us = [u for u in us if u["price_pkr"] >= min_price]; applied.append(f"≥{crore(min_price)}")
    if max_price:
        us = [u for u in us if u["price_pkr"] <= max_price]; applied.append(f"≤{crore(max_price)}")
    if building:
        if building not in BUILDINGS:
            raise ToolError(f"Unknown building '{building}'. Valid: {', '.join(BUILDINGS)}.")
        us = [u for u in us if u["building_id"] == building]; applied.append(BUILDINGS[building]["name"])
    if view in VIEWS:
        us = [u for u in us if u.get("view") == VIEWS[view]]; applied.append(f"{view} view")
    if floor in ("high", "low"):
        tops = {b: BUILDINGS[b].get("floors", 1) for b in BUILDINGS}
        us = [u for u in us if u.get("floor") and ((u["floor"] > tops[u["building_id"]] / 2) == (floor == "high"))]
        applied.append(f"{floor} floor")
    if only_available:
        us = [u for u in us if u["status"] == "available"]; applied.append("available now")
    total = len(us)
    key = {
        "price_asc": lambda u: u["price_pkr"],
        "price_desc": lambda u: -u["price_pkr"],
        "size_desc": lambda u: -u["area_sqft"],
        "best_value": lambda u: u["price_pkr"] / u["area_sqft"],
    }.get(sort, lambda u: u["price_pkr"] / u["area_sqft"])
    us.sort(key=key)
    limit = max(1, min(int(limit or 6), 10))
    return {"matches": total, "filters": applied, "sorted_by": sort, "homes": [card(u) for u in us[:limit]]}


def t_get_unit_details(unit_id: str) -> dict:
    u = _need_unit(unit_id)
    b = BUILDINGS[u["building_id"]]
    return {**card(u), "description": u["description"], "facilities": u["facilities"],
            "building_floors": b.get("floors"), "building_kind": b["kind"], "has_3d_tour": u.get("has_3d_tour", False),
            "page": f"/society/unit/{u['id']}"}


def _comparables(u: dict) -> list[dict]:
    return [x for x in _units() if x["id"] != u["id"] and x["type"] == u["type"] and x["bedrooms"] == u["bedrooms"]]


def t_fair_price_check(unit_id: str) -> dict:
    u = _need_unit(unit_id)
    comps = _comparables(u)
    if not comps:
        raise ToolError("No comparable homes with the same type and bedrooms.")
    ppsf = u["price_pkr"] / u["area_sqft"]
    society_med = statistics.median(x["price_pkr"] / x["area_sqft"] for x in comps)
    same_b = [x["price_pkr"] / x["area_sqft"] for x in comps if x["building_id"] == u["building_id"]]
    building_med = statistics.median(same_b) if same_b else None
    diff = (ppsf / society_med - 1) * 100
    verdict = "below the society median" if diff < -3 else "above the society median" if diff > 3 else "in line with the society median"
    return {"unit": card(u), "price_per_sqft": round(ppsf), "society_median_per_sqft": round(society_med),
            "building_median_per_sqft": round(building_med) if building_med else None,
            "difference_vs_society_pct": round(diff, 1), "verdict": verdict, "comparables_used": len(comps),
            "fair_range_pkr": [round(u["area_sqft"] * society_med * 0.95, -5), round(u["area_sqft"] * society_med * 1.05, -5)],
            "method": f"Median price per sqft of {len(comps)} other {u['bedrooms']}-bed {u['type']}s in the society. "
                      "Premium buildings and higher floors cost more per sqft."}


def _rent(u: dict) -> int:
    return tools.default_rent(u)


def t_compare_units(unit_ids: list[str]) -> dict:
    if not isinstance(unit_ids, list) or not 2 <= len(unit_ids) <= 4:
        raise ToolError("Give 2 to 4 unit ids.")
    rows = []
    for ref in unit_ids:
        u = _need_unit(ref)
        rent = _rent(u)
        rows.append({**card(u), "est_monthly_rent_pkr": rent, "gross_yield_pct": round(rent * 12 / u["price_pkr"] * 100, 2)})
    best = {
        "lowest_price": min(rows, key=lambda r: r["price_pkr"])["id"],
        "largest": max(rows, key=lambda r: r["area_sqft"])["id"],
        "best_price_per_sqft": min(rows, key=lambda r: r["price_per_sqft"])["id"],
        "best_yield": max(rows, key=lambda r: r["gross_yield_pct"])["id"],
    }
    return {"homes": rows, "best": best}


def t_investment_analysis(unit_id: str, down_payment_pct: float = 30, loan_rate_pct: float = 14, loan_years: int = 15,
                          hold_years: int = 5, appreciation_pct: float = 7, monthly_rent: float | None = None) -> dict:
    u = _need_unit(unit_id)
    rent = monthly_rent or _rent(u)
    r = tools.investment(price=u["price_pkr"], monthly_rent=rent, down_payment_pct=down_payment_pct,
                         loan_rate_pct=loan_rate_pct, loan_years=loan_years, maintenance_pct=1, vacancy_pct=8,
                         tax_and_fees_pct=0.5, management_pct=0, appreciation_pct=appreciation_pct,
                         hold_years=hold_years, closing_costs_pct=3)
    keep = ["gross_yield_pct", "net_yield_pct", "monthly_loan_payment_pkr", "annual_cash_flow_pkr", "cash_invested_pkr",
            "cash_on_cash_pct", "future_value_pkr", "total_profit_pkr", "total_roi_pct", "annualised_roi_pct", "assumptions"]
    return {"unit": card(u), "monthly_rent_pkr": rent, **{k: r[k] for k in keep}}


def t_affordability_check(monthly_income_pkr: float, savings_pkr: float = 0, monthly_debts_pkr: float = 0,
                          loan_rate_pct: float = 14, loan_years: int = 20, max_payment_share_pct: float = 35) -> dict:
    if monthly_income_pkr <= 0:
        raise ToolError("monthly_income_pkr must be positive.")
    payment = max(0.0, monthly_income_pkr * max_payment_share_pct / 100 - monthly_debts_pkr)
    r, n = loan_rate_pct / 100 / 12, loan_years * 12
    loan = payment * (1 - (1 + r) ** -n) / r if r else payment * n
    # savings pay the down payment plus ~3% closing costs
    cash_for_price = savings_pkr / 1.03
    max_price = loan + cash_for_price
    # banks usually want at least 15-30% down; cap the loan at 85% of price
    if max_price > 0 and loan > 0.85 * max_price:
        max_price = cash_for_price / 0.15 if cash_for_price > 0 else 0
        loan = max_price - cash_for_price
    return {"max_monthly_payment_pkr": round(payment), "max_loan_pkr": round(loan, -5), "max_price_pkr": round(max_price, -5),
            "max_price": crore(max_price), "down_payment_pkr": round(cash_for_price, -5),
            "assumptions": [f"Up to {max_payment_share_pct:g}% of income goes to the loan payment, after other debts",
                            f"Loan at {loan_rate_pct:g}% for {loan_years} years", "The bank lends at most 85% of the price",
                            "Savings cover the down payment and ~3% closing costs",
                            "Illustration only — not financial advice; banks decide real limits."]}


def t_society_info(topic: str = "overview") -> dict:
    s = society.SOCIETY
    blds = []
    for b in s["buildings"]:
        us = society.UNITS[b["id"]]
        av = [u for u in us if u["status"] == "available"]
        blds.append({"id": b["id"], "name": b["name"], "kind": b["kind"], "floors": b.get("floors"),
                     "homes": len(us), "available": len(av),
                     "price_from": crore(min((u["price_pkr"] for u in av), default=min(u["price_pkr"] for u in us))),
                     "bedrooms": sorted({u["bedrooms"] for u in us}), "facilities": b["facilities"]})
    return {"name": s["name"], "location": s["location"], "description": s["description"], "amenities": s["amenities"],
            "nearby": s["nearby"], "buildings": blds, "note": "Fictional sample society for demonstration only."}


def t_design_ideas(style: str, room: str = "living room", room_sqft: float = 200, wishes: str = "") -> dict:
    r = tools.design(style, room, wishes, room_sqft)
    return {"style": r["style"], "room": room, "palette": r["palette"], "ideas": r["ideas"], "budget_pkr": r["budget_pkr"]}


def t_save_to_shortlist(unit_ids: list[str], session_id: str = "") -> dict:
    lst = SHORTLIST.setdefault(session_id or "default", [])
    added = []
    for ref in unit_ids[:6]:
        u = _need_unit(ref)
        if u["id"] not in lst:
            lst.append(u["id"]); added.append(u["id"])
    return {"added": added, "shortlist": [card(society.UNIT_INDEX[i]) for i in lst]}


def _next_slot(pref: str | None) -> str:
    d = date.today() + timedelta(days=1)
    if pref:
        try:
            d = max(date.fromisoformat(pref[:10]), d)
        except ValueError:
            pass
    while d.weekday() == 6:  # no Sunday visits
        d += timedelta(days=1)
    return datetime(d.year, d.month, d.day, 11, 0).isoformat(timespec="minutes")


def t_request_visit(unit_id: str, preferred_date: str | None = None, name: str = "", notes: str = "") -> dict:
    u = _need_unit(unit_id)
    vid = "V-" + uuid.uuid4().hex[:6].upper()
    VISITS[vid] = {"id": vid, "unit": card(u), "slot": _next_slot(preferred_date), "name": name[:60], "notes": notes[:200],
                   "status": "awaiting_user_confirmation"}
    return {**VISITS[vid], "message": "Draft created. The user must press Confirm in the app before anything is booked. "
                                      "This is a demo: no real visit or agent is involved."}


TOOLS = {
    "search_homes": t_search_homes, "get_unit_details": t_get_unit_details, "compare_units": t_compare_units,
    "fair_price_check": t_fair_price_check, "investment_analysis": t_investment_analysis,
    "affordability_check": t_affordability_check, "society_info": t_society_info, "design_ideas": t_design_ideas,
    "save_to_shortlist": t_save_to_shortlist, "request_visit": t_request_visit,
}

LABELS = {
    "search_homes": "Searching homes", "get_unit_details": "Reading unit details", "compare_units": "Comparing homes",
    "fair_price_check": "Checking fair price", "investment_analysis": "Running investment maths",
    "affordability_check": "Working out budget", "society_info": "Reading society facts", "design_ideas": "Drafting design ideas",
    "save_to_shortlist": "Saving to shortlist", "request_visit": "Drafting visit request",
}

_B = list(BUILDINGS)
TOOL_SCHEMAS = [
    {"name": "search_homes",
     "description": "Search the 152 homes in Noor Vista Enclave by structured filters. Returns the number of matches and the top homes "
                    "as compact records (id, building, bedrooms, sqft, price, price per sqft, floor, view, status). Use it whenever the "
                    "user describes what they want. Prices are PKR (1 crore = 10,000,000; 1 lakh = 100,000).",
     "input_schema": {"type": "object", "properties": {
         "type": {"type": "string", "enum": ["apartment", "house"], "description": "house = villa"},
         "min_bedrooms": {"type": "integer"}, "max_bedrooms": {"type": "integer"},
         "min_price": {"type": "number", "description": "PKR"}, "max_price": {"type": "number", "description": "PKR"},
         "building": {"type": "string", "enum": _B},
         "view": {"type": "string", "enum": ["lake", "hills", "garden"]},
         "floor": {"type": "string", "enum": ["high", "low"], "description": "upper or lower half of the building"},
         "only_available": {"type": "boolean", "description": "default true; false also returns sold and reserved homes"},
         "sort": {"type": "string", "enum": ["best_value", "price_asc", "price_desc", "size_desc"]},
         "limit": {"type": "integer", "description": "1-10, default 6"}}, "additionalProperties": False}},
    {"name": "get_unit_details",
     "description": "Full details of one home: description, facilities, building, floor, view, status and its page link.",
     "input_schema": {"type": "object", "properties": {"unit_id": {"type": "string", "description": "e.g. nv-crest-5A or nv-manor-v1"}},
                      "required": ["unit_id"], "additionalProperties": False}},
    {"name": "compare_units",
     "description": "Side-by-side comparison of 2-4 homes: price, size, price per sqft, estimated rent and gross yield, plus which is "
                    "cheapest, largest, best value per sqft and best yield.",
     "input_schema": {"type": "object", "properties": {"unit_ids": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 4}},
                      "required": ["unit_ids"], "additionalProperties": False}},
    {"name": "fair_price_check",
     "description": "Is a home's asking price fair? Compares its price per sqft with the median of comparable homes (same type and "
                    "bedrooms) in the society and in its building, and gives a fair price range.",
     "input_schema": {"type": "object", "properties": {"unit_id": {"type": "string"}}, "required": ["unit_id"], "additionalProperties": False}},
    {"name": "investment_analysis",
     "description": "Buy-to-let numbers for one home: yields, loan payment, cash flow, cash-on-cash return and total ROI over the holding "
                    "period, with every assumption listed. Rent is estimated if not given.",
     "input_schema": {"type": "object", "properties": {
         "unit_id": {"type": "string"}, "down_payment_pct": {"type": "number"}, "loan_rate_pct": {"type": "number"},
         "loan_years": {"type": "integer"}, "hold_years": {"type": "integer"}, "appreciation_pct": {"type": "number"},
         "monthly_rent": {"type": "number", "description": "PKR per month, optional"}},
         "required": ["unit_id"], "additionalProperties": False}},
    {"name": "affordability_check",
     "description": "Maximum home price a buyer can afford from monthly income, savings and existing debts (bank-style rules). Use "
                    "BEFORE search_homes when the user gives income or savings instead of a budget, then search with max_price.",
     "input_schema": {"type": "object", "properties": {
         "monthly_income_pkr": {"type": "number"}, "savings_pkr": {"type": "number"}, "monthly_debts_pkr": {"type": "number"},
         "loan_rate_pct": {"type": "number"}, "loan_years": {"type": "integer"}},
         "required": ["monthly_income_pkr"], "additionalProperties": False}},
    {"name": "society_info",
     "description": "Facts about Noor Vista Enclave: location, amenities, nearby places, and each building with its homes, availability, "
                    "starting price and facilities.",
     "input_schema": {"type": "object", "properties": {"topic": {"type": "string"}}, "additionalProperties": False}},
    {"name": "design_ideas",
     "description": "Interior design ideas for a room in a given style, with a colour palette and a PKR budget range.",
     "input_schema": {"type": "object", "properties": {
         "style": {"type": "string", "enum": ["modern", "traditional pakistani", "minimal", "scandinavian", "luxury"]},
         "room": {"type": "string"}, "room_sqft": {"type": "number"}, "wishes": {"type": "string"}},
         "required": ["style"], "additionalProperties": False}},
    {"name": "save_to_shortlist",
     "description": "Save homes to the user's shortlist so they can come back to them. Use when the user asks to save or shortlist.",
     "input_schema": {"type": "object", "properties": {"unit_ids": {"type": "array", "items": {"type": "string"}, "maxItems": 6}},
                      "required": ["unit_ids"], "additionalProperties": False}},
    {"name": "request_visit",
     "description": "Draft a site-visit request for one home. It is NOT booked: the app shows the user a Confirm button. Only use it when "
                    "the user asks to visit or book a viewing.",
     "input_schema": {"type": "object", "properties": {
         "unit_id": {"type": "string"}, "preferred_date": {"type": "string", "description": "YYYY-MM-DD"},
         "name": {"type": "string"}, "notes": {"type": "string"}},
         "required": ["unit_id"], "additionalProperties": False}},
]

SYSTEM_PROMPT = f"""You are PropVision AI, a property agent for Noor Vista Enclave, a FICTIONAL gated society near Faisal Mosque, Islamabad, used in a demo app. All 152 homes and their prices are sample data, not real offers.

Work like a careful human agent:
- Use the tools for every fact about homes, prices and numbers. Never invent a unit, price or figure; if a tool can't tell you, say so.
- Plan the steps the request needs and chain tools: e.g. affordability_check -> search_homes -> compare_units -> fair_price_check or investment_analysis. Call independent tools in parallel.
- If nothing matches, relax one filter at a time and say which one you relaxed.
- Only use request_visit or save_to_shortlist when the user asks for that. A visit is only a draft until the user presses Confirm in the app.

Answer format:
- Lead with the recommendation in one sentence, then 2-5 short bullets with the numbers that justify it (price, size, price per sqft, yield, fair-price verdict). Refer to homes by name and id, e.g. "Residence 5A, Margalla Crest Residences (nv-crest-5A)".
- Mention a trade-off when there is one. Keep it under 170 words. Plain text and "- " bullets only, no headings or tables (the app already shows cards and tables for tool results).
- Prices in PKR crore/lakh. Investment and affordability results are illustrations, not financial advice: say so once when you give them.
- Reply in the user's language (English, Urdu or Roman Urdu).

Today is {date.today().isoformat()}."""


# ---------------------------------------------------------------- running tools + events
def run_tool(name: str, args: dict, session_id: str) -> tuple[dict, bool]:
    fn = TOOLS.get(name)
    if not fn:
        return {"error": f"Unknown tool {name}"}, True
    if not isinstance(args, dict):
        return {"error": "Tool input must be an object."}, True
    if name == "save_to_shortlist":
        args = {**args, "session_id": session_id}
    try:
        return fn(**args), False
    except ToolError as e:
        return {"error": str(e)}, True
    except TypeError as e:  # wrong or missing arguments
        return {"error": f"Bad arguments: {e}"}, True


def summarize(name: str, res: dict, is_error: bool) -> str:
    if is_error:
        return res.get("error", "Error")
    if name == "search_homes":
        f = ", ".join(res["filters"]) or "no filters"
        return f"{res['matches']} match{'es' if res['matches'] != 1 else ''} ({f})"
    if name == "get_unit_details":
        return f"{res['name']} · {res['price']} · {res['status']}"
    if name == "compare_units":
        return f"Compared {len(res['homes'])} homes"
    if name == "fair_price_check":
        return f"PKR {res['price_per_sqft']:,}/sqft vs median {res['society_median_per_sqft']:,} — {res['verdict']}"
    if name == "investment_analysis":
        return f"Gross yield {res['gross_yield_pct']}% · net {res['net_yield_pct']}% · total ROI {res['total_roi_pct']}%"
    if name == "affordability_check":
        return f"Max price about {res['max_price']}"
    if name == "society_info":
        return f"{len(res['buildings'])} buildings, {len(res['amenities'])} amenities"
    if name == "design_ideas":
        return f"{res['style'].title()} {res['room']}: {len(res['ideas'])} ideas"
    if name == "save_to_shortlist":
        return f"Shortlist has {len(res['shortlist'])} home(s)"
    if name == "request_visit":
        return f"Draft {res['id']} for {res['unit']['name']} — awaiting your confirmation"
    return "Done"


def _event(**kw) -> str:
    return json.dumps(kw, ensure_ascii=False, default=str) + "\n"


def _tool_events(name: str, args: dict, tid: str, session_id: str, results: list[dict]) -> Iterator[str]:
    yield _event(type="tool_call", id=tid, name=name, label=LABELS.get(name, name), input=args)
    t0 = time.perf_counter()
    res, err = run_tool(name, args, session_id)
    ms = round((time.perf_counter() - t0) * 1000)
    yield _event(type="tool_result", id=tid, name=name, ok=not err, summary=summarize(name, res, err), ms=ms, data=res)
    results.append({"type": "tool_result", "tool_use_id": tid, "content": json.dumps(res, ensure_ascii=False, default=str),
                    **({"is_error": True} if err else {})})


# ---------------------------------------------------------------- Claude loop
_client = None


def _get_client():
    global _client
    if _client is None:
        import anthropic
        _client = anthropic.Anthropic(timeout=120.0)
    return _client


class _Unavailable(Exception):
    pass


def _claude_run(message: str, history: list[dict], session_id: str) -> Iterator[str]:
    import anthropic

    messages: list = []
    for turn in history[-MAX_HISTORY_TURNS * 2:]:
        if turn.get("role") in ("user", "assistant") and isinstance(turn.get("content"), str) and turn["content"].strip():
            if messages and messages[-1]["role"] == turn["role"]:
                messages[-1]["content"] += "\n" + turn["content"][:3000]
            else:
                messages.append({"role": turn["role"], "content": turn["content"][:3000]})
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    if messages and messages[-1]["role"] == "user":
        messages.pop()
    messages.append({"role": "user", "content": message})

    usage = {"input": 0, "output": 0}
    started = False
    for step in range(MAX_STEPS):
        try:
            response = _get_client().beta.messages.create(
                model=MODEL,
                max_tokens=16000,
                system=[{"type": "text", "text": SYSTEM_PROMPT, "cache_control": {"type": "ephemeral"}}],
                tools=TOOL_SCHEMAS,
                messages=messages,
                thinking={"type": "adaptive", "display": "summarized"},
                output_config={"effort": "medium"},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except TypeError as e:  # no credentials configured at all
            if "authentication" in str(e).lower() and not started:
                raise _Unavailable("no credentials") from e
            raise
        except (anthropic.AuthenticationError, anthropic.PermissionDeniedError, anthropic.RateLimitError,
                anthropic.APIConnectionError, anthropic.APIStatusError) as e:
            if not started:
                raise _Unavailable(type(e).__name__) from e
            yield _event(type="error", message="The AI service stopped responding mid-task. Please try again.")
            return
        started = True
        usage["input"] += getattr(response.usage, "input_tokens", 0) or 0
        usage["output"] += getattr(response.usage, "output_tokens", 0) or 0

        if response.stop_reason == "refusal":
            yield _event(type="answer", text="Sorry, I can't help with that. Ask me about homes, prices or the society.")
            break

        for b in response.content:
            if b.type == "thinking" and getattr(b, "thinking", ""):
                yield _event(type="thought", text=b.thinking.strip()[:600])

        tool_uses = [b for b in response.content if b.type == "tool_use"]
        if response.stop_reason == "tool_use" and tool_uses:
            messages.append({"role": "assistant", "content": response.content})
            results: list[dict] = []
            for b in tool_uses:
                yield from _tool_events(b.name, b.input, b.id, session_id, results)
            messages.append({"role": "user", "content": results})
            continue

        text = "".join(b.text for b in response.content if b.type == "text").strip()
        if response.stop_reason == "max_tokens" and not text:
            text = "That took too long to work out. Try a narrower question."
        yield _event(type="answer", text=text or "Done.")
        break
    else:
        yield _event(type="answer", text="I ran out of steps for this request. Try asking for one thing at a time.")
    yield _event(type="usage", **usage)


# ---------------------------------------------------------------- offline planner
def _income(s: str) -> float | None:
    m = re.search(rf"(?:earn|income|salary|kamata|kamati|tankhwah)\D{{0,25}}{tools.MONEY}", s) or \
        re.search(rf"{tools.MONEY}\s*(?:a|per|/)\s*month", s)
    if not m:
        return None
    v = float(m.group(1).replace(",", ""))
    unit = (m.group(2) or "").lower()
    return v * 1e5 if unit.startswith(("lakh", "lac")) else v * 1e6 if unit in ("m", "million", "mn") else \
        v * 1e7 if unit.startswith(("crore", "cr")) else v * 1000 if v < 1000 else v


def _savings(s: str) -> float:
    m = re.search(rf"(?:saved|savings|save|down payment|cash)\D{{0,20}}{tools.MONEY}", s)
    return tools._money(m.group(1), m.group(2)) if m else 0.0


def _mentioned_units(text: str) -> list[dict]:
    """Units named in free text, in the order they appear."""
    hits: list[tuple[int, dict]] = []
    for m in re.finditer(r"nv-[a-z-]+-(?:v\d+|\d{1,2}[A-H])", text):
        if u := society.UNIT_INDEX.get(m.group(0)):
            hits.append((m.start(), u))
    s = text.lower()
    for bid in sorted(BUILDINGS, key=len, reverse=True):
        b = bid.replace('-', '[ -]')
        pats = [rf"\b{b}\D{{0,12}}\b(v\s?\d+|\d{{1,2}}\s?[a-h])\b",           # "crest 5A"
                rf"\b(?:residence|villa|unit|flat)\s+(v?\d{{1,2}}[a-h]?)\b[^.?!]{{0,25}}?\b{b}\b"]  # "Residence 5A in Margalla Crest"
        for pat in pats:
            for m in re.finditer(pat, s):
                ref = m.group(1)
                if m.group(0).startswith("villa") and ref.isdigit():
                    ref = "v" + ref
                if u := _find_unit(f"{bid} {ref}"):
                    hits.append((m.start(), u))
    found: list[dict] = []
    for _, u in sorted(hits, key=lambda h: h[0]):
        if u not in found:
            found.append(u)
    return found


def _offline_run(message: str, history: list[dict], session_id: str) -> Iterator[str]:
    s = message.lower()
    prior = " ".join(t.get("content", "") for t in history[-6:] if isinstance(t.get("content"), str))
    n = 0

    def call(name: str, args: dict) -> Iterator[str]:
        nonlocal n
        n += 1
        out: list[dict] = []
        yield from _tool_events(name, args, f"offline_{n}", session_id, out)
        res = json.loads(out[0]["content"])
        state[name] = res

    state: dict[str, dict] = {}
    units = _mentioned_units(message) or ([] if re.search(r"\b(find|show|search|looking|want|need)\b", s) else _mentioned_units(prior))
    f = tools.parse_query_rules(message)
    tak = re.search(rf"{tools.MONEY}\s*(?:tak|tk|se kam|ke andar)\b", s)  # Roman Urdu "up to"
    if tak and "max_price" not in f:
        f["max_price"] = tools._money(tak.group(1), tak.group(2))
    days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    day = next((i for i, d in enumerate(days) if d in s), None)
    visit_date = None
    if day is not None:
        ahead = (day - date.today().weekday()) % 7 or 7
        visit_date = (date.today() + timedelta(days=ahead)).isoformat()
    elif "tomorrow" in s or "kal" in s.split():
        visit_date = (date.today() + timedelta(days=1)).isoformat()
    wants = {
        "afford": bool(re.search(r"\b(afford|earn|income|salary|kamata|tankhwah)\b", s)),
        "compare": bool(re.search(r"\b(compare|vs|versus|difference|better)\b", s)),
        "invest": bool(re.search(r"\b(invest\w*|rent\w*|yield|roi|returns?)\b", s)),
        "fair": bool(re.search(r"\b(fair\w*|overpriced|worth|good deal|value)\b", s)),
        "design": bool(re.search(r"\b(design|decor|interior|furnish|style)\b", s)),
        "visit": bool(re.search(r"\b(visit|viewing|book|appointment|see it)\b", s)),
        "save": bool(re.search(r"\b(save|shortlist|bookmark)\b", s)),
        "society": bool(re.search(r"\b(amenit|facilit|society|nearby|location|where|mosque|school|park)\b", s)) and not units,
    }

    yield _event(type="thought", text="Offline planner: picking tools with rules (no AI model is connected).")

    if wants["design"] and not (units or f.get("min_bedrooms") or f.get("max_price")):
        style = next((st for st in tools.STYLES if st in s), "modern")
        room = next((r for r in ("bedroom", "kitchen", "dining", "living room", "lounge", "study") if r in s), "living room")
        yield from call("design_ideas", {"style": style, "room": room})
        d = state["design_ideas"]
        yield _event(type="answer", text=f"Here is a {d['style']} plan for your {room}:\n" + "\n".join(f"- {i}" for i in d["ideas"])
                     + f"\n- Budget: about {crore(d['budget_pkr']['low'])} to {crore(d['budget_pkr']['high'])} for a 200 sqft room.")
        return

    if wants["society"] and not (f.get("min_bedrooms") or f.get("max_price") or f.get("type")):
        yield from call("society_info", {})
        si = state["society_info"]
        lines = [f"- {b['name']}: {b['available']} of {b['homes']} homes available, from {b['price_from']}" for b in si["buildings"][:5]]
        yield _event(type="answer", text=f"{si['name']} is a fictional gated society near Faisal Mosque, Islamabad. Amenities: "
                     f"{', '.join(si['amenities'][:6])}. Nearby: {', '.join(si['nearby'][:3])}.\n" + "\n".join(lines))
        return

    if wants["afford"] and (inc := _income(s)):
        yield from call("affordability_check", {"monthly_income_pkr": inc, "savings_pkr": _savings(s)})
        f["max_price"] = min(f.get("max_price") or 1e12, state["affordability_check"]["max_price_pkr"])

    if not units or len(units) < 2 and wants["compare"]:
        args = {k: v for k, v in {"type": f.get("type"), "min_bedrooms": f.get("min_bedrooms"), "max_bedrooms": f.get("max_bedrooms"),
                                  "min_price": f.get("min_price"), "max_price": f.get("max_price"), "building": f.get("building"),
                                  "view": f.get("view"), "floor": f.get("floor")}.items() if v is not None}
        args["sort"] = "price_asc" if re.search(r"\b(cheap|cheapest|lowest|sasta)\b", s) else "size_desc" if re.search(r"\b(big|biggest|largest|spacious)\b", s) else "best_value"
        yield from call("search_homes", args)
        relaxed = None
        for drop in ("floor", "view", "building", "min_price"):
            if state["search_homes"]["matches"] or drop not in args:
                continue
            args.pop(drop); relaxed = drop
            yield from call("search_homes", args)
        found = state["search_homes"]["homes"]
        if not found and "max_price" in args:
            budget = args.pop("max_price")
            yield from call("search_homes", {**args, "sort": "price_asc", "limit": 3})
            near = state["search_homes"]["homes"]
            if near:
                h = near[0]
                lines = [f"Nothing that fits is within your budget of {crore(budget)}."]
                if "affordability_check" in state:
                    lines[0] += " (That budget comes from the affordability check: an illustration, not financial advice.)"
                lines.append(f"- Closest: {h['name']} ({h['id']}) at {h['price']}, {crore(h['price_pkr'] - budget)} over budget, "
                             f"{h['area_sqft']:,} sqft.")
                lines += [f"- Also: {x['name']} ({x['id']}) at {x['price']}." for x in near[1:]]
                lines.append("- Options: a larger down payment, a longer loan, or one bedroom fewer.")
                yield _event(type="answer", text="\n".join(lines))
                return
        if not found:
            yield _event(type="answer", text="No available home matches all of that. Try a higher budget or fewer bedrooms.")
            return
        units = units + [society.UNIT_INDEX[h["id"]] for h in found if h["id"] not in {u["id"] for u in units}]
    else:
        relaxed = None
        if len(units) == 1:
            yield from call("get_unit_details", {"unit_id": units[0]["id"]})

    top = units[0]
    if wants["compare"] or (len(units) >= 2 and "search_homes" in state and not wants["visit"] and not wants["save"]):
        yield from call("compare_units", {"unit_ids": [u["id"] for u in units[:3]]})
    if wants["fair"] or "search_homes" in state:
        yield from call("fair_price_check", {"unit_id": top["id"]})
    if wants["invest"] or f.get("goal") == "investment":
        target = state.get("compare_units", {}).get("best", {}).get("best_yield", top["id"])
        yield from call("investment_analysis", {"unit_id": target})
    if wants["save"]:
        yield from call("save_to_shortlist", {"unit_ids": [u["id"] for u in units[:3]]})
    if wants["visit"]:
        yield from call("request_visit", {"unit_id": top["id"], **({"preferred_date": visit_date} if visit_date else {})})

    # compose the answer from the tool results
    c = card(top)
    if wants["compare"] and "compare_units" in state and "search_homes" not in state:
        cu = state["compare_units"]; byid = {h["id"]: h for h in cu["homes"]}
        bv, by = byid[cu["best"]["best_price_per_sqft"]], byid[cu["best"]["best_yield"]]
        lines = [f"Best value per sqft: {bv['name']} ({bv['id']}) at PKR {bv['price_per_sqft']:,}/sqft."]
        lines += [f"- {h['name']} ({h['id']}): {h['price']}, {h['area_sqft']:,} sqft, {h['bedrooms']} bed, {h['view']}, "
                  f"est. yield {h['gross_yield_pct']}%." for h in cu["homes"]]
        if by["id"] != bv["id"]:
            lines.append(f"- For renting out, {by['name']} has the higher estimated yield.")
        if "investment_analysis" in state:
            lines.append("- Yields are illustrations, not financial advice.")
        yield _event(type="answer", text="\n".join(lines))
        return
    if "search_homes" not in state and not any(wants[k] for k in ("fair", "invest", "compare", "afford")) and (wants["save"] or wants["visit"]):
        lines = []
        if "save_to_shortlist" in state:
            sl = state["save_to_shortlist"]["shortlist"]
            lines.append(f"Saved. Your shortlist now has {len(sl)} home(s):")
            lines += [f"- {h['name']} ({h['id']}) at {h['price']}" for h in sl]
        if "request_visit" in state:
            when = datetime.fromisoformat(state["request_visit"]["slot"]).strftime("%A %d %B at %I:%M %p").replace(" 0", " ")
            lines.append(f"I drafted a visit to {c['name']} ({c['id']}) for {when}. Nothing is booked until you press Confirm below.")
        yield _event(type="answer", text="\n".join(lines))
        return
    lines = [f"My pick: {c['name']} ({c['id']}) at {c['price']} for {c['area_sqft']:,} sqft "
             f"(PKR {c['price_per_sqft']:,}/sqft){', ' + c['view'] + ' view' if c['view'] else ''}."]
    if "affordability_check" in state:
        a = state["affordability_check"]
        lines.append(f"- Your budget: about {a['max_price']} (loan payment up to {crore(a['max_monthly_payment_pkr'])}/month). Illustration, not financial advice.")
    if "search_homes" in state:
        sh = state["search_homes"]
        lines.append(f"- {sh['matches']} available home(s) matched" + (f" after I relaxed the {relaxed} filter" if relaxed else "") + ".")
    if "fair_price_check" in state:
        fp = state["fair_price_check"]
        lines.append(f"- Price check: {fp['verdict']} ({fp['difference_vs_society_pct']:+}% vs {fp['comparables_used']} similar homes).")
    if "compare_units" in state:
        cu = state["compare_units"]
        alt = next((h for h in cu["homes"] if h["id"] != top["id"]), None)
        if alt:
            lines.append(f"- Alternative: {alt['name']} ({alt['id']}) at {alt['price']}, {alt['area_sqft']:,} sqft.")
    if "investment_analysis" in state:
        ia = state["investment_analysis"]
        lines.append(f"- As a rental: ~{crore(ia['monthly_rent_pkr'])}/month, gross yield {ia['gross_yield_pct']}%, "
                     f"5-year ROI about {ia['total_roi_pct']}% with a 30% down payment. Illustration, not financial advice.")
    if "save_to_shortlist" in state:
        lines.append(f"- Saved to your shortlist ({len(state['save_to_shortlist']['shortlist'])} home(s)).")
    if "request_visit" in state:
        when = datetime.fromisoformat(state["request_visit"]["slot"]).strftime("%A %d %B at %I:%M %p").replace(" 0", " ")
        lines.append(f"- I drafted a visit for {when}. Nothing is booked until you press Confirm below.")
    yield _event(type="answer", text="\n".join(lines))


# ---------------------------------------------------------------- Gemini loop
# Tried in order. The free tier caps requests per model per day, so when one model is out of
# quota (HTTP 429) the agent moves to the next and remembers until the quota resets.
GEMINI_MODELS = [m.strip() for m in os.getenv(
    "GEMINI_MODELS", os.getenv("GEMINI_MODEL", "gemini-3-flash-preview,gemini-3.5-flash-lite,gemini-3.1-flash-lite")).split(",") if m.strip()]
GEMINI_MODEL = GEMINI_MODELS[0]
_gemini_blocked: dict[str, float] = {}  # model -> time it may be tried again


def _gemini_model() -> str | None:
    now = time.time()
    return next((m for m in GEMINI_MODELS if _gemini_blocked.get(m, 0) <= now), None)


class _QuotaHit(Exception):
    pass
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _gemini_schema(schema: dict) -> dict:
    """Gemini's `parameters` take an OpenAPI subset: drop keys it does not accept."""
    out = {}
    for k, v in schema.items():
        if k in ("additionalProperties", "minItems", "maxItems"):
            continue
        if k == "properties":
            out[k] = {name: _gemini_schema(sub) for name, sub in v.items()}
        elif k == "items":
            out[k] = _gemini_schema(v)
        else:
            out[k] = v
    return out


GEMINI_TOOLS = [{"functionDeclarations": [
    {"name": t["name"], "description": t["description"], "parameters": _gemini_schema(t["input_schema"])} for t in TOOL_SCHEMAS]}]


def _gemini_call(body: dict, model: str) -> dict:
    import urllib.error
    import urllib.request

    key = os.getenv("GEMINI_API_KEY", "").strip().strip("\"'")
    if not key:
        raise _Unavailable("no GEMINI_API_KEY")
    req = urllib.request.Request(GEMINI_URL.format(model=model), data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raw = e.read()
        if e.code == 429:
            wait = 60.0
            try:
                for det in json.loads(raw)["error"].get("details", []):
                    if "retryDelay" in det:
                        wait = float(str(det["retryDelay"]).rstrip("s"))
            except (ValueError, KeyError, TypeError):
                pass
            _gemini_blocked[model] = time.time() + wait
            log.warning("Gemini %s out of quota for %.0fs; trying the next model", model, wait)
            raise _QuotaHit(model) from e
        log.warning("Gemini %s HTTP %s: %s", model, e.code, raw[:300].decode(errors="replace"))
        raise _Unavailable(f"Gemini HTTP {e.code}") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise _Unavailable(f"Gemini unreachable: {e}") from e


def _gemini_generate(body: dict) -> tuple[dict, str]:
    """Calls the first model that still has quota; moves down the list on HTTP 429."""
    while (model := _gemini_model()):
        try:
            return _gemini_call(body, model), model
        except _QuotaHit:
            continue
    raise _Unavailable("every Gemini model is out of quota")


def _gemini_run(message: str, history: list[dict], session_id: str) -> Iterator[str]:
    contents: list[dict] = []
    for turn in history[-MAX_HISTORY_TURNS * 2:]:
        if turn.get("role") in ("user", "assistant") and isinstance(turn.get("content"), str) and turn["content"].strip():
            role = "user" if turn["role"] == "user" else "model"
            if contents and contents[-1]["role"] == role:
                contents[-1]["parts"][0]["text"] += "\n" + turn["content"][:3000]
            else:
                contents.append({"role": role, "parts": [{"text": turn["content"][:3000]}]})
    while contents and contents[0]["role"] != "user":
        contents.pop(0)
    if contents and contents[-1]["role"] == "user":
        contents.pop()
    contents.append({"role": "user", "parts": [{"text": message}]})

    usage = {"input": 0, "output": 0}
    calls = 0
    current: str | None = None
    for step in range(MAX_STEPS):
        body = {"systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]}, "contents": contents, "tools": GEMINI_TOOLS,
                "generationConfig": {"thinkingConfig": {"includeThoughts": True}, "maxOutputTokens": 8192}}
        try:
            data, used = _gemini_generate(body)
            if used != current:
                if current is not None:
                    yield _event(type="notice", text=f"{current} hit its daily free limit; continuing on {used}.")
                current = used
        except _Unavailable:
            if step == 0:
                raise
            yield _event(type="error", message="The AI service stopped responding mid-task. Please try again.")
            return
        um = data.get("usageMetadata", {})
        usage["input"] += um.get("promptTokenCount", 0) or 0
        usage["output"] += (um.get("candidatesTokenCount", 0) or 0) + (um.get("thoughtsTokenCount", 0) or 0)
        cands = data.get("candidates") or []
        if not cands or not (cands[0].get("content") or {}).get("parts"):
            reason = (cands[0].get("finishReason") if cands else None) or (data.get("promptFeedback") or {}).get("blockReason")
            yield _event(type="answer", text="Sorry, I can't help with that. Ask me about homes, prices or the society."
                         if reason in ("SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST") else "I couldn't work that out. Please rephrase.")
            break
        parts = cands[0]["content"]["parts"]
        for p in parts:
            if p.get("thought") and p.get("text"):
                yield _event(type="thought", text=p["text"].strip()[:1200])
        fcalls = [p["functionCall"] for p in parts if "functionCall" in p]
        if fcalls:
            contents.append({"role": "model", "parts": parts})  # unchanged, keeps thought signatures
            responses = []
            for fc in fcalls:
                calls += 1
                out: list[dict] = []
                tid = fc.get("id") or f"gemini_{calls}"
                yield from _tool_events(fc["name"], fc.get("args") or {}, tid, session_id, out)
                res = json.loads(out[0]["content"])
                fr = {"name": fc["name"], "response": res if isinstance(res, dict) else {"result": res}}
                if fc.get("id"):
                    fr["id"] = fc["id"]
                responses.append({"functionResponse": fr})
            contents.append({"role": "user", "parts": responses})
            continue
        text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
        yield _event(type="answer", text=text or "Done.")
        break
    else:
        yield _event(type="answer", text="I ran out of steps for this request. Try asking for one thing at a time.")
    yield _event(type="usage", **usage)


# ---------------------------------------------------------------- entry point
def provider() -> tuple[str, str | None]:
    """('claude'|'gemini'|'offline', model). LLM_PROVIDER picks; with none set, a GEMINI_API_KEY turns Gemini on."""
    p = os.getenv("LLM_PROVIDER", "").lower()
    if p == "anthropic":
        return "claude", MODEL
    if p == "gemini" or (p in ("", "demo") and os.getenv("GEMINI_API_KEY")):
        return "gemini", _gemini_model() or GEMINI_MODEL
    return "offline", None


def run(message: str, history: list[dict] | None = None, session_id: str = "") -> Iterator[str]:
    """Yields NDJSON events: start, thought, notice, tool_call, tool_result, answer, usage, error, done."""
    message = message.strip()[:MAX_MESSAGE_CHARS]
    history = history or []
    t0 = time.perf_counter()
    mode, model = provider()
    yield _event(type="start", mode=mode, model=model)
    try:
        if mode == "offline":
            yield from _offline_run(message, history, session_id)
        else:
            try:
                yield from (_claude_run if mode == "claude" else _gemini_run)(message, history, session_id)
            except _Unavailable as e:
                log.warning("%s unavailable (%s); using the offline planner", mode, e)
                mode = "offline"
                yield _event(type="notice", text="The AI model is unavailable right now, so the offline planner is answering.")
                yield from _offline_run(message, history, session_id)
    except Exception:  # never leave the UI hanging
        log.exception("agent run failed")
        yield _event(type="error", message="Something went wrong while working on that. Please try again.")
    yield _event(type="done", mode=mode, seconds=round(time.perf_counter() - t0, 2))


def confirm_visit(vid: str) -> dict | None:
    v = VISITS.get(vid)
    if v:
        v["status"] = "confirmed (demo)"
    return v


def shortlist(session_id: str) -> list[dict]:
    return [card(society.UNIT_INDEX[i]) for i in SHORTLIST.get(session_id or "default", [])]


def tool_catalog() -> list[dict]:
    return [{"name": t["name"], "label": LABELS[t["name"]], "description": t["description"]} for t in TOOL_SCHEMAS]


assert set(TOOLS) == {t["name"] for t in TOOL_SCHEMAS}
