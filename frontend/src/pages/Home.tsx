import { motion } from 'framer-motion'
import {
  ArrowRight, Box, Building2, Calculator, Compass, MessageSquareText, MousePointerClick,
  ScanSearch, ShieldCheck, Sparkles,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import PropertyCard from '../components/PropertyCard'
import SearchBar from '../components/SearchBar'
import { ButtonLink, ErrorBox, SectionHeading, Spinner } from '../components/ui'
import { fetchProperties } from '../lib/api'
import { useState } from 'react'
import { useAsync } from '../lib/useAsync'
import SocietyExplorer from '../society/SocietyExplorer'
import { AI_LABEL } from '../lib/visuals'

const STRIP = ['p1-living', 'p1-kitchen', 'p1-suite', 'p1-bath', 'p1-living-hills', 'p1-spa'].map((f) => `/generated/${f}.jpg`)

const fade = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.5 },
}

const AI_FEATURES = [
  { icon: MessageSquareText, title: 'Ask anything about a home', text: 'Chat with an AI assistant about facilities, area, nearby amenities and suitability for your family.' },
  { icon: Calculator, title: 'Budget & affordability help', text: 'Get plain-language explanations of price per sqft and how a listing fits your budget in PKR.' },
  { icon: ScanSearch, title: 'Smart matching', text: 'Describe what you need in English or Urdu and get the closest matching listings.' },
  { icon: ShieldCheck, title: 'Honest by design', text: 'The assistant answers only from listing data and clearly says when it does not know.' },
]

const STEPS = [
  { icon: Compass, title: 'Search', text: 'Filter by city, budget, bedrooms, type and size.' },
  { icon: Building2, title: 'Shortlist', text: 'Open a listing to see specs, facilities and price.' },
  { icon: Box, title: 'Tour in 3D', text: 'Walk through the home virtually from your browser.' },
  { icon: Sparkles, title: 'Ask AI', text: 'Get instant answers before you ever book a visit.' },
]

export default function Home() {
  const [hovered, setHovered] = useState<string | null>(null)
  const { data, error, loading } = useAsync(() => fetchProperties(), [])
  const featured = (data ?? []).slice().sort((a, b) => Number(b.has_3d_tour) - Number(a.has_3d_tour)).slice(0, 6)
  const tourId = data?.find((p) => p.has_3d_tour)?.id

  return (
    <>
      {/* HERO: the interactive society */}
      <SocietyExplorer hovered={hovered} setHovered={setHovered} allowWheel={false} idleSway autoCycle showViews={false} className="-mt-16 h-[100svh] min-h-[640px]">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink via-transparent to-black/50" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/70 via-black/10 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto w-full max-w-7xl px-5 pb-16 sm:pb-20">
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
            Hover a building in the society, click to fly in, pick a floor and walk into the home.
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
            <Link to="/listings" className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/30 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:border-gold">
              All listings
            </Link>
          </motion.div>
          <p className="mt-6 text-[11px] text-zinc-400">Fictional sample society · {AI_LABEL} · drag to look around</p>
        </div>
      </SocietyExplorer>

      {/* SEARCH */}
      <section className="relative z-10 mx-auto -mt-8 max-w-7xl px-5">
        <SearchBar />
      </section>

      {/* FEATURED */}
      <section className="mx-auto max-w-7xl px-5 py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">The collection</p>
            <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Featured residences</h2>
            <p className="mt-2 text-sm text-zinc-500">All listings are SAMPLE data for demonstration.</p>
          </div>
          <ButtonLink to="/listings" variant="ghost">View all listings <ArrowRight size={16} /></ButtonLink>
        </div>
        <div className="mt-10">
          {loading && <Spinner label="Loading featured homes…" />}
          {error && <ErrorBox message={error} />}
          {!loading && !error && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((p, i) => <PropertyCard key={p.id} property={p} index={i} />)}
            </div>
          )}
        </div>
      </section>

      {/* INTERIORS FILM STRIP */}
      <section className="overflow-hidden border-y border-white/5 bg-black py-14">
        <div className="mx-auto mb-8 flex max-w-7xl flex-wrap items-end justify-between gap-4 px-5">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">Inside Margalla Crest</p>
            <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Click a window. Walk in.</h2>
          </div>
          <ButtonLink to="/property/p1" variant="ghost">Open the building <ArrowRight size={16} /></ButtonLink>
        </div>
        <div className="animate-marquee flex w-max gap-4 hover:[animation-play-state:paused]">
          {[...STRIP, ...STRIP].map((src, i) => (
            <Link key={i} to="/property/p1" className="group relative h-56 w-[26rem] shrink-0 overflow-hidden rounded-xl sm:h-72 sm:w-[34rem]">
              <img src={src} alt={`Interior — ${AI_LABEL}`} loading="lazy" className="h-full w-full object-cover transition duration-1000 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            </Link>
          ))}
        </div>
        <p className="mx-auto mt-4 max-w-7xl px-5 text-[11px] text-zinc-500">{AI_LABEL}s of a fictional sample listing.</p>
      </section>

      {/* 3D TOUR INTRO */}
      <section id="tours" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16">
        <motion.div {...fade} className="grid items-center gap-10 overflow-hidden rounded-3xl border border-white/5 bg-gradient-to-br from-panel to-black p-8 md:grid-cols-2 md:p-14">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-gold uppercase">Virtual tours</p>
            <h2 className="font-display mt-3 text-4xl text-white sm:text-5xl">Walk through a home from your phone</h2>
            <p className="mt-4 text-zinc-400">
              Rotate, zoom and move room by room in an interactive 3D model rendered right in the browser —
              no app install, no headset needed.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-zinc-300">
              <li className="flex gap-3"><MousePointerClick size={18} className="text-gold" /> Drag to look around, scroll to zoom</li>
              <li className="flex gap-3"><Box size={18} className="text-gold" /> Room-by-room navigation with labels</li>
              <li className="flex gap-3"><Sparkles size={18} className="text-gold" /> Ask AI about any room while touring</li>
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to={tourId ? `/tour/${tourId}` : '/listings'}>Try a sample 3D tour <ArrowRight size={16} /></ButtonLink>
              <ButtonLink to="/listings" variant="ghost">Browse listings</ButtonLink>
            </div>
          </div>
          <Link to={tourId ? `/tour/${tourId}` : '/listings'} className="group relative block aspect-[4/3] overflow-hidden rounded-2xl">
            <img src="/generated/p1-living-hills.jpg" alt={`Living room — ${AI_LABEL}`} loading="lazy" className="h-full w-full object-cover transition duration-1000 group-hover:scale-105" />
            <span className="absolute inset-0 bg-black/30 transition group-hover:bg-black/10" />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid h-20 w-20 place-items-center rounded-full border border-gold/70 bg-black/40 text-sm font-semibold text-gold backdrop-blur transition group-hover:scale-110">360°</span>
            </span>
            <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] text-zinc-300">{AI_LABEL}</span>
          </Link>
        </motion.div>
      </section>

      {/* AI FEATURES */}
      <section id="ai" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16">
        <SectionHeading eyebrow="AI assistant" title="Answers in seconds, not site visits" sub="Built to help first-time buyers, families and overseas Pakistanis make confident decisions." />
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {AI_FEATURES.map(({ icon: Icon, title, text }, i) => (
            <motion.div key={title} {...fade} transition={{ duration: 0.5, delay: i * 0.08 }} className="rounded-2xl border border-line bg-panel p-6">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-gold/10 text-gold"><Icon size={20} /></span>
              <h3 className="mt-5 font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16">
        <SectionHeading eyebrow="How it works" title="From search to shortlist in four steps" />
        <div className="relative mt-14 grid gap-8 md:grid-cols-4">
          <div className="absolute top-6 right-[12%] left-[12%] hidden h-px bg-gradient-to-r from-transparent via-line to-transparent md:block" />
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <motion.div key={title} {...fade} transition={{ duration: 0.5, delay: i * 0.1 }} className="relative text-center">
              <span className="relative mx-auto grid h-12 w-12 place-items-center rounded-full border border-gold/40 bg-ink text-gold"><Icon size={20} /></span>
              <p className="mt-4 text-xs text-zinc-500">Step {i + 1}</p>
              <h3 className="mt-1 font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm text-zinc-400">{text}</p>
            </motion.div>
          ))}
        </div>
        <div className="mt-14 text-center">
          <ButtonLink to="/listings">Start exploring <ArrowRight size={16} /></ButtonLink>
        </div>
      </section>
    </>
  )
}
