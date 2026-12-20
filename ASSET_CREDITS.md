# Asset credits

PropVision AI is a hackathon project set in **Noor Vista Enclave, a fictional sample society**. All homes, prices
and buildings are sample data, and no picture shows a real property.

## Images

- **Society, buildings and interiors** (`frontend/public/generated/`): AI-generated visualisations created by the
  team from prompts describing the fictional society. Every one is labelled "AI-generated visualisation" on the site.
  Some were upscaled with Real-ESRGAN (BSD-3-Clause) and are served as WebP.
- **Depth maps for the society views** (`generated/society/*-depth.png`): made by `frontend/scripts/society_depth.py`
  from hand-traced building outlines.
- **Depth maps for the room photos** (`generated/interiors/*/*-depth.png`): made offline by
  `frontend/scripts/interior_depth.py` with Depth Anything V2 Small (Apache-2.0). The model is not shipped.
- **Video walk-throughs** (`frontend/public/walkthroughs/`): filmed from the project's own 3D home models.
- **Faisal Mosque** appears only as a landmark in the fictional society's surroundings.

## Software

React, Vite, Tailwind CSS, framer-motion, lucide-react, three.js, React Three Fiber, drei (MIT/ISC);
FastAPI, Uvicorn, python-dotenv (MIT/BSD). AI services: Google Gemini (primary) and Groq (backup).
