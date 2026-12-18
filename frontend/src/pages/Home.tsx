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
import { useAsync } from '../lib/useAsync'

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
  const { data, error, loading } = useAsync(() => fetchProperties(), [])
  const featured = (data ?? []).slice().sort((a, b) => Number(b.has_3d_tour) - Number(a.has_3d_tour)).slice(0, 6)
  const tourId = data?.find((p) => p.has_3d_tour)?.id

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(217,178,111,0.18),transparent_60%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center px-5 pt-24 pb-28 text-center">
          <motion.span
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-white/5 px-4 py-1.5 text-xs text-zinc-300"
          >
            <Sparkles size={14} className="text-gold" /> 3D tours + AI assistant for Pakistani real estate
          </motion.span>
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.6 }}
            className="mt-6 max-w-4xl text-4xl font-semibold tracking-tight text-white sm:text-6xl"
          >
            See every home in <span className="bg-gradient-to-r from-gold to-amber-200 bg-clip-text text-transparent">3D</span>.
            <br className="hidden sm:block" /> Ask AI before you visit.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.25 }}
            className="mt-6 max-w-2xl text-lg text-zinc-400"
          >
            PropVision AI lets buyers and renters explore properties virtually and get instant, honest answers —
            saving wasted trips across the city.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="mt-10 flex w-full justify-center"
          >
            <SearchBar />
          </motion.div>
          <div className="mt-8 flex flex-wrap justify-center gap-3 text-sm">
            {['Islamabad', 'Lahore', 'Peshawar'].map((c) => (
              <Link key={c} to={`/listings?city=${c}`} className="rounded-full border border-line px-4 py-1.5 text-zinc-400 transition hover:border-gold/60 hover:text-white">
                {c}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURED */}
      <section className="mx-auto max-w-7xl px-5 py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-gold uppercase">Featured</p>
            <h2 className="mt-2 text-3xl font-semibold text-white">Featured properties</h2>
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

      {/* 3D TOUR INTRO */}
      <section id="tours" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16">
        <motion.div {...fade} className="grid items-center gap-10 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-panel to-ink p-8 md:grid-cols-2 md:p-14">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-gold uppercase">Virtual tours</p>
            <h2 className="mt-3 text-3xl font-semibold text-white sm:text-4xl">Walk through a home from your phone</h2>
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
          <div className="relative grid aspect-square place-items-center" style={{ perspective: 900 }}>
            <div className="absolute inset-8 rounded-full bg-gold/10 blur-3xl" />
            <motion.div
              animate={{ rotateY: 360 }}
              transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
              style={{ transformStyle: 'preserve-3d' }}
              className="relative h-48 w-48"
            >
              {[0, 90, 180, 270].map((deg) => (
                <div
                  key={deg}
                  className="absolute inset-0 rounded-xl border border-gold/40 bg-gold/5"
                  style={{ transform: `rotateY(${deg}deg) translateZ(96px)` }}
                >
                  <div className="grid h-full grid-cols-3 gap-3 p-5">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <span key={i} className={`rounded ${i % 3 === 1 ? 'bg-gold/50' : 'bg-white/10'}`} />
                    ))}
                  </div>
                </div>
              ))}
            </motion.div>
          </div>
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
