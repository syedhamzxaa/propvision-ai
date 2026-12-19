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
GROQ_MODELS = [m.strip() for m in os.getenv(
    "GROQ_MODELS", os.getenv("GROQ_MODEL", "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b")).split(",") if m.strip()]
GROQ_MODEL = GROQ_MODELS[0]
_groq_blocked: dict[str, float] = {}
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# Tried in order. The free tier caps requests per model per day, so when one model is out of
# quota (HTTP 429) we move to the next and remember until its quota resets.
GEMINI_MODELS = [m.strip() for m in os.getenv(
    "GEMINI_MODELS", os.getenv("GEMINI_MODEL", "gemini-3-flash-preview,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.1-flash-lite-preview,gemini-flash-lite-latest")).split(",") if m.strip()]
_gemini_blocked: dict[str, float] = {}

PUBLIC_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public"


class Unavailable(Exception):
    """The model can't be used right now (no key, quota, network). Callers fall back to offline mode."""


class _QuotaHit(Exception):
    pass


class ModelError(Exception):
    """This one model failed (bad request, server error, timeout); another model may still work."""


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
    return model_for(provider())


def model_for(p: str) -> str | None:
    return {"claude": CLAUDE_MODEL, "groq": groq_model() or GROQ_MODELS[0], "gemini": gemini_model() or GEMINI_MODELS[0]}.get(p)


def chain() -> list[str]:
    """Live providers to try, in order: the chosen one first, then every other provider that has a key.
    With GEMINI_API_KEY and GROQ_API_KEY both set, Groq backs up Gemini (or the other way round)."""
    first = provider()
    if first == "demo":
        return []
    out = [first]
    for p, k in (("gemini", "GEMINI_API_KEY"), ("groq", "GROQ_API_KEY"), ("claude", "ANTHROPIC_API_KEY")):
        if p not in out and _key(k) and os.getenv("LLM_PROVIDER", "").strip().lower() not in ("demo", "off", "none"):
            out.append(p)
    return out


def groq_model() -> str | None:
    now = time.time()
    return next((m for m in GROQ_MODELS if _groq_blocked.get(m, 0) <= now), None)


def label() -> str:
    """Human label for badges, e.g. 'Gemini' or 'demo mode'."""
    return {"claude": "Claude", "gemini": "Gemini", "groq": "Groq"}.get(provider(), "demo mode")


# ---------------------------------------------------------------- HTTP
def _post(url: str, body: dict, headers: dict, timeout: float) -> dict:
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "User-Agent": "propvision-demo/1.0", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def _gemini_call(body: dict, model: str, timeout: float) -> dict:
    key = _key("GEMINI_API_KEY")
    if not key:
        raise Unavailable("no GEMINI_API_KEY")
    try:
        return _post(GEMINI_URL.format(model=model), {k: v for k, v in body.items() if not k.startswith("_")},
                     {"x-goog-api-key": key}, timeout)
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
            if wait <= 12 and not body.get("_retried"):
                # per-minute limit: wait it out on the same model instead of giving up on it
                log.warning("Gemini %s per-minute limit; retrying in %.0fs", model, wait)
                time.sleep(wait + 0.5)
                return _gemini_call({**body, "_retried": True}, model, timeout)
            _gemini_blocked[model] = time.time() + wait
            log.warning("Gemini %s out of quota for %.0fs; trying the next model", model, wait)
            raise _QuotaHit(model) from e
        log.warning("Gemini %s HTTP %s: %s", model, e.code, raw[:300].decode(errors="replace"))
        if e.code in (401, 403):
            raise Unavailable(f"Gemini HTTP {e.code} (check GEMINI_API_KEY)") from e
        _gemini_blocked[model] = time.time() + 120
        raise ModelError(f"Gemini {model} HTTP {e.code}") from e
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        log.warning("Gemini %s unreachable: %s", model, e)
        _gemini_blocked[model] = time.time() + 120
        raise ModelError(f"Gemini {model} unreachable: {e}") from e


def gemini_generate(body: dict, timeout: float = 45, prepare=None) -> tuple[dict, str]:
    """generateContent on the first Gemini model that works. Returns (response, model used).
    prepare(body, model) may adapt the request for a model (e.g. when switching models mid-task)."""
    while (model := gemini_model()):
        try:
            return _gemini_call(prepare(body, model) if prepare else body, model, timeout), model
        except (_QuotaHit, ModelError):
            continue
    raise Unavailable("no Gemini model is available right now (free-tier limits)")


def groq_chat(body: dict, timeout: float = 45) -> dict:
    """Chat completion on the first Groq model with capacity left (falls through on 429 / model errors)."""
    key = _key("GROQ_API_KEY")
    if not key:
        raise Unavailable("no GROQ_API_KEY")
    while (model := groq_model()):
        for attempt in (1, 2):
            try:
                data = _post(GROQ_URL, {"model": model, **body}, {"Authorization": f"Bearer {key}"}, timeout)
                data["_model"] = model
                return data
            except urllib.error.HTTPError as e:
                raw = e.read()[:400].decode(errors="replace")
                if e.code in (401, 403):
                    log.warning("Groq HTTP %s: %s", e.code, raw)
                    raise Unavailable(f"Groq HTTP {e.code} (check GROQ_API_KEY)") from e
                if e.code == 400 and "tool_use_failed" in raw and attempt == 1:
                    continue  # the model produced a malformed tool call: ask again once
                wait = 60.0
                if e.code == 429:
                    try:
                        wait = float(e.headers.get("retry-after") or 60)
                    except ValueError:
                        pass
                    if wait <= 8 and attempt == 1:
                        time.sleep(wait + 0.3)
                        continue
                log.warning("Groq %s HTTP %s (%s); trying the next model", model, e.code, raw[:200])
                _groq_blocked[model] = time.time() + max(wait, 30)
                break
            except (urllib.error.URLError, TimeoutError, OSError) as e:
                log.warning("Groq %s unreachable: %s", model, e)
                _groq_blocked[model] = time.time() + 60
                break
    raise Unavailable("no Groq model is available right now")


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
    turns = [t for t in (history or []) if t.get("role") in ("user", "assistant") and isinstance(t.get("content"), str)]
    while turns and turns[0]["role"] != "user":
        turns.pop(0)
    for p in chain():
        if image and p == "groq":
            continue  # Groq's models here read text only; a photo task needs Gemini or Claude
        out, src = _text_one(p, system, user, max_tokens, image, turns)
        if out:
            return out, src
    return None, "offline"


def _text_one(p: str, system: str, user: str, max_tokens: int, image, turns: list[dict]) -> tuple[str | None, str]:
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
            data = groq_chat({"messages": msgs, "max_tokens": min(max_tokens + 800, 2000)})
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
