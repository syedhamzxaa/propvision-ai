import { motion } from 'framer-motion'
import {
  ArrowRight, Box, Building2, Calculator, Compass, MessageSquareText, MousePointerClick,
  ScanSearch, ShieldCheck, Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import SearchBar from '../components/SearchBar'
import { ButtonLink, CardSkeletons, ErrorBox, SectionHeading } from '../components/ui'
import { formatPKR } from '../lib/api'
import { fetchSociety } from '../lib/society'
import { useEffect, useState } from 'react'
import { useAsync } from '../lib/useAsync'
import SocietyExplorer from '../society/SocietyExplorer'
import { AI_LABEL, interiorSet } from '../lib/visuals'
import { imgSet } from '../lib/img'
import { agentTools } from '../lib/agent'

const STRIP = interiorSet('crest')

const fade = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.5 },
}

const AI_FEATURES = [
  { icon: MessageSquareText, title: 'Plans and acts', text: 'Give it a goal. The agent plans its own steps and calls 14 real tools on the society\'s data: search, compare, availability, the 3D map.' },
  { icon: Calculator, title: 'Does the maths', text: 'Affordability from your income, monthly instalments, rental yield and ROI, and a price model trained on all 152 homes.' },
  { icon: ScanSearch, title: 'Remembers the conversation', text: 'Follow up with “are these near Faisal Mosque?” or “show me a different one”. English, Urdu or Roman Urdu.' },
  { icon: ShieldCheck, title: 'Asks before acting', text: 'Viewings are drafted for you to confirm, every step is shown, and it never invents a price or a home.' },
]

const STEPS = [
  { icon: Compass, title: 'Explore the society', text: 'Walk round Noor Vista from five angles, or take the guided tour.', to: '/society' },
  { icon: Building2, title: 'Choose a building', text: 'Towers, courtyard blocks and villas, each with prices and availability.', to: '/listings' },
  { icon: MousePointerClick, title: 'Pick a home', text: 'Tap a window or floor to open that residence, its size, view and price.', to: '/society/crest' },
  { icon: Box, title: 'Explore inside', text: 'Walk room to room through doorways, with a floor plan to guide you.', to: '/walk/crest' },
  { icon: Sparkles, title: 'Ask the AI agent', text: 'It finds homes for your budget, does the maths and books the visit.', to: '/agent' },
]

const PROBLEMS = [
  { title: 'Endless site visits', text: 'Families drive across the city to see homes that were never right for them.' },
  { title: 'Flat brochures', text: 'Floor plans and a few photos say little about light, views or how rooms connect.' },
  { title: 'Questions nobody answers', text: 'Price per sqft, facilities, what is nearby: buyers wait days for simple answers.' },
]

function HeroText() {
  return (
    <>
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="text-[11px] font-semibold tracking-[0.4em] text-gold uppercase"
      >
        Noor Vista Enclave · near Faisal Mosque, Islamabad
      </motion.p>
      <motion.h1
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 1, ease: [0.22, 1, 0.36, 1] }}
        className="font-display mt-4 max-w-3xl text-5xl leading-[0.95] text-white drop-shadow-lg sm:text-7xl"
      >
        Step inside <span className="italic text-gold">before</span> you visit.
      </motion.h1>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5, duration: 0.8 }}
        className="mt-5 max-w-xl text-base text-zinc-200 drop-shadow sm:text-lg"
      >
        Pick a building in the society, choose a floor and walk into the home.
      </motion.p>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7, duration: 0.8 }}
        className="pointer-events-auto mt-8 flex flex-wrap items-center gap-3"
      >
        <Link to="/society" className="inline-flex items-center gap-2 rounded-full bg-gold px-6 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6c487]">
          Explore the society <ArrowRight size={16} />
        </Link>
        <Link to="/listings" className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-ink/40 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:border-gold">
          Browse homes
        </Link>
      </motion.div>
      <p className="mt-6 text-[11px] text-zinc-400">Fictional sample society · {AI_LABEL}</p>
    </>
  )
}

export default function Home() {
  useEffect(() => { document.title = 'PropVision AI — Step inside before you visit' }, [])
  const [hovered, setHovered] = useState<string | null>(null)
  const { data: society, error, loading } = useAsync(() => fetchSociety(), [])
  const featured = society?.buildings ?? []
  
  return (
    <>
      {/* HERO: the interactive society */}
      <SocietyExplorer hovered={hovered} setHovered={setHovered} allowWheel={false} idleSway autoCycle orbit showViews={false} className="aspect-[16/10] w-full sm:-mt-16 sm:aspect-auto sm:h-[100svh] sm:min-h-[640px]">
        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-t from-ink via-transparent to-black/50 sm:block" />
        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-black/70 via-black/10 to-transparent sm:block" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-ink to-transparent sm:hidden" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto hidden w-full max-w-7xl px-5 pb-36 sm:block">
          <HeroText />
        </div>
        {/* search, kept inside the first screen on tablets and desktops */}
        <div className="pointer-events-auto absolute inset-x-0 bottom-5 z-20 mx-auto hidden max-w-7xl px-5 sm:block">
          <SearchBar />
        </div>
      </SocietyExplorer>

      {/* On phones the whole aerial view fits the screen width; the headline sits below it. */}
      <section className="mx-auto max-w-7xl px-5 pt-5 sm:hidden">
        <HeroText />
      </section>

      {/* SEARCH */}
      <section className="relative z-10 mx-auto mt-6 max-w-7xl px-5 sm:hidden">
        <SearchBar />
      </section>

      {/* STATS (sample data) */}
      {society && (
        <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-5">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-4">
            {[
              [String(society.buildings.length), 'buildings'],
              [String(society.buildings.reduce((a, b) => a + b.total_units, 0)), 'homes to explore'],
              [String(society.buildings.reduce((a, b) => a + b.available_units, 0)), 'available now'],
              [formatPKR(Math.min(...society.buildings.map((b) => b.price_from))), 'starting price'],
            ].map(([n, l]) => (
              <div key={l} className="bg-panel px-5 py-6 text-center">
                <p className="font-display text-3xl text-gold sm:text-4xl">{n}</p>
                <p className="mt-1 text-xs tracking-wide text-zinc-400 uppercase">{l}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-[11px] text-zinc-600">Fictional sample data for demonstration</p>
        </section>
      )}

      {/* THE PROBLEM */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-5 sm:pt-20">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-end">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">Why PropVision</p>
            <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Buying a home shouldn’t be a leap of faith</h2>
            <p className="mt-4 text-zinc-400">PropVision lets you see the society, the building and every room, and ask questions, from your phone, before a single visit.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {PROBLEMS.map((p, i) => (
              <motion.div key={p.title} {...fade} transition={{ duration: 0.5, delay: i * 0.08 }} className="rounded-2xl border border-line bg-panel p-5">
                <p className="font-display text-4xl text-gold/40">0{i + 1}</p>
                <h3 className="mt-2 font-semibold text-white">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{p.text}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* BUILDINGS */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-5 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">The buildings</p>
            <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Nine addresses, one society</h2>
            <p className="mt-2 text-sm text-zinc-500">Towers, courtyard blocks and garden villas. Fictional sample data.</p>
          </div>
          <ButtonLink to="/listings" variant="ghost">Browse every home <ArrowRight size={16} /></ButtonLink>
        </div>
        <div className="mt-10">
          {loading && <CardSkeletons n={3} ratio="aspect-[4/5]" />}
          {error && <ErrorBox message={error} />}
          {!loading && !error && (
            <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
              {featured.map((b, i) => (
                <motion.div key={b.id} {...fade} transition={{ duration: 0.6, delay: (i % 3) * 0.08 }} className="w-[80vw] max-w-sm shrink-0 snap-start sm:w-auto sm:max-w-none">
                  <Link to={`/society/${b.id}`} className="dark-scope group relative block overflow-hidden rounded-2xl border border-white/5 transition duration-500 hover:border-gold/40 hover:shadow-[0_30px_80px_-30px_rgba(217,178,111,0.35)]">
                    <img {...imgSet(b.image)} alt={`${b.name} — ${AI_LABEL}`} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover transition duration-[1.6s] ease-out group-hover:scale-[1.06]" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                    <span className="absolute inset-x-0 bottom-0 p-6">
                      <span className="text-[10px] font-semibold tracking-[0.3em] text-gold uppercase">{b.kind === 'villa' ? `${b.total_units} villa${b.total_units === 1 ? '' : 's'}` : `${b.floors} floors · ${b.total_units} homes`}</span>
                      <span className="font-display mt-1.5 block text-2xl leading-tight text-white sm:text-3xl">{b.name}</span>
                      <span className="mt-3 flex items-end justify-between gap-3 border-t border-white/10 pt-3 text-xs">
                        <span className="text-emerald-300">{b.available_units} available</span>
                        <span className="font-semibold text-gold">from {formatPKR(b.price_from)}</span>
                      </span>
                    </span>
                  </Link>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* INTERIORS FILM STRIP */}
      <section className="overflow-hidden border-y border-white/5 bg-panel py-14">
        <div className="mx-auto mb-8 flex max-w-7xl flex-wrap items-end justify-between gap-4 px-5">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">Inside Margalla Crest</p>
            <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Pick a window. Walk in.</h2>
          </div>
          <ButtonLink to="/society/crest" variant="ghost">Open the building <ArrowRight size={16} /></ButtonLink>
        </div>
        <div className="animate-marquee flex w-max gap-4 hover:[animation-play-state:paused]">
          {[...STRIP, ...STRIP].map((r, i) => (
            <Link key={i} to="/society/crest" className="dark-scope group relative h-48 w-[20rem] shrink-0 overflow-hidden rounded-xl sm:h-72 sm:w-[34rem]">
              <img {...imgSet(r.src, '(min-width: 640px) 34rem, 20rem')} alt={`${r.name} — ${AI_LABEL}`} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-1000 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              <span className="font-display absolute bottom-3 left-4 text-xl text-white">{r.name}</span>
            </Link>
          ))}
        </div>
        <p className="mx-auto mt-4 max-w-7xl px-5 text-[11px] text-zinc-500">{AI_LABEL}s of a fictional sample building.</p>
      </section>

      {/* 3D TOUR INTRO */}
      <section id="tours" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-5 sm:py-16">
        <motion.div {...fade} className="grid items-center gap-10 overflow-hidden rounded-3xl border border-white/5 bg-gradient-to-br from-panel to-ink p-8 md:grid-cols-2 md:p-14">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-gold uppercase">Virtual tours</p>
            <h2 className="font-display mt-3 text-4xl text-white sm:text-5xl">Walk through a home from your phone</h2>
            <p className="mt-4 text-zinc-400">
              Look around every room of a home, move room by room with the keys or a swipe. It runs in the
              browser, with no app or headset needed.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-zinc-300">
              <li className="flex gap-3"><MousePointerClick size={18} className="text-gold" /> Drag or swipe to look around, pinch to zoom</li>
              <li className="flex gap-3"><Box size={18} className="text-gold" /> Room-by-room navigation with labels</li>
              <li className="flex gap-3"><Sparkles size={18} className="text-gold" /> The same interior pictures as each home's gallery</li>
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to={'/walk/crest'}>Explore a home inside <ArrowRight size={16} /></ButtonLink>
              <ButtonLink to="/listings" variant="ghost">Browse homes</ButtonLink>
            </div>
          </div>
          <Link to={'/walk/crest'} className="group relative block aspect-[4/3] overflow-hidden rounded-2xl">
            <img {...imgSet('/generated/interiors/crest/living.jpg', '(min-width: 768px) 45vw, 90vw')} alt={`Living room — ${AI_LABEL}`} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-1000 group-hover:scale-105" />
            <span className="absolute inset-0 bg-black/30 transition group-hover:bg-black/10" />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid h-20 w-20 place-items-center rounded-full border border-gold/70 bg-black/40 text-sm font-semibold text-gold backdrop-blur transition group-hover:scale-110">Enter</span>
            </span>
            <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] text-zinc-300">{AI_LABEL}</span>
          </Link>
        </motion.div>
      </section>

      {/* AI FEATURES */}
      <section id="ai" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-5 sm:py-16">
        <SectionHeading eyebrow="AI agent" title="An agent that does the legwork, not just answers" sub="Built for first-time buyers, families and overseas Pakistanis. Tell it what you need; it searches, checks prices, runs the numbers and books the viewing, showing every step." />
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {AI_FEATURES.map(({ icon: Icon, title, text }, i) => (
            <motion.div key={title} {...fade} transition={{ duration: 0.5, delay: i * 0.08 }} className="rounded-2xl border border-line bg-panel p-6">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-gold/10 text-gold"><Icon size={20} /></span>
              <h3 className="mt-5 font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{text}</p>
            </motion.div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <ButtonLink to="/agent">Ask the AI agent <ArrowRight size={16} /></ButtonLink>
          <ButtonLink to="/tools" variant="ghost">Try the AI tools</ButtonLink>
        </div>
        <AiStatus />
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-5 sm:py-16">
        <SectionHeading eyebrow="How it works" title="From the gate to the bedroom in five steps" />
        <div className="relative mt-14 grid gap-8 sm:grid-cols-2 md:grid-cols-5">
          <div className="absolute top-6 right-[12%] left-[12%] hidden h-px bg-gradient-to-r from-transparent via-line to-transparent md:block" />
          {STEPS.map(({ icon: Icon, title, text, to }, i) => (
            <motion.div key={title} {...fade} transition={{ duration: 0.5, delay: i * 0.1 }} className="relative text-center">
              <Link to={to} className="group block rounded-2xl p-2 transition hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-gold">
                <span className="relative mx-auto grid h-12 w-12 place-items-center rounded-full border border-gold/40 bg-ink text-gold transition group-hover:bg-gold group-hover:text-ink"><Icon size={20} /></span>
                <p className="mt-4 text-xs text-zinc-500">Step {i + 1}</p>
                <h3 className="mt-1 font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm text-zinc-400">{text}</p>
              </Link>
            </motion.div>
          ))}
        </div>
        <div className="mt-14 text-center">
          <ButtonLink to="/society">Start exploring <ArrowRight size={16} /></ButtonLink>
        </div>
      </section>
    </>
  )
}

/** Says honestly whether the AI is live (and on which provider) or in demo mode. */
function AiStatus() {
  const [m, setM] = useState<{ mode: string; chain?: string[] } | null>(null)
  useEffect(() => { agentTools().then(setM).catch(() => setM(null)) }, [])
  if (!m) return null
  const name = (x: string) => ({ gemini: 'Gemini', groq: 'Groq', claude: 'Claude' } as Record<string, string>)[x] ?? x
  return m.mode === 'offline'
    ? <p className="mt-4 text-[11px] text-zinc-500">Demo mode: no AI key is connected, so the agent uses a rule-based planner on the same real data.</p>
    : <p className="mt-4 flex items-center gap-2 text-[11px] text-zinc-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live AI: {name(m.mode)}{m.chain && m.chain.length > 1 ? ` with ${m.chain.slice(1).map(name).join(', ')} backup` : ''}, using real function calling.</p>
}
