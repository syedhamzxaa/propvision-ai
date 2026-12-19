"""Noor Vista price model: a regression trained on the society's own 152 units.

log(price) = b0 + b1*log(sqft) + b2*bedrooms + b3*floor + building effects + view effects

Ridge-regularised least squares, fitted with the normal equations (no ML packages needed).
It is checked on a held-out 20% of the units, and every estimate is broken into the factors that
pushed it up or down compared with an average unit. The units are FICTIONAL sample data.
"""

from __future__ import annotations

import json
import math
import random

from . import assistant, society
from .tools import _solve

BUILDINGS = {b["id"]: b for b in society.SOCIETY["buildings"]}
B_KEYS = sorted(BUILDINGS)
BASE_BUILDING = "orchid"  # cheapest building: the others are measured against it
VIEWS = ["Margalla Hills", "Central park and lake", "Private garden"]
VIEW_KEYS = {"hills": "Margalla Hills", "lake": "Central park and lake", "garden": "Private garden"}
NAMES = ["intercept", "size", "bedrooms", "floor"] + [f"b:{b}" for b in B_KEYS if b != BASE_BUILDING] + [f"v:{v}" for v in VIEWS[1:]]


def _x(u: dict) -> list[float]:
    return ([1.0, math.log(u["area_sqft"]), float(u["bedrooms"]), float(u.get("floor") or 0)]
            + [1.0 if u["building_id"] == b else 0.0 for b in B_KEYS if b != BASE_BUILDING]
            + [1.0 if u.get("view") == v else 0.0 for v in VIEWS[1:]])


def _fit(rows: list[dict], lam: float = 1e-3) -> list[float]:
    x = [_x(r) for r in rows]
    y = [math.log(r["price_pkr"]) for r in rows]
    k = len(x[0])
    xtx = [[sum(a[i] * a[j] for a in x) + (lam if i == j and i else 0.0) for j in range(k)] for i in range(k)]
    return _solve(xtx, [sum(a[i] * t for a, t in zip(x, y)) for i in range(k)])


class SocietyModel:
    def __init__(self, units: list[dict]):
        rows = units[:]
        random.Random(11).shuffle(rows)
        cut = int(len(rows) * 0.8)
        train, test = rows[:cut], rows[cut:]
        coef = _fit(train)
        pred = lambda c, r: math.exp(sum(a * b for a, b in zip(c, _x(r))))  # noqa: E731
        self.test_mape = sum(abs(pred(coef, r) - r["price_pkr"]) / r["price_pkr"] for r in test) / len(test)
        ys = [r["price_pkr"] for r in test]
        mean_y = sum(ys) / len(ys)
        self.test_r2 = 1 - sum((pred(coef, r) - r["price_pkr"]) ** 2 for r in test) / sum((y - mean_y) ** 2 for y in ys)
        self.coef = _fit(rows)
        resid = [math.log(r["price_pkr"]) - math.log(pred(self.coef, r)) for r in rows]
        self.sigma = max(0.02, math.sqrt(sum(e * e for e in resid) / (len(rows) - len(self.coef))))
        self.mean = [sum(c) / len(rows) for c in zip(*(_x(r) for r in rows))]
        self.n_train, self.n_test, self.n = len(train), len(test), len(rows)

    def estimate(self, building: str, bedrooms: int, area_sqft: float, floor: int | None, view: str | None) -> dict:
        if building not in BUILDINGS:
            raise ValueError(f"Unknown building '{building}'")
        b = BUILDINGS[building]
        if b["kind"] == "villa":
            floor, view = None, "Private garden"
        view = VIEW_KEYS.get(view or "", view) or "Margalla Hills"
        u = {"building_id": building, "bedrooms": bedrooms, "area_sqft": area_sqft, "floor": floor, "view": view}
        xs = _x(u)
        lp = sum(c * f for c, f in zip(self.coef, xs))
        price = math.exp(lp)
        factors, bld, vw = [], 0.0, 0.0
        for name, c, f, m in zip(NAMES, self.coef, xs, self.mean):
            if name == "intercept":
                continue
            if name.startswith("b:"):
                bld += c * (f - m); continue
            if name.startswith("v:"):
                vw += c * (f - m); continue
            label = {"size": f"Size ({int(area_sqft):,} sqft)", "bedrooms": f"{bedrooms} bedroom{'s' if bedrooms != 1 else ''}",
                     "floor": f"Floor {floor}" if floor else "Villa (no floor premium)"}[name]
            factors.append({"factor": label, "effect_pct": round((math.exp(c * (f - m)) - 1) * 100, 1)})
        factors.append({"factor": f"Building: {b['name']}", "effect_pct": round((math.exp(bld) - 1) * 100, 1)})
        factors.append({"factor": f"View: {view}", "effect_pct": round((math.exp(vw) - 1) * 100, 1)})
        factors = [f for f in factors if abs(f["effect_pct"]) >= 0.5]
        factors.sort(key=lambda d: -abs(d["effect_pct"]))
        comps = sorted((x for x in society.UNIT_INDEX.values() if x["building_id"] == building and x["bedrooms"] == bedrooms),
                       key=lambda x: abs(x["area_sqft"] - area_sqft) + 50 * abs((x.get("floor") or 0) - (floor or 0)))[:3]
        return {
            "estimate_pkr": int(round(price, -5)),
            "low_pkr": int(round(price * math.exp(-1.28 * self.sigma), -5)),
            "high_pkr": int(round(price * math.exp(1.28 * self.sigma), -5)),
            "per_sqft_pkr": int(round(price / area_sqft)),
            "inputs": {"building": b["name"], "bedrooms": bedrooms, "area_sqft": area_sqft, "floor": floor, "view": view},
            "factors": factors,
            "comparables": [{"id": c["id"], "name": c["name"], "price_pkr": c["price_pkr"], "area_sqft": c["area_sqft"],
                             "floor": c.get("floor"), "status": c["status"]} for c in comps],
            "model": self.info(),
        }

    def info(self) -> dict:
        return {"type": "Ridge regression on log(price)", "trained_on": f"{self.n} Noor Vista units",
                "train_rows": self.n_train, "test_rows": self.n_test,
                "test_error_pct": round(self.test_mape * 100, 2), "test_r2": round(self.test_r2, 3),
                "features": ["size (log sqft)", "bedrooms", "floor", "building", "view"],
                "note": "Trained on the society's FICTIONAL sample prices, so it reproduces their pricing pattern; not a real valuation."}


_model: SocietyModel | None = None


def model() -> SocietyModel:
    global _model
    if _model is None:
        _model = SocietyModel(list(society.UNIT_INDEX.values()))
    return _model


def _crore(v: float) -> str:
    return f"PKR {v / 1e7:.2f} crore"


def explain(est: dict) -> tuple[str, str]:
    """A short plain-language explanation of the estimate. AI when connected, otherwise a template."""
    facts = {k: est[k] for k in ("estimate_pkr", "low_pkr", "high_pkr", "per_sqft_pkr", "inputs", "factors")}
    facts["model_test_error_pct"] = est["model"]["test_error_pct"]
    text, src = assistant.ai_text(
        "You explain home price estimates to buyers in Pakistan. Using ONLY the JSON facts, write 3 short sentences: the "
        "estimate and range in crore, the two or three factors that moved it most and why buyers pay for them, and one "
        "practical tip. Plain text, no lists, no markdown. Say it is a sample-data model, not a valuation.",
        json.dumps(facts, ensure_ascii=False), max_tokens=700)
    if text:
        return text, src
    top = est["factors"][:3]
    drivers = ", ".join(f"{f['factor'].lower()} ({'+' if f['effect_pct'] > 0 else ''}{f['effect_pct']}%)" for f in top)
    i = est["inputs"]
    return (f"The model estimates {_crore(est['estimate_pkr'])} for a {i['bedrooms']}-bed home of {int(i['area_sqft']):,} sqft in "
            f"{i['building']} (likely {_crore(est['low_pkr'])}–{_crore(est['high_pkr'])}). Compared with an average Noor Vista unit, "
            f"the biggest drivers are {drivers}. This comes from a model trained on the society's sample prices, not a valuation."), "offline"
