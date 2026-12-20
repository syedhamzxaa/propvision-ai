import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Bath, BedDouble, Building2, CalendarCheck, Check, Compass, Footprints, Gauge, Images, Info, Landmark, Layers, Map as MapIcon, Maximize, Sparkles, Tag } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import AskAI from '../components/AskAI'
import FloorPlan from '../components/FloorPlan'
import { fetchPlan } from '../lib/plans'
import InteriorGallery from '../components/InteriorGallery'
import { ErrorBox, SampleBadge, Spinner } from '../components/ui'
import { formatPKR } from '../lib/api'
import { bedsLabel, fetchUnit, interiorRooms } from '../lib/society'
import { useAsync } from '../lib/useAsync'
import { AI_LABEL, WALK_SETS } from '../lib/visuals'
import { fetchSceneViews } from '../society/SocietyExplorer'
import { useTitle } from '../lib/useTitle'
import { galleryTile, imgSet } from '../lib/img'

const STATUS_BADGE = {
  available: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/40',
  reserved: 'bg-amber-400/15 text-amber-200 border-amber-400/40',
  sold: 'bg-zinc-700/50 text-zinc-400 border-zinc-600',
}

/** Where the building sits in the society: the aerial with its outline. */
function SocietyLocator({ buildingId, unitId }: { buildingId: string; unitId: string }) {
  const { data: views } = useAsync(() => fetchSceneViews(), [])
  const meta = views?.[0]
  const b = meta?.buildings.find((x) => x.id === buildingId)
  return (
    <Link to={`/society/${buildingId}?unit=${unitId}`} className="group relative block overflow-hidden rounded-2xl border border-line">
      <img src="/generated/society/aerial-1600.webp" alt={`Noor Vista Enclave — ${AI_LABEL}`} className="aspect-[16/9] w-full object-cover opacity-80 transition group-hover:opacity-100" />
      {b && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {b.polygons.map((poly, i) => (
            <polygon key={i} points={poly.map((p) => p.join(',')).join(' ')} fill="rgba(217,178,111,0.25)" stroke="#f3d9a4" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="animate-pulse" />
          ))}
        </svg>
      )}
      <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] text-zinc-300 backdrop-blur"><MapIcon size={11} /> Show this home on the building</span>
    </Link>
  )
}

export default function SocietyUnit() {
  const { unitId = '' } = useParams()
  const { data: u, error, loading } = useAsync(() => fetchUnit(unitId), [unitId])
  useTitle(u ? `${u.floor ? `Residence ${u.floor}${u.unit}` : `Villa ${u.unit.slice(1)}`} · ${u.building.name}` : null)
  const [gallery, setGallery] = useState<string | null>(null)

  if (loading) return <Spinner label="Loading residence…" />
  if (error || !u) return <div className="mx-auto max-w-3xl px-5 py-16"><ErrorBox message={error ?? 'Unit not found'} /></div>

  const rooms = interiorRooms(u.interior)
  const title = u.floor ? `Residence ${u.floor}${u.unit}` : `Villa ${u.unit.slice(1)}`
  const unitName = `${title}, ${u.building.name}`
  const specs = [
    { icon: BedDouble, label: 'Bedrooms', value: bedsLabel(u.bedrooms) },
    { icon: Bath, label: 'Bathrooms', value: u.bathrooms },
    { icon: Maximize, label: 'Covered area', value: `${u.area_sqft.toLocaleString()} sqft` },
    { icon: Layers, label: u.floor ? 'Floor' : 'Storeys', value: u.floor ?? u.floors },
    { icon: Compass, label: 'View', value: u.view },
    { icon: Tag, label: 'Price / sqft', value: `PKR ${Math.round(u.price_pkr / u.area_sqft).toLocaleString()}` },
  ]

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7 }}>
      {/* hero */}
      <section className="dark-scope relative -mt-16 h-[88svh] min-h-[560px] overflow-hidden bg-black">
        <img src={rooms[0].src} alt={`${rooms[0].name} — ${AI_LABEL}`} className="animate-kenburns absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-black/30 to-black/60" />
        <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-end px-5 pb-14">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
            <Link to="/society" className="py-1 hover:text-gold">Noor Vista Enclave</Link> /
            <Link to={`/society/${u.building_id}`} className="py-1 hover:text-gold">{u.building.name}</Link> /
            <span className="text-white">{title}</span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SampleBadge />
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${STATUS_BADGE[u.status]}`}>{u.status}</span>
          </div>
          <h1 className="font-display mt-3 text-5xl text-white sm:text-7xl">{title}</h1>
          <p className="mt-2 text-zinc-300">{u.building.name} · {bedsLabel(u.bedrooms)} · {u.area_sqft.toLocaleString()} sqft · {u.view} view</p>
          <p className="mt-4 text-3xl font-semibold text-gold">{formatPKR(u.price_pkr)}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {WALK_SETS.includes(u.interior) && (
              <Link to={`/walk/${u.interior}`} className="inline-flex items-center gap-2 rounded-full bg-gold px-6 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6c487]">
                <Footprints size={16} /> Explore inside
              </Link>
            )}
            <button onClick={() => setGallery(rooms[0].id)} className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/40 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:border-gold">
              <Images size={16} /> View interiors
            </button>
            <Link to={`/society/${u.building_id}`} className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-3 text-sm text-zinc-300 transition hover:text-white">
              <ArrowLeft size={15} /> {u.building.name}
            </Link>
          </div>
          <p className="mt-4 text-[11px] text-zinc-500">Interiors: {AI_LABEL}. Explore inside shows these same interior pictures.</p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 py-12">
        <div className="flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <Info size={18} className="mt-0.5 shrink-0" />
          FICTIONAL SAMPLE UNIT in a fictional society, for demonstration only. Not a real property, price or offer.
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-3">
          <div className="space-y-10 lg:col-span-2">
            <section>
              <h2 className="font-display text-3xl text-white">Interiors</h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {rooms.map((r, i) => (
                  <button key={r.id} onClick={() => setGallery(r.id)} className={`dark-scope group relative overflow-hidden rounded-xl border border-line text-left ${galleryTile(i, rooms.length)}`}>
                    <img {...imgSet(r.src)} alt={`${r.name} — ${AI_LABEL}`} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <span className="font-display absolute bottom-3 left-3 text-lg text-white">{r.name}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h2 className="font-display text-3xl text-white">Specifications</h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {specs.map(({ icon: Icon, label, value }) => (
                  <div key={label} className="rounded-xl border border-line bg-panel p-4">
                    <Icon size={18} className="text-gold" />
                    <p className="mt-3 text-xs text-zinc-500">{label}</p>
                    <p className="mt-0.5 font-medium text-white">{value}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-sm leading-relaxed text-zinc-400">{u.description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {u.facilities.map((f) => (
                  <span key={f} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 py-1.5 text-sm text-zinc-300"><Check size={14} className="text-gold" /> {f}</span>
                ))}
              </div>
            </section>

            <PlanSection unitId={u.id} video={`${u.building_id}-${u.bedrooms}-${u.area_sqft}`} />

            <AskAI property={u} title="Ask AI about this residence" />
          </div>

          <aside className="h-fit space-y-4 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-line bg-panel p-6">
              <p className="text-sm text-zinc-500">Asking price</p>
              <p className="text-3xl font-semibold text-gold">{formatPKR(u.price_pkr)}</p>
              <p className="text-xs text-zinc-500">PKR {u.price_pkr.toLocaleString()}</p>
              <div className="mt-5 border-t border-line pt-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-white"><Sparkles size={13} className="text-gold" /> Ask the AI agent</p>
                <div className="mt-2.5 grid gap-2">
                  {[
                    { icon: Gauge, label: 'Is this a fair price?', q: `Is ${unitName} (${u.id}) fairly priced? Compare it with similar homes.` },
                    { icon: Landmark, label: 'Monthly instalments', q: `What would the monthly instalments be on ${unitName} (${u.id}) with 20% down?` },
                    { icon: CalendarCheck, label: 'Book a viewing', q: `Book a viewing for ${unitName} (${u.id}) this Saturday.` },
                  ].map(({ icon: Icon, label, q }) => (
                    <Link key={label} to={`/agent?q=${encodeURIComponent(q)}`} className="flex items-center gap-2.5 rounded-xl border border-line bg-ink/50 px-3 py-2 text-sm text-zinc-200 transition hover:border-gold/50 hover:text-white">
                      <Icon size={15} className="text-gold" /> {label}
                    </Link>
                  ))}
                </div>
              </div>
              {u.listing_id && (
                <Link to={`/property/${u.listing_id}`} className="mt-4 flex items-center gap-2 text-sm text-gold hover:underline">
                  <Building2 size={15} /> Also on the Listings page
                </Link>
              )}
            </div>
            <SocietyLocator buildingId={u.building_id} unitId={u.id} />
          </aside>
        </div>
      </div>

      <AnimatePresence>
        {gallery && (
          <InteriorGallery walkSet={WALK_SETS.includes(u.interior) ? u.interior : undefined} rooms={rooms} startRoom={gallery} title={title} subtitle={`${u.building.name} · Noor Vista Enclave`} onClose={() => setGallery(null)} />
        )}
      </AnimatePresence>
    </motion.div>
  )
}

/** Home types (building-beds-sqft) with a filmed walk-through in public/walkthroughs/ (recorded with /home3d/<id>?record=video). */
const WALK_VIDEOS = ['orchid-1-520', 'orchid-1-620', 'pinewood-1-700', 'hillview-1-780', 'orchid-2-900', 'hillview-2-1180', 'courtyard-2-1250',
  'pinewood-3-1600', 'courtyard-3-1700', 'crest-2-1300', 'crest-3-1850', 'garden-4-3400', 'garden-east-4-3400', 'terracotta-5-4200', 'manor-6-5200']

/** Measured floor plan of this home, with the way into the 3D walk-through built from it. */
function PlanSection({ unitId, video }: { unitId: string; video: string }) {
  const { data: plan } = useAsync(() => fetchPlan(unitId), [unitId])
  const [li, setLi] = useState(0)
  if (!plan) return null
  const level = plan.levels[li]
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl text-white">Floor plan</h2>
          <p className="mt-1 text-sm text-zinc-400">To scale, with every room measured. {plan.levels.length > 1 ? `${plan.levels.length} floors, ` : ''}{plan.width.toFixed(1)} × {plan.depth.toFixed(1)} m{plan.levels.length > 1 ? ' each' : ''}.</p>
        </div>
        <Link to={`/home3d/${unitId}`} className="inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition hover:brightness-110">
          <Footprints size={16} /> Walk through in 3D
        </Link>
      </div>
      {plan.levels.length > 1 && (
        <div className="mt-4 flex gap-2">
          {plan.levels.map((l) => (
            <button key={l.index} onClick={() => setLi(l.index)} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${li === l.index ? 'bg-white text-ink' : 'border border-line text-zinc-300'}`}>{l.name}</button>
          ))}
        </div>
      )}
      {WALK_VIDEOS.includes(video) && (
        <figure className="dark-scope mt-5 overflow-hidden rounded-2xl border border-line bg-black">
          <video src={`/walkthroughs/${video}.webm`} controls muted playsInline preload="metadata" className="aspect-video w-full" />
          <figcaption className="px-4 py-2 text-xs text-zinc-400">Video walk-through filmed from the 3D model of this floor plan · room by room, to scale</figcaption>
        </figure>
      )}
      <Link to={`/home3d/${unitId}`} className="mt-4 block overflow-hidden rounded-2xl border border-line bg-[#f6f4ef] p-3 transition hover:border-gold/50 sm:p-5">
        <FloorPlan plan={plan} level={level} />
      </Link>
      <p className="mt-2 text-xs text-zinc-500">{plan.note}</p>
    </section>
  )
}
