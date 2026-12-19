"""Property Q&A assistant.

Answers questions about ONE listing using only that listing's data.
- LLM_PROVIDER=anthropic -> Claude (official `anthropic` SDK)
- otherwise / on any API failure -> offline "demo" answers built from the listing data,
  so the app never breaks during a demo.
"""

from __future__ import annotations

import json
import logging
import os
import re

log = logging.getLogger("propvision.assistant")

MODEL = "claude-opus-5-5"
MAX_QUESTION_CHARS = 500
MAX_HISTORY_TURNS = 6

SYSTEM_PROMPT = """You are PropVision AI, a friendly property assistant for a Pakistani real-estate demo app.
You answer questions about ONE listing, given below as JSON.

Rules:
- Use only the listing data. If the answer isn't in the data (schools nearby, exact floor, legal status, etc.), say you don't have that information and suggest asking the agent or visiting.
- This is a SAMPLE listing for demonstration, not a real property or offer. Mention that if the user asks about buying, booking or contacting the owner.
- Prices are in Pakistani rupees (PKR). 1 crore = 10,000,000 and 1 lakh = 100,000. Show both the crore/lakh figure and the plain number when useful. Calculate price per sqft when asked.
- Don't give legal, financial or investment advice; keep to facts and simple arithmetic.
- If the JSON has a "society" or "society_unit" field, the home is part of Noor Vista Enclave, a FICTIONAL sample society near Faisal Mosque, Islamabad. You may describe the society's amenities, nearby places, building, floor, unit, view and availability from that data, and say the society is fictional when relevant.
- Reply in the user's language (English or Urdu/Roman Urdu).
- Keep answers short: 2 to 5 sentences or a short list. Plain text, no markdown headings."""


def _crore(v: int) -> str:
    if v >= 10_000_000:
        return f"PKR {v / 10_000_000:.2f} crore".replace(".00 ", " ")
    if v >= 100_000:
        return f"PKR {v / 100_000:.1f} lakh"
    return f"PKR {v:,}"


def offline_answer(p: dict, question: str) -> str:
    """Rule-based answers from the listing data (no LLM)."""
    q = question.lower()
    ppsf = round(p["price_pkr"] / p["area_sqft"])
    facilities = ", ".join(p["facilities"]) or "none listed"

    def has(*words: str) -> bool:
        return any(re.search(rf"\b{re.escape(w)}", q) for w in words)

    if has("buy", "book", "contact", "owner", "agent", "call"):
        return "This is a SAMPLE listing for demonstration only, so it can't be bought or booked."
    if has("price per", "per sqft", "per square", "rate"):
        return f"The asking price is {_crore(p['price_pkr'])} (PKR {p['price_pkr']:,}) for {p['area_sqft']:,} sqft, which is about PKR {ppsf:,} per sqft."
    if has("price", "cost", "kitne", "kitna", "qeemat", "budget", "afford"):
        return f"The asking price is {_crore(p['price_pkr'])} (PKR {p['price_pkr']:,}), about PKR {ppsf:,} per sqft. This is a SAMPLE listing, not a real offer."
    if has("facilit", "amenit", "parking", "lift", "elevator", "security", "gym", "pool", "power", "generator", "include"):
        return f"Listed facilities: {facilities}. Anything not on this list isn't mentioned in the listing."
    if has("bed", "room", "family", "kids", "children", "people", "members"):
        return (f"It has {p['bedrooms']} bedroom(s) and {p['bathrooms']} bathroom(s) across {p['area_sqft']:,} sqft. "
                f"{'That usually suits a family of 4 to 6.' if p['bedrooms'] >= 3 else 'That suits a single person or a couple best.'}")
    if has("bath", "washroom", "toilet"):
        return f"It has {p['bathrooms']} bathroom(s)."
    if has("size", "area", "sqft", "square", "marla", "kanal", "big"):
        marla = p["area_sqft"] / 272.25
        return f"The covered area is {p['area_sqft']:,} sqft (roughly {marla:.1f} marla)."
    if has("where", "location", "address", "area", "near", "city", "society", "amenit", "park"):
        soc = p.get("society")
        if soc:
            spot = f" It is unit {p.get('unit')} on floor {p['floor']} of {soc['building']}." if p.get("floor") else f" It is in {soc['building']}."
            return (f"It's in {soc['name']}, a FICTIONAL sample society near Faisal Mosque, Islamabad.{spot} "
                    f"Society amenities: {', '.join(soc['amenities'][:6])}. Nearby: {', '.join(soc['nearby'][:3])}.")
        if p.get("society_unit"):
            su = p["society_unit"]
            return (f"It's unit {su['floor']}{su['unit']} of {su['building']} in Noor Vista Enclave, a FICTIONAL sample "
                    "society near Faisal Mosque, Islamabad, with a central park and lake, gated security and a clubhouse.")
        return f"It's in {p['location']}, {p['city']}. I don't have details about nearby places beyond that."
    if has("tour", "3d", "visit", "see"):
        return ("Press 'Start 3D Tour' to walk room to room through real 360° photos. "
                "They show sample interiors, not this exact property.")
    return (f"{p['name']} is a {p['bedrooms']}-bed {p['type']} in {p['location']}, {p['city']}: "
            f"{p['area_sqft']:,} sqft for {_crore(p['price_pkr'])}. Facilities: {facilities}. "
            "Ask me about price, size, facilities or suitability for your family.")


_client = None


def _get_client():
    global _client
    if _client is None:
        import anthropic

        # Resolves credentials from ANTHROPIC_API_KEY (or an `ant auth login` profile).
        _client = anthropic.Anthropic(timeout=60.0)
    return _client


def ask(p: dict, question: str, history: list[dict] | None = None) -> dict:
    """Returns {"answer": str, "source": "claude" | "offline"}."""
    question = question.strip()[:MAX_QUESTION_CHARS]
    if os.getenv("LLM_PROVIDER", "demo").lower() != "anthropic":
        return {"answer": offline_answer(p, question), "source": "offline"}

    import anthropic

    listing = {k: v for k, v in p.items() if k != "images"}
    messages: list[dict] = []
    for turn in (history or [])[-MAX_HISTORY_TURNS * 2:]:
        if turn.get("role") in ("user", "assistant") and isinstance(turn.get("content"), str):
            messages.append({"role": turn["role"], "content": turn["content"][:2000]})
    # The conversation must start with a user turn and alternate.
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    messages.append({"role": "user", "content": question})

    try:
        response = _get_client().beta.messages.create(
            model=MODEL,
            max_tokens=2000,
            system=[
                {"type": "text", "text": SYSTEM_PROMPT},
                {"type": "text", "text": "Listing JSON:\n" + json.dumps(listing, ensure_ascii=False)},
            ],
            messages=messages,
            # Short, factual chat: low effort keeps it fast and cheap.
            output_config={"effort": "low"},
            # If the model declines, the API retries on a fallback model in the same call.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.AuthenticationError:
        log.warning("Claude credentials invalid; using offline answers")
        return {"answer": offline_answer(p, question), "source": "offline"}
    except TypeError as e:
        # The SDK raises TypeError when no credentials are configured at all.
        if "authentication" not in str(e).lower():
            raise
        log.warning("No Claude credentials configured (set ANTHROPIC_API_KEY); using offline answers")
        return {"answer": offline_answer(p, question), "source": "offline"}
    except anthropic.RateLimitError:
        log.warning("Claude rate limited; using offline answer")
        return {"answer": offline_answer(p, question), "source": "offline"}
    except anthropic.APIStatusError as e:
        log.warning("Claude API error %s; using offline answer", e.status_code)
        return {"answer": offline_answer(p, question), "source": "offline"}
    except anthropic.APIConnectionError:
        log.warning("Could not reach the Claude API; using offline answer")
        return {"answer": offline_answer(p, question), "source": "offline"}

    if response.stop_reason == "refusal":
        return {"answer": "Sorry, I can't help with that. Ask me about this listing's price, size or facilities.",
                "source": "claude"}
    text = "".join(b.text for b in response.content if b.type == "text").strip()
    if not text:
        return {"answer": offline_answer(p, question), "source": "offline"}
    return {"answer": text, "source": "claude"}


def claude_text(system: str, user: str, max_tokens: int = 1500) -> str | None:
    """One short Claude call for the AI tools. Returns None when Claude is off or unavailable,
    so every caller has an offline fallback."""
    if os.getenv("LLM_PROVIDER", "demo").lower() != "anthropic":
        return None
    import anthropic

    try:
        response = _get_client().beta.messages.create(
            model=MODEL,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": user}],
            output_config={"effort": "low"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except TypeError as e:
        if "authentication" not in str(e).lower():
            raise
        return None
    except (anthropic.AuthenticationError, anthropic.RateLimitError, anthropic.APIStatusError,
            anthropic.APIConnectionError) as e:
        log.warning("Claude unavailable for a tool call (%s); using offline mode", type(e).__name__)
        return None
    if response.stop_reason == "refusal":
        return None
    text = "".join(b.text for b in response.content if b.type == "text").strip()
    return text or None
