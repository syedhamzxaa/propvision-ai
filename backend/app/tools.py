"""AI tools: price estimator, investment calculator, smart recommendations, interior design ideas.

Everything here runs offline in pure Python. The price model is trained on a SYNTHETIC sample
dataset (data/price_samples.csv) and is a demo, not a valuation.
"""
from __future__ import annotations

import csv
import json
import math
import random
import re
from pathlib import Path

from . import assistant

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
SAMPLES = DATA_DIR / "price_samples.csv"

# Typical asking price per sqft (PKR) used only to GENERATE the synthetic training data.
LOCALITIES = {
    "Blue Area, Islamabad": ("Islamabad", 46000),
    "E-11, Islamabad": ("Islamabad", 26000),
    "Bahria Town, Islamabad": ("Islamabad", 30000),
    "DHA, Islamabad": ("Islamabad", 34000),
    "Gulberg, Lahore": ("Lahore", 36000),
    "DHA, Lahore": ("Lahore", 42000),
    "Johar Town, Lahore": ("Lahore", 22000),
    "Bahria Town, Lahore": ("Lahore", 24000),
    "Hayatabad, Peshawar": ("Peshawar", 18000),
    "University Town, Peshawar": ("Peshawar", 21000),
}
LOCALITY_OF_LISTING = {  # listing location text -> locality key
    "blue area": "Blue Area, Islamabad", "e-11": "E-11, Islamabad", "bahria town phase": "Bahria Town, Islamabad",
    "gulberg": "Gulberg, Lahore", "dha phase": "DHA, Lahore", "johar town": "Johar Town, Lahore",
    "hayatabad": "Hayatabad, Peshawar", "university town": "University Town, Peshawar",
}


def locality_for(p: dict) -> str | None:
    loc = p["location"].lower()
    for k, v in LOCALITY_OF_LISTING.items():
        if k in loc:
            return v
    return None


# ---------------------------------------------------------------- synthetic data + model
def _generate_samples(n: int = 400) -> list[dict]:
    rnd = random.Random(42)
    rows = []
    for _ in range(n):
        loc = rnd.choice(list(LOCALITIES))
        city, ppsf = LOCALITIES[loc]
        kind = rnd.choice(["apartment", "apartment", "house"])
        sqft = rnd.randint(500, 2200) if kind == "apartment" else rnd.randint(1500, 6000)
        beds = max(1, min(7, round(sqft / (550 if kind == "apartment" else 800) + rnd.uniform(-0.6, 0.6))))
        baths = max(1, min(beds + 1, beds + rnd.choice([-1, 0, 0, 1])))
        age = rnd.randint(0, 25)
        parking = 1 if (kind == "house" or rnd.random() < 0.7) else 0
        price = (sqft * ppsf * (1.08 if kind == "house" else 1.0) * (1 - 0.009 * age)
                 * (1.03 if parking else 1.0) * (1 + 0.025 * (baths - beds)) * math.exp(rnd.gauss(0, 0.09)))
        rows.append({"locality": loc, "city": city, "type": kind, "area_sqft": sqft, "bedrooms": beds,
                     "bathrooms": baths, "age_years": age, "parking": parking, "price_pkr": int(round(price, -4))})
    return rows


def _load_samples() -> list[dict]:
    if not SAMPLES.exists():
        rows = _generate_samples()
        with SAMPLES.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)
    with SAMPLES.open(encoding="utf-8") as f:
        return [{k: (v if k in ("locality", "city", "type") else float(v)) for k, v in r.items()} for r in csv.DictReader(f)]


LOC_KEYS = list(LOCALITIES)


def _features(r: dict) -> list[float]:
    return ([1.0, math.log(r["area_sqft"]), float(r["bedrooms"]), float(r["bathrooms"]), float(r["age_years"]),
             1.0 if r["type"] == "house" else 0.0, float(r["parking"])]
            + [1.0 if r["locality"] == k else 0.0 for k in LOC_KEYS[1:]])


FEATURE_NAMES = ["intercept", "size", "bedrooms", "bathrooms", "age", "house", "parking"] + LOC_KEYS[1:]


def _solve(a: list[list[float]], b: list[float]) -> list[float]:
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(m[r][c]))
        m[c], m[piv] = m[piv], m[c]
        for r in range(n):
            if r != c and m[r][c]:
                f = m[r][c] / m[c][c]
                m[r] = [x - f * y for x, y in zip(m[r], m[c])]
    return [m[i][n] / m[i][i] for i in range(n)]


class PriceModel:
    """Ridge-regularised linear regression on log(price), solved with the normal equations."""

    def __init__(self, rows: list[dict]):
        rnd = random.Random(7)
        rows = rows[:]
        rnd.shuffle(rows)
        cut = int(len(rows) * 0.8)
        train, test = rows[:cut], rows[cut:]
        self.coef = self._fit(train)
        errs = [abs(math.exp(self._log_pred(r)) - r["price_pkr"]) / r["price_pkr"] for r in test]
        self.test_mape = sum(errs) / len(errs)
        self.coef = self._fit(rows)  # final model on all rows
        resid = [math.log(r["price_pkr"]) - self._log_pred(r) for r in rows]
        self.sigma = math.sqrt(sum(e * e for e in resid) / (len(rows) - len(self.coef)))
        self.n = len(rows)
        self.mean = [sum(col) / len(rows) for col in zip(*(_features(r) for r in rows))]

    @staticmethod
    def _fit(rows: list[dict], lam: float = 1e-3) -> list[float]:
        x = [_features(r) for r in rows]
        y = [math.log(r["price_pkr"]) for r in rows]
        k = len(x[0])
        xtx = [[sum(row[i] * row[j] for row in x) + (lam if i == j and i else 0.0) for j in range(k)] for i in range(k)]
        xty = [sum(row[i] * yy for row, yy in zip(x, y)) for i in range(k)]
        return _solve(xtx, xty)

    def _log_pred(self, r: dict) -> float:
        return sum(c * f for c, f in zip(self.coef, _features(r)))

    def estimate(self, r: dict) -> dict:
        lp = self._log_pred(r)
        price = math.exp(lp)
        lo, hi = math.exp(lp - 1.28 * self.sigma), math.exp(lp + 1.28 * self.sigma)  # ~80% range
        feats = _features(r)
        factors = []
        loc_log = 0.0
        for name, c, f, m in zip(FEATURE_NAMES, self.coef, feats, self.mean):
            if name == "intercept":
                continue
            if name in LOCALITIES:  # location is one factor, not one per locality
                loc_log += c * (f - m)
                continue
            effect = math.exp(c * (f - m)) - 1  # vs an average sample home
            if abs(effect) >= 0.01:
                factors.append({"factor": _label(name, r), "effect_pct": round(effect * 100, 1)})
        factors.append({"factor": f"Location: {r['locality']}", "effect_pct": round((math.exp(loc_log) - 1) * 100, 1)})
        factors.sort(key=lambda d: -abs(d["effect_pct"]))
        return {"estimate_pkr": int(round(price, -4)), "low_pkr": int(round(lo, -4)), "high_pkr": int(round(hi, -4)),
                "per_sqft_pkr": int(round(price / r["area_sqft"])), "factors": factors[:6],
                "model": {"type": "Linear regression on log(price)", "training_rows": self.n,
                          "test_error_pct": round(self.test_mape * 100, 1),
                          "note": "Demo model trained on SYNTHETIC sample data — not a real valuation."}}


def _label(name: str, r: dict) -> str:
    return {"size": f"Size ({int(r['area_sqft']):,} sqft)", "bedrooms": f"{int(r['bedrooms'])} bedrooms",
            "bathrooms": f"{int(r['bathrooms'])} bathrooms", "age": f"Age ({int(r['age_years'])} years)",
            "house": "House (vs apartment)" if r["type"] == "house" else "Apartment (vs house)",
            "parking": "Dedicated parking" if r["parking"] else "No dedicated parking"}.get(name, f"Location: {name}")


_model: PriceModel | None = None


def model() -> PriceModel:
    global _model
    if _model is None:
        _model = PriceModel(_load_samples())
    return _model


def estimate_price(locality: str, type_: str, area_sqft: float, bedrooms: int, bathrooms: int,
                   age_years: int, parking: bool) -> dict:
    if locality not in LOCALITIES:
        raise ValueError("Unknown locality")
    r = {"locality": locality, "city": LOCALITIES[locality][0], "type": type_.lower(), "area_sqft": area_sqft,
         "bedrooms": bedrooms, "bathrooms": bathrooms, "age_years": age_years, "parking": 1 if parking else 0}
    out = model().estimate(r)
    top = out["factors"][:3]
    reasons = ", ".join(f"{f['factor'].lower()} ({'+' if f['effect_pct'] > 0 else ''}{f['effect_pct']}%)" for f in top)
    out["explanation"] = (f"For {'an' if type_.lower().startswith('a') else 'a'} {type_.lower()} of {int(area_sqft):,} sqft in {locality}, the demo model estimates about "
                          f"PKR {out['estimate_pkr'] / 1e7:.2f} crore (likely range {out['low_pkr'] / 1e7:.2f}–"
                          f"{out['high_pkr'] / 1e7:.2f} crore). Biggest drivers compared with an average sample home: {reasons}.")
    return out


# ---------------------------------------------------------------- investment calculator
def investment(price: float, monthly_rent: float, down_payment_pct: float, loan_rate_pct: float, loan_years: int,
               maintenance_pct: float, vacancy_pct: float, tax_and_fees_pct: float, management_pct: float,
               appreciation_pct: float, hold_years: int, closing_costs_pct: float) -> dict:
    annual_rent = monthly_rent * 12
    effective_rent = annual_rent * (1 - vacancy_pct / 100)
    expenses = {
        "Maintenance": price * maintenance_pct / 100,
        "Property tax & fees": price * tax_and_fees_pct / 100,
        "Management": effective_rent * management_pct / 100,
    }
    total_exp = sum(expenses.values())
    noi = effective_rent - total_exp
    down = price * down_payment_pct / 100
    closing = price * closing_costs_pct / 100
    loan = price - down
    r = loan_rate_pct / 100 / 12
    n = loan_years * 12
    monthly_payment = (loan / n if r == 0 else loan * r / (1 - (1 + r) ** -n)) if loan > 0 and n > 0 else 0.0
    debt_service = monthly_payment * 12
    cash_flow = noi - debt_service
    cash_in = down + closing
    # Loan balance after the holding period.
    k = min(hold_years * 12, n)
    balance = loan * (1 + r) ** k - (monthly_payment * (((1 + r) ** k - 1) / r) if r else monthly_payment * k) if loan > 0 else 0.0
    balance = max(balance, 0.0)
    future_value = price * (1 + appreciation_pct / 100) ** hold_years
    equity_end = future_value - balance
    total_profit = equity_end - cash_in + cash_flow * hold_years
    return {
        "gross_yield_pct": round(annual_rent / price * 100, 2),
        "net_yield_pct": round(noi / price * 100, 2),
        "annual_rent_pkr": round(annual_rent), "effective_rent_pkr": round(effective_rent),
        "expenses_pkr": {k: round(v) for k, v in expenses.items()}, "total_expenses_pkr": round(total_exp),
        "noi_pkr": round(noi), "monthly_loan_payment_pkr": round(monthly_payment),
        "annual_cash_flow_pkr": round(cash_flow), "cash_invested_pkr": round(cash_in),
        "cash_on_cash_pct": round(cash_flow / cash_in * 100, 2) if cash_in else None,
        "future_value_pkr": round(future_value), "loan_balance_end_pkr": round(balance),
        "total_profit_pkr": round(total_profit),
        "total_roi_pct": round(total_profit / cash_in * 100, 1) if cash_in else None,
        "annualised_roi_pct": round(((1 + total_profit / cash_in) ** (1 / hold_years) - 1) * 100, 2)
        if cash_in and hold_years and total_profit > -cash_in else None,
        "assumptions": [
            f"Vacancy {vacancy_pct}% of the year", f"Maintenance {maintenance_pct}% of price per year",
            f"Property tax and fees {tax_and_fees_pct}% of price per year", f"Management {management_pct}% of collected rent",
            f"Prices grow {appreciation_pct}% a year for {hold_years} years", f"Closing costs {closing_costs_pct}% of price",
            f"Loan: {100 - down_payment_pct:g}% of price at {loan_rate_pct}% for {loan_years} years" if down_payment_pct < 100 else "No loan (cash purchase)",
            "Rent stays flat; income tax not included. Illustration only — not financial advice.",
        ],
    }


def default_rent(p: dict) -> int:
    """Rough monthly rent guess for prefilling the calculator (gross yield ~4.5% flats, ~3.5% houses)."""
    y = 0.035 if p["type"] == "house" else 0.045
    return int(round(p["price_pkr"] * y / 12, -3))


# ---------------------------------------------------------------- smart recommendations
CITY_WORDS = {"islamabad": "Islamabad", "isb": "Islamabad", "lahore": "Lahore", "lhr": "Lahore", "peshawar": "Peshawar"}
FACILITY_WORDS = {"parking": "Parking", "gym": "Gym", "lift": "Lift", "elevator": "Lift", "security": "24/7 Security",
                  "backup": "Backup Power", "generator": "Backup Power", "garden": "Garden", "lawn": "Garden",
                  "pool": "Swimming Pool", "mosque": "Mosque", "school": "School", "park": "Park"}


def _money(num: str, unit: str | None) -> float:
    v = float(num.replace(",", ""))
    unit = (unit or "").lower()
    if unit.startswith(("crore", "cr")):
        return v * 1e7
    if unit.startswith(("lakh", "lac")):
        return v * 1e5
    if unit in ("m", "million", "mn"):
        return v * 1e6
    return v if v > 10000 else v * 1e7  # a bare small number is most likely crore


MONEY = r"(\d+(?:[.,]\d+)?)\s*(crore|cr|lakh|lac|million|mn|m)?\b"


def parse_query_rules(q: str) -> dict:
    s = q.lower()
    f: dict = {}
    for w, c in CITY_WORDS.items():
        if re.search(rf"\b{w}\b", s):
            f["city"] = c
    for area in ["dha", "gulberg", "bahria", "johar", "hayatabad", "e-11", "blue area", "university town"]:
        if area in s:
            f["area"] = area
    if re.search(r"\b(house|villa|bungalow|home with garden)\b", s):
        f["type"] = "house"
    elif re.search(r"\b(apartment|flat|studio|condo)\b", s):
        f["type"] = "apartment"
    m = re.search(r"(\d+)\s*(?:-|\s)?(?:bed|bedroom|bhk|room)", s)
    if m:
        f["min_bedrooms"] = int(m.group(1))
    if "studio" in s:
        f["max_bedrooms"] = 1
    fam = re.search(r"family of (\d+)|(\d+)\s*(?:family members|people|persons|kids|children)", s)
    if fam:
        n = int(fam.group(1) or fam.group(2))
        if "kids" in s or "children" in s:
            n += 2
        f["min_bedrooms"] = max(f.get("min_bedrooms", 0), math.ceil(n / 2))
    between = re.search(rf"between\s+{MONEY}\s+(?:and|to|-)\s+{MONEY}", s)
    under = re.search(rf"(?:under|below|less than|upto|up to|max|within|budget(?: of| is)?)\s+(?:pkr\s*|rs\.?\s*)?{MONEY}", s)
    over = re.search(rf"(?:over|above|more than|at least|min)\s+(?:pkr\s*|rs\.?\s*)?{MONEY}", s)
    if between:
        f["min_price"] = _money(between.group(1), between.group(2) or between.group(4))
        f["max_price"] = _money(between.group(3), between.group(4))
    else:
        if under:
            f["max_price"] = _money(under.group(1), under.group(2))
        if over:
            f["min_price"] = _money(over.group(1), over.group(2))
    facs = sorted({v for k, v in FACILITY_WORDS.items() if re.search(rf"\b{k}s?\b", s)})
    if facs:
        f["facilities"] = facs
    if re.search(r"\b(invest|rental|rent out|yield)", s):
        f["goal"] = "investment"
    # Noor Vista specifics: building, view, floor and availability
    for word, bid in BUILDING_WORDS.items():
        if re.search(rf"\b{word}\b", s):
            f["building"] = bid
            break
    if re.search(r"\b(lake|park|pond)\b", s):
        f["view"] = "lake"
    elif re.search(r"\b(hills?|margalla|mountains?|pahar)\b", s):
        f["view"] = "hills"
    elif re.search(r"\bprivate garden\b", s):
        f["view"] = "garden"
    if re.search(r"\b(high|top|upper)\s*(floor|storey|level)", s) or "oonchi" in s:
        f["floor"] = "high"
    elif re.search(r"\b(ground|low|lower|first)\s*(floor|storey|level)", s):
        f["floor"] = "low"
    if re.search(r"\b(available|ready|for sale|khali)\b", s):
        f["available"] = True
    return f


BUILDING_WORDS = {"crest": "crest", "margalla crest": "crest", "tower": "crest", "pinewood": "pinewood",
                  "hillview": "hillview", "courtyard": "courtyard", "orchid": "orchid", "manor": "manor",
                  "terracotta": "terracotta", "spanish": "terracotta", "garden villas? east": "garden-east",
                  "garden villas? west": "garden"}
VIEW_NAMES = {"lake": "Central park and lake", "hills": "Margalla Hills", "garden": "Private garden"}


def parse_query(q: str) -> tuple[dict, str]:
    text, src = assistant.ai_text(
        "Turn a home-buyer's search request for Noor Vista Enclave (a fictional gated society in Islamabad) into JSON filters. "
        "Reply with ONLY a JSON object using any of: "
        'city ("Islamabad"|"Lahore"|"Peshawar"), area (lowercase locality like "dha"), type ("house"|"apartment"), '
        "min_bedrooms, max_bedrooms (ints), min_price, max_price (PKR numbers; 1 crore = 10,000,000, 1 lakh = 100,000), "
        'facilities (list from "Parking","Gym","Lift","24/7 Security","Backup Power","Garden","Swimming Pool","Mosque","School","Park"), '
        'goal ("investment"|"family"|"living"), building ("crest"|"pinewood"|"hillview"|"courtyard"|"orchid"|"manor"|"terracotta"|"garden"|"garden-east"), '
        'view ("lake"|"hills"|"garden"), floor ("high"|"low"), available (true if they only want homes still for sale). '
        'Omit anything not stated. The request may be in English, Urdu or Roman Urdu.',
        q[:500], max_tokens=1000)
    if text:
        m = re.search(r"\{.*\}", text, re.S)
        if m:
            try:
                f = json.loads(m.group(0))
                if isinstance(f, dict):
                    return f, src
            except json.JSONDecodeError:
                pass
    return parse_query_rules(q), "rules"


def _bname(p: dict) -> str:
    return p.get("building_name") or (p.get("society") or {}).get("building") or str(p.get("building_id"))


def recommend(q: str, properties: list[dict], limit: int = 12) -> dict:
    f, parser = parse_query(q)
    # Every home is in Noor Vista, Islamabad: an "area" or city that just names the society tells the buyer nothing.
    if re.search(r"noor|vista|enclave|faisal|islamabad", str(f.get("area", "")), re.I):
        f.pop("area")
    top_floor: dict = {}
    for p in properties:
        if p.get("floor"):
            top_floor[p.get("building_id")] = max(top_floor.get(p.get("building_id"), 0), p["floor"])
    results = []
    for p in properties:
        score, why, miss = 0.0, [], []
        if f.get("city"):
            if p["city"].lower() == str(f["city"]).lower():
                score += 3; why.append(f"In {p['city']}")
            else:
                miss.append(f"in {p['city']}, not {f['city']}"); score -= 3
        if f.get("area"):
            if str(f["area"]).lower() in p["location"].lower():
                score += 2; why.append(f"In {p['location']}")
            else:
                miss.append(f"not in {str(f['area']).upper() if len(str(f['area'])) <= 4 else str(f['area']).title()}")
        if f.get("type"):
            if p["type"] == f["type"]:
                score += 2; why.append("It's a villa" if p["type"] == "house" else "It's an apartment")
            else:
                art = lambda w: "an" if w[0] in "aeiou" else "a"
                miss.append(f"{art(p['type'])} {p['type']}, not {art(f['type'])} {f['type']}"); score -= 2
        if f.get("max_price"):
            if p["price_pkr"] <= f["max_price"]:
                score += 3; why.append(f"Within budget ({p['price_pkr'] / 1e7:.2f} crore)")
            else:
                over = (p["price_pkr"] - f["max_price"]) / f["max_price"]
                score -= 2 + 4 * over; miss.append(f"{over * 100:.0f}% over budget")
        if f.get("min_price"):
            if p["price_pkr"] >= f["min_price"]:
                score += 1
            else:
                miss.append("below your minimum price")
        if f.get("min_bedrooms"):
            if p["bedrooms"] >= f["min_bedrooms"]:
                score += 2; why.append(f"{p['bedrooms']} bedrooms (you need {f['min_bedrooms']}+)")
            else:
                score -= 2; miss.append(f"only {p['bedrooms']} bedroom{'s' if p['bedrooms'] != 1 else ''}")
        if f.get("max_bedrooms") and p["bedrooms"] > f["max_bedrooms"]:
            score -= 1; miss.append(f"{p['bedrooms']} bedrooms, more than you asked for")
        for fac in f.get("facilities", []) or []:
            want = fac.lower().replace("swimming ", "")  # "Swimming Pool" matches a listed "Pool"
            if any(want in x.lower() or x.lower() in want for x in p["facilities"]):
                score += 2; why.append(f"Has {fac}")
            else:
                miss.append(f"no {fac.lower()} listed")
        if f.get("goal") == "investment":
            y = default_rent(p) * 12 / p["price_pkr"] * 100
            score += y / 2; why.append(f"Est. gross rental yield ~{y:.1f}%")
        if f.get("building") and p.get("building_id"):
            if p["building_id"] == f["building"]:
                score += 3; why.append(f"In {_bname(p)}")
            else:
                score -= 2; miss.append(f"in {_bname(p)}")
        if f.get("view") and p.get("view"):
            want = VIEW_NAMES.get(str(f["view"]), str(f["view"]))
            if p["view"] == want:
                score += 2; why.append(f"{p['view']} view")
            else:
                score -= 1; miss.append(f"{p['view'].lower()} view, not {want.lower()}")
        if f.get("floor") and p.get("floor"):
            high = p["floor"] > top_floor.get(p.get("building_id"), 10) / 2  # upper half of its building
            if (f["floor"] == "high") == high:
                score += 1; why.append(f"Floor {p['floor']}")
            else:
                miss.append(f"floor {p['floor']}")
        status = p.get("status")
        if status == "sold":
            score -= 6; miss.append("already sold")
        elif status == "reserved":
            score -= 3 if f.get("available") else 1; miss.append("reserved")
        elif status == "available" and f.get("available"):
            score += 1; why.append("Available now")
        if p.get("has_3d_tour"):
            score += 0.2
        results.append({"property": p, "score": round(score, 2), "reasons": why, "trade_offs": miss})
    results.sort(key=lambda r: (-r["score"], r["property"]["price_pkr"]))
    results = results[:limit]
    for r in results:
        met = len([x for x in r["reasons"] if not x.startswith("Est. gross")])
        total = met + len(r["trade_offs"])
        r["match_pct"] = round(100 * met / total) if total else None
    return {"filters": f, "parser": parser, "results": results}


# ---------------------------------------------------------------- interior design ideas
STYLES = {
    "modern": {"palette": ["#F2F0EB", "#2E3138", "#B89B72", "#7A8B8C"], "materials": "matte white walls, light oak floor, black metal details",
               "furniture": "a low-profile sofa with clean lines, a slim glass-and-metal coffee table, floating media unit",
               "lighting": "warm LED cove lighting plus a statement pendant", "decor": "one large abstract canvas, two green plants"},
    "traditional pakistani": {"palette": ["#7A1F2B", "#E9D8B4", "#1F4E5F", "#C79A3B"], "materials": "carved sheesham wood, jharokha-style mirror frames, block-print textiles",
                              "furniture": "a carved wooden sofa set with deep cushions, brass-topped side tables, a floor seating corner",
                              "lighting": "brass lanterns and warm table lamps", "decor": "a hand-knotted rug, truck-art accent cushions, Multani blue pottery"},
    "minimal": {"palette": ["#FFFFFF", "#E7E3DC", "#9C9A94", "#222222"], "materials": "white plaster, pale wood, linen",
                "furniture": "only essentials: a linen sofa, one lounge chair, hidden storage", "lighting": "soft indirect light, one paper lamp",
                "decor": "empty surfaces, one ceramic vase"},
    "scandinavian": {"palette": ["#FAFAF7", "#D9CBB8", "#8FA3A1", "#3B3B3B"], "materials": "white walls, birch wood, wool and sheepskin",
                     "furniture": "a light grey fabric sofa, round wooden coffee table, spindle chairs", "lighting": "layered warm lamps, a white dome pendant",
                     "decor": "knitted throws, plants, framed prints"},
    "luxury": {"palette": ["#0F1A2B", "#C9A45C", "#F3EEE6", "#5A4632"], "materials": "marble, velvet, brushed brass",
               "furniture": "a curved velvet sofa, marble coffee table, upholstered accent chairs", "lighting": "crystal chandelier and wall sconces",
               "decor": "large mirror with a gold frame, silk curtains"},
}
BUDGET_PER_SQFT = {"modern": (2500, 5000), "traditional pakistani": (3000, 6500), "minimal": (1500, 3500),
                   "scandinavian": (2200, 4500), "luxury": (6000, 12000)}


def design(style: str, room: str, prompt: str, room_sqft: float, image: tuple[str, bytes] | None = None) -> dict:
    style = style.lower() if style.lower() in STYLES else "modern"
    s = STYLES[style]
    lo, hi = BUDGET_PER_SQFT[style]
    ideas = [f"Walls and floor: {s['materials']}.", f"Furniture: {s['furniture']}.", f"Lighting: {s['lighting']}.",
             f"Finishing touches: {s['decor']}."]
    source, seen, keep = "rules", None, []
    system = ("You are an interior designer for Pakistani homes. "
              + ("Look carefully at the room photo. " if image else "")
              + "Reply in exactly this format, plain text:\n"
              + ("SEEN: one sentence on what is in the photo now (layout, colours, furniture, light).\n"
                 "KEEP: up to 3 things worth keeping, comma-separated.\n" if image else "")
              + "Then 4-6 lines starting with '- ', each one practical change to redesign THIS room in the requested style"
              + (", naming the specific item or area in the photo it changes" if image else "")
              + ", using furniture and materials available in Pakistan. No intro, no outro.")
    text, src = assistant.ai_text(system, f"Room: {room}. Style: {style}. Size: about {int(room_sqft)} sqft. "
                                          f"Extra wishes: {prompt or 'none'}.", max_tokens=1400, image=image)
    if text:
        lines = [l.strip()[2:].strip() for l in text.splitlines() if l.strip().startswith("- ")]
        for l in text.splitlines():
            if l.strip().upper().startswith("SEEN:"):
                seen = l.split(":", 1)[1].strip()
            elif l.strip().upper().startswith("KEEP:"):
                keep = [k.strip() for k in l.split(":", 1)[1].split(",") if k.strip()][:3]
        if lines:
            ideas, source = lines[:6], src
    elif prompt:
        ideas.append(f"Your wish — \"{prompt[:120]}\" — would fit with the {style} palette above.")
    return {"style": style, "palette": s["palette"], "ideas": ideas, "source": source,
            "seen": seen, "keep": keep, "used_photo": bool(image and source in ("gemini", "claude")),
            "budget_pkr": {"low": int(round(room_sqft * lo, -4)), "high": int(round(room_sqft * hi, -4))},
            "image": None,
            "image_note": "No image-generation service is connected, so no AI image was made. "
                          "The 'after' side is only a colour-mood preview of this palette over your photo."}
