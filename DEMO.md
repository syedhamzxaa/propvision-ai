# Demo video script (about 4 minutes)

Record with Loom or OBS at 1080p, then upload to YouTube (unlisted) or Google Drive (anyone with the link can view).

Before you start: both servers are running, the agent header says **"Online · Gemini with Groq backup"**,
and you've clicked **New chat**. Keep a second tab open on `/tools/design`.
Don't fire questions back-to-back with no pause: the free AI tiers limit requests per minute.

---

**0:00 – The problem (15 s).** Start on the home page.
"Buying a home in Pakistan means visiting sites, asking agents the same questions and doing loan maths by hand.
PropVision gives buyers an AI agent that does that work on real data and shows every step."

**0:15 – A goal, not a filter (40 s).** In `/agent`, type:
> I earn 12 lakh a month and have saved 3 crore. What 3 bed apartment can I afford with a lake view?

Point out:
- the live step line ("Working out your budget… Searching units…"). Click **"Thought for … · N tools"** to show
  that the AI chose and chained the tools itself;
- the affordability card, the home cards and the fair-price bar.

**0:55 – It remembers and follows up (35 s).** Click the suggested chip **"Monthly instalments on …"**, then type:
> Are these near Faisal Mosque? How far is the airport?

It answers from society facts with distances, refers back to the homes it already found, and doesn't search again.
Then type:
> Show me a different one

It gives a new home and never repeats a pick.

**1:30 – Action with a human in the loop (25 s).** Type:
> Book a viewing for it on Saturday and show it on the map

A **Site visit needs your approval** card appears: nothing is booked until you press **Confirm visit**. Press it,
then click **Open … on the 3D map**: the building opens with that unit highlighted.

**1:55 – Urdu (10 s).** Optional:
> Mujhe 4 crore tak 2 bedroom flat chahiye Margalla view ke sath

**2:05 – More AI on the platform (35 s).**
- `/tools/estimate`: press **Estimate price**. It's a model trained on all 152 units (≈0.7% error on homes it never
  saw), the factor bars show what moves the price, and the AI explains the estimate.
- `/tools/design`: pick a room and press **Design my room**. "What the AI sees in this photo" proves Gemini vision
  read the actual image.

**2:40 – See before you visit (60 s).**
- Home page: swipe two fingers on the aerial view to glide round the society, then click a building, pick a floor and a home.
- On the home page, scroll to **Floor plan**: every room measured to scale. Play the **video walk-through** for a few seconds.
- Press **Walk through in 3D**: walk into the living room (W / arrow keys), switch to **Dollhouse** to show the whole furnished
  floor, then **Floor plan** and tap a room to jump into it. "Each building has its own interior style, from its own photos."

**3:40 – Close (15 s).**
"An agent that plans, uses tools, remembers, asks before acting, and never leaves you stuck: Gemini with Groq
as backup and an offline planner as the last resort. All on sample data, so it's ready for any real society's inventory."

---

### If something goes wrong
- **"Live AI unavailable"** badge: both free tiers are momentarily used up. The answer still comes from real data;
  wait a minute and press **Regenerate**.
- **Agent server offline** in the header: start the backend (see README) and refresh.
