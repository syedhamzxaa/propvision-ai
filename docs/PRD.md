# PropVision AI: Product Requirements Document (PRD)

## 1. Problem

Buying a home in Pakistan still means guesswork: buyers cannot see the real society, cannot trust the price, and must call agents for every answer. PropVision AI is a photorealistic property platform with an AI agent that does the searching, pricing and maths. The demo society, Noor Vista Enclave near Faisal Mosque, Islamabad, is fictional.

- **Hard to see before you visit.** Brochures and a few photos do not show a whole society, the buildings from every side, or what a home feels like inside.
- **Hard to judge a fair price.** Buyers rarely know whether an asking price is fair for the size, floor and view.
- **Hard to plan the money.** Instalments, affordability and rental yield are worked out by hand or by an agent who has something to sell.
- **Slow answers.** Every question about distances, availability or comparisons needs a phone call or a visit.

**Target users:** first-time home buyers, overseas Pakistanis buying from abroad, property investors, real-estate agents, and developers who want to present a project.

**Sustainable Development Goals:** SDG 11, Sustainable Cities and Communities (fair, transparent access to housing, fewer wasted site visits, remote buying for overseas Pakistanis), and SDG 9, Industry, Innovation and Infrastructure (AI and 3D for a traditional industry).

## 2. Solution

PropVision AI lets a buyer explore the whole society in 3D, step inside any of 152 homes, and ask an AI agent that plans its own steps and uses tools to answer with real numbers.

- **Society view and guided tour.** A 10-stop tour of nine buildings around a central park, with five camera angles and a smooth camera glide between them.
- **Building and home pages.** Each building can be turned to see all sides. Every home has a measured floor plan (15 layouts), a walkthrough video and a 3D walk-through in the building's own style.
- **AI agent.** A chat that plans, calls tools, reads the results and answers. It can search homes, compare them, check whether a price is fair, work out instalments, yield and affordability, answer society questions such as distances, and draft a viewing booking that a human must confirm.
- **AI tools.** A price estimator, an interior designer that works on the real room photo, a smart search in English and Roman Urdu, and an investment calculator.
- **Honest by design.** AI-generated images, the fictional society and the sample data are labelled. When the live AI is out of quota the agent says "Live AI unavailable" instead of pretending.

## 3. Requirements

**Functional**

1. Show the society, its nine buildings and 152 homes with photorealistic views and a guided tour.
2. Let users turn each building to see its sides and open any home.
3. Show each home's floor plan, walkthrough video and 3D walk-through.
4. Provide an AI agent that plans, calls 14 tools and explains its answer, including which tools it used.
5. Estimate a fair price, instalments, rental yield and affordability for a given home and budget.
6. Accept questions in English and Roman Urdu.
7. Draft a viewing booking and require a human to confirm it before anything is sent.
8. Work on phones and laptops, in dark and light mode.

**Non-functional**

- **Speed:** the first society view loads about 0.6 MB, with other views loaded on demand.
- **Reliability:** the agent falls back from Gemini to Groq to an offline planner, and shows a clear badge when live AI is unavailable.
- **Honesty and safety:** AI content and sample data are labelled; API keys stay on the server and are never committed to the repository.
- **Access:** a public web link needs no login and no install.
- **Cost:** the whole prototype runs on free tiers.

## 4. Tools and technologies

| Layer | What we used | Why |
| --- | --- | --- |
| Frontend | React 19, Vite, TypeScript, Tailwind CSS 4, React Router, Framer Motion | Fast, typed, responsive interface with smooth motion |
| 3D | three.js with React Three Fiber and drei | Building views, 3D walk-throughs and tours in the browser |
| Backend | FastAPI (Python) | Hosts the agent loop and the 14 tools |
| Agent AI | Google Gemini (planning and function calling), Groq (backup models), an offline rule-based planner as last fallback | The agent keeps answering when a model runs out of free quota |
| Vision AI | Gemini vision | Interior designer that works on the real room photo |
| Depth | Depth Anything V2 (open source, from Hugging Face), run once offline | Depth maps that give the room photos a 3D feel |
| Price model | A model trained on the 152 sample units; about 0.7% error on 31 unseen units | Fair-price estimate. The data is sample data, not market data |
| Images and video | AI-generated society and interior visuals; walkthrough videos filmed from the 3D model | Photorealistic look without a real site |
| Hosting | Vercel (frontend and Python function in one project) | Free, public link |
| Code | GitHub (public repository) | Open code, .env.example, no keys committed |

## 5. Financial details

The prototype costs nothing to run today. The numbers for a real launch below are planning assumptions to be validated, not measured results, and there is no revenue yet.

**Cost today (prototype)**

| Item | Cost | Note |
| --- | --- | --- |
| Hosting (Vercel Hobby) | Rs 0 | Free plan, public link |
| AI models (Gemini, Groq) | Rs 0 | Free tiers; Gemini allows about 20 requests per model per day, so heavy use falls back to other models |
| Code hosting (GitHub) | Rs 0 | Public repository |
| Images and 3D | Rs 0 | AI-generated visuals and open-source 3D tools |
| Team time | Volunteer | Six members, hackathon project |

**Costs to expect when moving to production**

- **AI usage:** a paid Gemini or Groq plan, billed by usage. The agent already limits itself to a few tool calls per question to keep this predictable.
- **Hosting:** a paid Vercel or similar plan for traffic and a larger backend.
- **Real content:** photography or 3D scans of real projects instead of AI-generated visuals.
- **Data:** real listing and price data, with the owners' permission.
- **People:** developer time for support, and sales time for onboarding developers.

**Revenue model (to be validated with pilot customers)**

1. **Developer subscription:** housing societies and builders pay monthly to publish their project with the 3D tour and the agent.
2. **Agent tools for real-estate agents:** a monthly plan for the pricing, comparison and booking tools.
3. **Lead fee:** a small fee per confirmed viewing booking passed to a developer.

Prices for these plans are not set yet. We would set them after interviews with developers and agents.

## 6. Scope

**In scope (built and live)**

- Society 3D view, guided tour, building views and 152 home pages for one fictional society.
- Floor plans, walkthrough videos and 3D walk-throughs.
- AI agent with 14 tools and a three-level model fallback.
- Price estimator, interior designer, smart search and investment calculator.
- Dark and light mode, phone support, public deployment and open repository.

**Out of scope for this submission**

- Real listings, real prices and real payments.
- Sending bookings to real agents (bookings are drafted and need a human to confirm).
- Accounts, saved profiles and a database of users.
- Native mobile apps.

**Roadmap**

1. **Next:** connect real developer data and photos for one pilot project.
2. **Then:** user accounts, saved shortlists, and booking sent to the developer's sales team.
3. **Later:** more cities, Urdu voice questions, and an agent tool for developers to update prices and availability.

**Risks and limits**

- Free AI quotas can run out; the agent then shows "Live AI unavailable" and uses its offline planner.
- The price model is trained on 152 sample units, so its accuracy on real markets is unproven.
- Visuals are AI-generated and may differ from a real building.

## 7. Team and links

| Name | Role | What they did |
| --- | --- | --- |
| Syed Hamza | Team lead | Led the project from idea to launch; designed the agentic AI system (planner, 14 tools, Gemini and Groq fallback); built and deployed the website and 3D tours; ran the GitHub repository; coordinated the final submission |
| Zahish Raza | Research and requirements | Researched the Islamabad property market and buyer needs; helped write the problem statement and user personas; checked that prices and society details are realistic |
| Dr. Zeelaf Shahid | Advisor and reviewer | Guided the AI approach and responsible use; reviewed the project before submission |
| Bibi Amna | Testing and quality | Tested the AI agent, price estimator, interior designer and search; checked phone view and 3D walks; reported bugs and re-checked fixes |
| Sohaib Ismail | Demo and pitch | Planned the demo flow and the best agent questions; helped shape the pitch story; prepared answers for judge questions |
| Shiza Naveed | 3D, floor plans and docs | Helped with the 3D modelling and home floor plans; reviewed the look of the site and slides; prepared and proofread the documentation |

**Links**

- Live app: https://propvision-ai-rho.vercel.app
- Code: https://github.com/syedhamzxaa/propvision-ai
- Demo video: https://drive.google.com/file/d/12QdxRfHis191cG05Skn3NNzY_GhvESb0/view?usp=sharing
- Presentation video: https://drive.google.com/file/d/1vHLzcTIm5u6Vd5PvTge0K2-jyPDjcici/view?usp=sharing
- Slides: https://propvision-ai-rho.vercel.app/pitch.pdf
