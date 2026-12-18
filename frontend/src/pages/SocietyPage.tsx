import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Check, Hand, Info, MapPin, MousePointerClick, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SampleBadge } from '../components/ui'
import { formatPKR } from '../lib/api'
import { SOCIETY_IMAGES, type Society } from '../lib/society'
import { AI_LABEL } from '../lib/visuals'
import SocietyExplorer, { enterBuilding } from '../society/SocietyExplorer'

const LIFE = [
  { src: SOCIETY_IMAGES.gate, caption: 'Gated main entrance' },
  { src: SOCIETY_IMAGES.boulevard, caption: 'Tree-lined boulevard' },
  { src: SOCIETY_IMAGES.roundabout, caption: 'Quiet residential lanes' },
  { src: SOCIETY_IMAGES.courtyard, caption: 'Courtyard gardens' },
  { src: SOCIETY_IMAGES.poolVilla, caption: 'Villas with private pools' },
  { src: SOCIETY_IMAGES.villaStreet, caption: 'Villa streets' },
  { src: SOCIETY_IMAGES.night, caption: 'The society at night' },
  { src: SOCIETY_IMAGES.masterplan, caption: 'Masterplan concept' },
]

export default function SocietyPage() {
  const [hovered, setHovered] = useState<string | null>(null)
  const [society, setSociety] = useState<Society | null>(null)

  return (
    <>
      <SocietyExplorer hovered={hovered} setHovered={setHovered} onData={setSociety} className="-mt-16 h-[100svh] min-h-[620px]">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80" />
        <div className="pointer-events-none absolute inset-x-0 top-20 px-5 sm:px-8">
          <div className="flex items-center gap-2">
            <SampleBadge />
            <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] text-zinc-300 backdrop-blur">Fictional society · {AI_LABEL}</span>
          </div>
          <h1 className="font-display mt-3 text-5xl text-white drop-shadow-lg sm:text-7xl">Noor Vista Enclave</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-200 drop-shadow"><MapPin size={14} className="text-gold" /> Near Faisal Mosque, Islamabad · fictional concept</p>
        </div>

        {/* building list (desktop) */}
        {society && (
          <div className="absolute top-24 right-5 z-10 hidden w-60 space-y-1 xl:block">
            {society.buildings.map((b) => (
              <button
                key={b.id}
                onMouseEnter={() => setHovered(b.id)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => enterBuilding(b.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-1.5 text-left backdrop-blur-md transition ${hovered === b.id ? 'border-gold bg-black/80' : 'border-white/10 bg-black/40 hover:border-gold/50'}`}
              >
                <span>
                  <span className="font-display block text-base leading-tight text-white">{b.name}</span>
                  <span className="text-[10px] text-zinc-400">{b.kind === 'villa' ? `${b.total_units} villa${b.total_units > 1 ? 's' : ''}` : `${b.floors} floors`} · <span className="text-emerald-300">{b.available_units} available</span></span>
                </span>
                <span className="shrink-0 text-right text-[10px] text-gold">{formatPKR(b.price_from).replace('PKR ', '')}</span>
              </button>
            ))}
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-5 text-xs text-zinc-300">
          <span className="flex items-center gap-1.5"><Hand size={14} className="text-gold" /> Drag to look around</span>
          <span>Scroll or pinch to zoom · right-drag to pan</span>
          <span className="flex items-center gap-1.5"><MousePointerClick size={14} className="text-gold" /> Click a building to step inside</span>
        </div>
      </SocietyExplorer>

      <div className="mx-auto max-w-7xl px-5 py-20">
        <div className="flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <Info size={18} className="mt-0.5 shrink-0" />
          FICTIONAL SAMPLE SOCIETY: Noor Vista Enclave, its buildings, units and prices are invented for this demo. Images are {AI_LABEL.toLowerCase()}s, not photos of a real project.
        </div>

        {society && (
          <>
            <section className="mt-16 grid gap-10 lg:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">The society</p>
                <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">{society.tagline}</h2>
                <p className="mt-4 text-zinc-400">{society.description}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {society.amenities.map((a) => (
                    <span key={a} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 py-1.5 text-sm text-zinc-300">
                      <Check size={14} className="text-gold" /> {a}
                    </span>
                  ))}
                </div>
              </div>
              <figure className="overflow-hidden rounded-2xl border border-line">
                <img src={SOCIETY_IMAGES.mosque} alt={`Faisal Mosque — ${AI_LABEL}`} loading="lazy" className="aspect-[16/10] w-full object-cover" />
                <figcaption className="bg-panel px-4 py-3 text-xs text-zinc-400">
                  <span className="text-zinc-200">Nearby: </span>{society.nearby.join(' · ')}
                  <span className="mt-1 block text-zinc-500">Faisal Mosque shown as an {AI_LABEL.toLowerCase()}; distances are illustrative.</span>
                </figcaption>
              </figure>
            </section>

            <section className="mt-20">
              <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">Buildings</p>
              <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Choose your building</h2>
              <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {society.buildings.map((b, i) => (
                  <motion.div key={b.id} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05, duration: 0.6 }}>
                    <Link to={`/society/${b.id}`} className="group relative block overflow-hidden rounded-2xl border border-white/5 hover:border-gold/40">
                      <img src={b.image} alt={`${b.name} — ${AI_LABEL}`} loading="lazy" className="aspect-[4/5] w-full object-cover transition duration-1000 group-hover:scale-105" />
                      <span className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                      <span className="absolute inset-x-0 bottom-0 p-5">
                        <span className="text-[10px] font-semibold tracking-[0.3em] text-gold uppercase">{b.kind === 'villa' ? 'Villas' : `${b.floors} floors`}</span>
                        <span className="font-display mt-1 block text-2xl leading-tight text-white">{b.name}</span>
                        <span className="mt-1 block text-xs text-zinc-300"><span className="text-emerald-300">{b.available_units} of {b.total_units} available</span> · from {formatPKR(b.price_from)}</span>
                        <span className="mt-3 inline-flex items-center gap-1 text-xs text-gold">Explore <ArrowRight size={13} /></span>
                      </span>
                    </Link>
                  </motion.div>
                ))}
              </div>
            </section>
          </>
        )}

        <section className="mt-20">
          <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">Life at Noor Vista</p>
          <h2 className="font-display mt-2 text-4xl text-white sm:text-5xl">Streets, gardens and evenings</h2>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            {LIFE.map((l, i) => (
              <figure key={l.src} className={`group relative overflow-hidden rounded-xl ${i === 0 || i === 6 ? 'md:col-span-2 md:row-span-2' : ''}`}>
                <img src={l.src} alt={`${l.caption} — ${AI_LABEL}`} loading="lazy" className="h-full min-h-40 w-full object-cover transition duration-1000 group-hover:scale-105" />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pt-8 pb-2 text-xs text-zinc-200">{l.caption}</figcaption>
              </figure>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-zinc-500"><Sparkles size={12} /> {AI_LABEL}s of a fictional society.</p>
        </section>
      </div>
    </>
  )
}
