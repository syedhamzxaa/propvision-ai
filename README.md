# PropVision AI · Noor Vista Enclave

**An agentic AI property advisor for a (fictional) gated society near Faisal Mosque, Islamabad.**
Buyers explore every building and home in 3D, walk inside, and talk to an AI agent that plans its own
steps, calls real tools on the society's data, does the maths, and books viewings, showing every step it took.

**Live demo:** _coming soon_ · **Demo video:** _coming soon_ · **Slides:** [docs/PropVision-AI-pitch.pdf](docs/PropVision-AI-pitch.pdf)

> All 152 homes, prices and the society itself are **fictional sample data** for a hackathon demo.
> Money figures are illustrations, not financial advice. Asset sources: [ASSET_CREDITS.md](ASSET_CREDITS.md).

---

## What to look at (judges' guide)

| # | Feature | Where | What makes it AI / agentic |
|---|---|---|---|
| 1 | **Noor Vista AI Agent** | `/agent` | One chat that plans and chains real tools with function calling (Gemini, Groq backup). Shows "Thought for 6s · 3 tools" with the full step trace, returns clickable home cards, comparison tables, price and mortgage cards, and an "Open on 3D map" button. Remembers earlier results, answers follow-ups, books viewings only after you press Confirm. |
| 2 | **Price estimator** | `/tools/estimate` | A regression model trained on the 152 units (held-out error ≈ 0.7%). Shows how size, building, floor and view move the price; the AI explains the estimate in plain words. |
| 3 | **AI interior designer** | `/tools/design` | Gemini vision looks at the actual room photo, says what it sees and what to keep, and plans changes to those items, with a palette and a PKR budget. |
| 4 | **Smart search** | `/tools/recommend` | Describe what you want in English, Urdu or Roman Urdu; the AI turns it into filters and ranks homes with reasons and trade-offs. |
| 5 | **Listing Q&A** | any home page | Ask questions about one home; answers come only from that listing's data. |
| 6 | **3D society and interiors** | home page, `/society`, any building | AI-generated aerial views turned into depth-mapped 3D scenes you can swipe round (real camera moves with parallax), clickable buildings and units, and a photo walk-through of each home's rooms. |
| 7 | **Floor plans → 3D walk-through** | any home page, `/home3d/<unit>` | Every one of the 15 home types gets a measured floor plan (rooms, doors, windows to scale), built into a furnished, lit 3D home you can walk through, in that building's own interior style. |
| 8 | **Video walk-throughs** | any home page | A room-by-room film of each home type, recorded from its 3D model along a planned camera path. |

### The agent's 14 tools
Search units · Unit details · Compare units · Fair-price check · Price estimate (trained model) ·
Monthly instalments · ROI and rental yield · Affordability from income · Availability ·
Society facts and distances · Design ideas · Save to shortlist · Book a viewing (draft + Confirm) · Open on 3D map.

### Reliability
`Gemini → Groq → offline planner`. If one AI provider hits its free-tier limit, the next takes over, even
mid-task (it writes the answer from the tool results already gathered). The offline planner is the last
resort and is always labelled **"Live AI unavailable"**. With no keys at all, everything runs in labelled demo mode.

---

## Run it locally (Windows)

**Backend** (Python 3.11+):
```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env    # then put your GEMINI_API_KEY and GROQ_API_KEY in .env
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```
(Run without `--reload`: on Windows the reloader can keep serving old code.)

**Frontend** (Node 20+):
```powershell
cd frontend
npm install
npm run dev -- --port 5173
```
Open http://localhost:5173 and go to **AI Agent**.

## Deploy (free tiers)

The site is static (Vercel); the AI backend is FastAPI (Render).
1. **Backend on Hugging Face Spaces (free, no card):** New Space → SDK **Docker** → Blank, then add the two files from
   [`deploy/huggingface/`](deploy/huggingface/) (`README.md` and `Dockerfile`). In Settings → Variables and secrets add
   `GEMINI_API_KEY`, `GROQ_API_KEY` and `FRONTEND_ORIGINS`. The API is then at `https://<user>-<space>.hf.space`.
   *Or* **Render:** New → Blueprint → this repo (uses [`render.yaml`](render.yaml)). Paste `GEMINI_API_KEY`,
   `GROQ_API_KEY`, and set `FRONTEND_ORIGINS` to the Vercel address. Note the backend URL, e.g. `https://propvision-api.onrender.com`.
2. **Site on Vercel:** Add New → Project → this repo, **Root Directory `frontend`** (uses [`frontend/vercel.json`](frontend/vercel.json)).
   Add the environment variable `VITE_API_URL` = the Render URL, then Deploy.
3. Every `git push` redeploys both. The free Render instance sleeps when idle: the first request after a quiet spell
   takes ~30–60 s.

Keys live only in the hosts' settings and in your local `backend/.env`; `.env.example` lists the names.

## How it is built
- **Frontend:** React + TypeScript + Vite, Tailwind, framer-motion, three.js (react-three-fiber) for the society
  scenes and the 3D homes. The agent page streams NDJSON events
  (`start`, `thought`, `tool_call`, `tool_result`, `answer`, `done`) and renders each step live.
- **Backend:** FastAPI. `app/agent.py` (tools, schemas, agent loops for Gemini / Groq / Claude, offline planner),
  `app/llm.py` (provider chain and model fallbacks), `app/valuation.py` (society price model),
  `app/tools.py` (estimator, investment maths, search, designer), `app/society.py` (the 152 units),
  `app/plans.py` (floor-plan generator: rooms, walls, doors, windows, styled furniture per building).
- **Main endpoints:** `POST /api/agent` (streaming agent), `GET /api/agent/tools`, `POST /api/agent/visits/{id}/confirm`,
  `POST /api/tools/estimate/society`, `POST /api/tools/design`, `POST /api/tools/recommend`, `POST /api/properties/{id}/ask`.

A 2–3 minute demo script is in [DEMO.md](DEMO.md).
