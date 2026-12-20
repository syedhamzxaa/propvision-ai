"""Tour export: saves the frames and clips recorded along a home's camera path, plus a Seedance prompt per shot.

Used to make an AI-styled walk-through video (e.g. in Higgsfield with Seedance): upload each shot's start and
end frame (or its clip as a guide video) with its prompt. Files go to exports/tours/<unit>/ on this machine.
Writing is only allowed from this computer (localhost), never from the internet once the site is hosted.
"""
from __future__ import annotations

import base64
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from . import plans

ROOT = Path(__file__).resolve().parents[2] / "exports" / "tours"
router = APIRouter(prefix="/api/tour")

ROOM_WORDS = {
    "corridor": "entrance hall", "living": "living room", "dining": "dining room", "kitchen": "kitchen",
    "bedroom": "bedroom", "bath": "bathroom", "drawing": "formal drawing room", "lounge": "family lounge",
    "study": "library study", "stairs": "staircase",
}
MOTION = {
    "dolly": "slow steady forward dolly, eye level, gimbal-smooth, no cuts",
    "pan": "slow forward dolly with a gentle pan, eye level, gimbal-smooth, no cuts",
}


def _local(request: Request) -> None:
    host = request.client.host if request.client else ""
    if host not in ("127.0.0.1", "::1", "localhost"):
        raise HTTPException(403, "Tour export only works on the computer running the site")


def _safe(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9_.-]", "-", name)[:80]
    if not s or s.startswith("."):
        raise HTTPException(400, "Bad file name")
    return s


class Shot(BaseModel):
    name: str
    label: str
    type: str
    level: str = ""
    motion: str = "dolly"


class Start(BaseModel):
    unit: str
    shots: list[Shot] = Field(max_length=20)


class Upload(BaseModel):
    unit: str
    name: str
    data: str            # data URL (image/png, image/jpeg or video/webm)


@router.post("/start")
def start(body: Start, request: Request):
    _local(request)
    plan = plans.plan_for_unit(body.unit)
    st = plan["style"]
    folder = ROOT / _safe(body.unit)
    folder.mkdir(parents=True, exist_ok=True)
    look = st["label"].split(":", 1)[-1].strip()
    view = {"city": "city lights at dusk through the windows", "pines": "pine-covered hills through the windows",
            "garden": "a landscaped garden through the windows", "hills": "green Margalla hills through the windows"}[plan["outdoor"]["view"]]
    lines = [
        f"# AI walk-through kit: {body.unit}",
        "",
        f"Style: {st['label']}. Ceiling height {plan['ceiling']} m. Fictional sample home, to scale.",
        "",
        "For each shot, upload `<shot>-start.jpg` as the first frame and `<shot>-end.jpg` as the last frame",
        "(image-to-video, start and end frame), paste the prompt, 5 s, 16:9. If the model accepts a guide video,",
        "upload `<shot>.webm` instead. Keep the same settings for every shot so the clips match.",
        "",
        "Negative prompt (all shots): people, text, watermark, distorted furniture, warped walls, fisheye, fast motion, camera shake, cuts",
        "",
    ]
    for i, s in enumerate(body.shots, 1):
        room = ROOM_WORDS.get(s.type, s.type)
        lines += [
            f"## {i}. {s.label} ({s.level})  -  files: {_safe(s.name)}-start.jpg, {_safe(s.name)}-end.jpg, {_safe(s.name)}.webm",
            "",
            f"Photorealistic interior architecture film of a luxury {room} in Islamabad, {look.lower()}, {view}, "
            f"warm natural daylight mixed with soft interior lighting, real materials and textures, accurate proportions, "
            f"{MOTION.get(s.motion, MOTION['dolly'])}, keep the exact layout, furniture and camera path of the reference frames, "
            f"8k, cinematic, shallow depth of field.",
            "",
        ]
    (folder / "PROMPTS.md").write_text("\n".join(lines), encoding="utf-8")
    return {"folder": str(folder), "shots": len(body.shots)}


@router.post("/upload")
def upload(body: Upload, request: Request):
    _local(request)
    m = re.match(r"data:(image/png|image/jpeg|video/webm)[^,]*;base64,(.*)$", body.data, re.S)
    if not m:
        raise HTTPException(400, "Expected a PNG, JPEG or WebM data URL")
    ext = {"image/png": ".png", "image/jpeg": ".jpg", "video/webm": ".webm"}[m.group(1)]
    raw = base64.b64decode(m.group(2))
    if len(raw) > 60_000_000:
        raise HTTPException(413, "File too large")
    folder = ROOT / _safe(body.unit)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / (_safe(body.name) + ext)
    path.write_bytes(raw)
    return {"saved": str(path), "bytes": len(raw)}
