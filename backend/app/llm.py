"""Which AI model the app talks to, and small provider-neutral helpers.

Provider (LLM_PROVIDER in backend/.env):
- "gemini"    -> Google Gemini (GEMINI_API_KEY). Also chosen automatically when LLM_PROVIDER is unset
                 and a GEMINI_API_KEY is present.
- "anthropic" -> Claude (ANTHROPIC_API_KEY or an `ant auth login` profile).
- "groq"      -> Groq (GROQ_API_KEY), OpenAI-compatible API. Also automatic when it is the only key set.
- otherwise   -> demo mode: every feature falls back to offline rules and says so.

Gemini and Groq are called over plain HTTPS (standard library), so no extra packages are needed.
"""

from __future__ import annotations

import base64
import json
import logging
import mimetypes
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

log = logging.getLogger("propvision.llm")

CLAUDE_MODEL = "claude-opus-5-5"
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# Tried in order. The free tier caps requests per model per day, so when one model is out of
# quota (HTTP 429) we move to the next and remember until its quota resets.
GEMINI_MODELS = [m.strip() for m in os.getenv(
    "GEMINI_MODELS", os.getenv("GEMINI_MODEL", "gemini-3-flash-preview,gemini-3.5-flash-lite,gemini-3.1-flash-lite")).split(",") if m.strip()]
_gemini_blocked: dict[str, float] = {}

PUBLIC_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public"


class Unavailable(Exception):
    """The model can't be used right now (no key, quota, network). Callers fall back to offline mode."""


class _QuotaHit(Exception):
    pass


def _key(name: str) -> str:
    return os.getenv(name, "").strip().strip("\"'")


def provider() -> str:
    p = os.getenv("LLM_PROVIDER", "").strip().lower()
    if p in ("anthropic", "claude"):
        return "claude"
    if p in ("gemini", "groq"):
        return p
    if p in ("demo", "off", "none"):  # force demo mode even with a key in .env
        return "demo"
    if p in ("", "auto"):
        if _key("GEMINI_API_KEY"):
            return "gemini"
        if _key("GROQ_API_KEY"):
            return "groq"
    return "demo"


def gemini_model() -> str | None:
    now = time.time()
    return next((m for m in GEMINI_MODELS if _gemini_blocked.get(m, 0) <= now), None)


def model_name() -> str | None:
    return {"claude": CLAUDE_MODEL, "groq": GROQ_MODEL, "gemini": gemini_model() or GEMINI_MODELS[0]}.get(provider())


def label() -> str:
    """Human label for badges, e.g. 'Gemini' or 'demo mode'."""
    return {"claude": "Claude", "gemini": "Gemini", "groq": "Groq"}.get(provider(), "demo mode")


# ---------------------------------------------------------------- HTTP
def _post(url: str, body: dict, headers: dict, timeout: float) -> dict:
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def _gemini_call(body: dict, model: str, timeout: float) -> dict:
    key = _key("GEMINI_API_KEY")
    if not key:
        raise Unavailable("no GEMINI_API_KEY")
    try:
        return _post(GEMINI_URL.format(model=model), body, {"x-goog-api-key": key}, timeout)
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
        raise Unavailable(f"Gemini HTTP {e.code}") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise Unavailable(f"Gemini unreachable: {e}") from e


def gemini_generate(body: dict, timeout: float = 45) -> tuple[dict, str]:
    """generateContent on the first Gemini model with quota left. Returns (response, model used)."""
    while (model := gemini_model()):
        try:
            return _gemini_call(body, model, timeout), model
        except _QuotaHit:
            continue
    raise Unavailable("every Gemini model is out of quota")


def groq_chat(body: dict, timeout: float = 45) -> dict:
    key = _key("GROQ_API_KEY")
    if not key:
        raise Unavailable("no GROQ_API_KEY")
    try:
        return _post(GROQ_URL, {"model": GROQ_MODEL, **body}, {"Authorization": f"Bearer {key}"}, timeout)
    except urllib.error.HTTPError as e:
        log.warning("Groq HTTP %s: %s", e.code, e.read()[:300].decode(errors="replace"))
        raise Unavailable(f"Groq HTTP {e.code}") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise Unavailable(f"Groq unreachable: {e}") from e


# ---------------------------------------------------------------- images
def load_public_image(path: str) -> tuple[str, bytes] | None:
    """Reads a picture the site serves (e.g. /generated/interiors/hills/kitchen.jpg). Refuses anything outside public/."""
    if not path or not path.startswith("/"):
        return None
    f = (PUBLIC_DIR / path.lstrip("/")).resolve()
    if PUBLIC_DIR.resolve() not in f.parents or not f.is_file() or f.stat().st_size > 8_000_000:
        return None
    mime = mimetypes.guess_type(f.name)[0] or ""
    if mime not in ("image/jpeg", "image/png", "image/webp"):
        return None
    return mime, f.read_bytes()


# ---------------------------------------------------------------- one-shot text
def text(system: str, user: str, max_tokens: int = 1500, image: tuple[str, bytes] | None = None,
         history: list[dict] | None = None) -> tuple[str | None, str]:
    """One short answer from the configured model. Returns (text or None, source).
    source is 'gemini' | 'claude' | 'groq', or 'offline' when no model answered (the caller then uses rules)."""
    p = provider()
    turns = [t for t in (history or []) if t.get("role") in ("user", "assistant") and isinstance(t.get("content"), str)]
    while turns and turns[0]["role"] != "user":
        turns.pop(0)
    try:
        if p == "gemini":
            parts: list[dict] = []
            if image:
                parts.append({"inlineData": {"mimeType": image[0], "data": base64.b64encode(image[1]).decode()}})
            parts.append({"text": user})
            contents = [{"role": "user" if t["role"] == "user" else "model", "parts": [{"text": t["content"][:3000]}]} for t in turns]
            contents.append({"role": "user", "parts": parts})
            data, _ = gemini_generate({"systemInstruction": {"parts": [{"text": system}]}, "contents": contents,
                                       "generationConfig": {"maxOutputTokens": max(max_tokens, 1024)}})
            cand = (data.get("candidates") or [{}])[0]
            out = "".join(x.get("text", "") for x in (cand.get("content") or {}).get("parts", []) if not x.get("thought")).strip()
            return (out or None), ("gemini" if out else "offline")
        if p == "groq":
            msgs = [{"role": "system", "content": system}, *({"role": t["role"], "content": t["content"][:3000]} for t in turns),
                    {"role": "user", "content": user}]
            data = groq_chat({"messages": msgs, "max_tokens": max_tokens})
            out = (data["choices"][0]["message"].get("content") or "").strip()
            return (out or None), ("groq" if out else "offline")
        if p == "claude":
            return _claude_text(system, user, max_tokens, image, turns)
    except Unavailable as e:
        log.warning("%s unavailable (%s); offline fallback", p, e)
    return None, "offline"


def _claude_text(system: str, user: str, max_tokens: int, image, turns) -> tuple[str | None, str]:
    import anthropic

    content: list[dict] = []
    if image:
        content.append({"type": "image", "source": {"type": "base64", "media_type": image[0],
                                                    "data": base64.b64encode(image[1]).decode()}})
    content.append({"type": "text", "text": user})
    msgs = [{"role": t["role"], "content": t["content"][:3000]} for t in turns] + [{"role": "user", "content": content}]
    try:
        response = anthropic.Anthropic(timeout=60.0).beta.messages.create(
            model=CLAUDE_MODEL, max_tokens=max_tokens, system=system, messages=msgs,
            output_config={"effort": "low"}, betas=["server-side-fallback-2026-07-01"], fallbacks="default")
    except TypeError as e:  # no credentials configured
        if "authentication" not in str(e).lower():
            raise
        return None, "offline"
    except (anthropic.AuthenticationError, anthropic.RateLimitError, anthropic.APIStatusError, anthropic.APIConnectionError) as e:
        log.warning("Claude unavailable (%s); offline fallback", type(e).__name__)
        return None, "offline"
    if response.stop_reason == "refusal":
        return None, "offline"
    out = "".join(b.text for b in response.content if b.type == "text").strip()
    return (out or None), ("claude" if out else "offline")
