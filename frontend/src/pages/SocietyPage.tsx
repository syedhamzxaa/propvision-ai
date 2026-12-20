import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, ChevronRight, Hand, Info, MapPin, List, MousePointerClick, PanelRightClose, PanelRightOpen, Sparkles, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { SampleBadge } from '../components/ui'
import { formatPKR } from '../lib/api'
import { SOCIETY_IMAGES, type Society } from '../lib/society'
import { AI_LABEL } from '../lib/visuals'
import SocietyExplorer, { enterBuilding } from '../society/SocietyExplorer'
import { useTitle } from '../lib/useTitle'
import { imgSet } from '../lib/img'

type Sort = 'map' | 'price' | 'price-desc' | 'free'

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
  useTitle('Noor Vista Enclave')
  const navigate = useNavigate()
  const [hovered, setHovered] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(() => localStorage.getItem('nv-sidebar') !== 'closed')
  const togglePanel = (open: boolean) => {
    setPanelOpen(open)
    localStorage.setItem('nv-sidebar', open ? 'open' : 'closed')
  }
  const [kind, setKind] = useState<'all' | 'apt' | 'villa'>('all')
  const [freeOnly, setFreeOnly] = useState(false)
  const [sort, setSort] = useState<Sort>('map')
  const [society, setSociety] = useState<Society | null>(null)
  const [sheet, setSheet] = useState(false)
  const shown = useMemo(() => {
    const list = (society?.buildings ?? []).filter(
      (b) => (kind === 'all' || (b.kind === 'villa') === (kind === 'villa')) && (!freeOnly || b.available_units > 0),
    )
    if (sort === 'price') list.sort((a, b) => a.price_from - b.price_from)
    if (sort === 'price-desc') list.sort((a, b) => b.price_from - a.price_from)
    if (sort === 'free') list.sort((a, b) => b.available_units - a.available_units)
    return list
  }, [society, kind, freeOnly, sort])
  // Hovering a building on the photo brings its row into view.
  useEffect(() => {
    if (hovered) document.getElementById(`row-${hovered}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [hovered])

  return (
    <>
      <div className="relative flex flex-col bg-black md:-mt-16 md:h-[100svh] md:min-h-[620px] md:flex-row">
      <SocietyExplorer hovered={hovered} setHovered={setHovered} onData={setSociety} className="aspect-[16/10] w-full md:aspect-auto md:h-full md:min-w-0 md:flex-1">
        <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-b from-black/70 via-transparent to-black/80 md:block" />
        <div className="pointer-events-none absolute inset-x-0 top-20 hidden px-5 sm:px-8 md:block">
          <div className="flex items-center gap-2">
            <SampleBadge />
            <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] text-zinc-300 backdrop-blur">Fictional society · {AI_LABEL}</span>
          </div>
          <h1 className="font-display mt-3 text-4xl leading-none text-white drop-shadow-lg sm:text-7xl">Noor Vista Enclave</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-200 drop-shadow"><MapPin size={14} className="text-gold" /> Near Faisal Mosque, Islamabad · fictional concept</p>
        </div>

        {society && !panelOpen && (
          <button
            onClick={() => togglePanel(true)}
            className="absolute top-24 right-0 z-20 hidden items-center gap-2 rounded-l-full border border-r-0 border-white/15 bg-black/70 py-2 pr-4 pl-3 text-xs text-white backdrop-blur-md transition hover:border-gold lg:flex"
          >
            <PanelRightOpen size={15} className="text-gold" /> Buildings
          </button>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-5 hidden flex-wrap items-center justify-center gap-x-5 gap-y-1 px-5 text-xs text-zinc-300 lg:flex">
          <span className="flex items-center gap-1.5"><Hand size={14} className="text-gold" /> Drag to look around</span>
          <span>Scroll to zoom · right-drag to pan</span>
          <span className="flex items-center gap-1.5"><MousePointerClick size={14} className="text-gold" /> Click a building to step inside</span>
        </div>
        {/* phones and tablets: touch hint + the buildings as a bottom sheet */}
        <div className="absolute inset-x-0 bottom-4 z-20 hidden flex-col items-center gap-2 px-4 md:flex lg:hidden">
          <p className="pointer-events-none flex items-center gap-1.5 text-[11px] text-zinc-300"><Hand size={13} className="text-gold" /> Drag to look · pinch to zoom · tap a building</p>
          {society && (
            <button onClick={() => setSheet(true)} className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/70 px-5 py-2.5 text-sm text-white backdrop-blur-md">
              <List size={16} className="text-gold" /> {society.buildings.length} buildings · <span className="text-emerald-300">{society.buildings.reduce((n, b) => n + b.available_units, 0)} available</span>
            </button>
          )}
        </div>
      </SocietyExplorer>

      {/* phones: the whole picture fits the width; title, hint and buildings sit below it */}
      <div className="px-5 pt-4 pb-6 md:hidden">
        <div className="flex items-center gap-2">
          <SampleBadge />
          <span className="text-[11px] text-zinc-400">Fictional society · {AI_LABEL}</span>
        </div>
        <h1 className="font-display mt-2 text-4xl leading-none text-white">Noor Vista Enclave</h1>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-300"><MapPin size={14} className="text-gold" /> Near Faisal Mosque, Islamabad · fictional concept</p>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-zinc-400"><Hand size={13} className="text-gold" /> Swipe the picture to change side · drag to look · pinch to zoom · tap a building</p>
        {society && (
          <button onClick={() => setSheet(true)} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-panel px-5 py-3 text-sm text-white">
            <List size={16} className="text-gold" /> {society.buildings.length} buildings · <span className="text-emerald-300">{society.buildings.reduce((n, b) => n + b.available_units, 0)} available</span>
          </button>
        )}
      </div>

      {/* building sidebar (desktop): the photo viewer takes the remaining width */}
      {society && (
        <motion.aside
          initial={false}
          animate={{ width: panelOpen ? 300 : 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-20 hidden h-full shrink-0 overflow-hidden border-l border-white/10 bg-[#0b0c10]/95 backdrop-blur-xl lg:block"
        >
          <div className="flex h-full w-[300px] flex-col pt-16">
            <div className="flex items-start justify-between px-5 pt-4 pb-3">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.25em] text-gold uppercase">Noor Vista · {society.buildings.length} buildings</p>
                <p className="mt-1 text-xs text-zinc-400">
                  <span className="text-emerald-300">{society.buildings.reduce((n, b) => n + b.available_units, 0)} homes available</span> · fictional sample
                </p>
              </div>
              <button onClick={() => togglePanel(false)} aria-label="Hide buildings" className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white">
                <PanelRightClose size={18} />
              </button>
            </div>
            <div className="space-y-2 border-b border-white/10 px-5 pb-3">
              <div className="flex rounded-full border border-white/10 p-0.5 text-[11px]">
                {(['all', 'apt', 'villa'] as const).map((k) => (
                  <button key={k} onClick={() => setKind(k)} className={`flex-1 rounded-full py-1 transition ${kind === k ? 'bg-gold text-ink' : 'text-zinc-400 hover:text-white'}`}>
                    {k === 'all' ? 'All' : k === 'apt' ? 'Apartments' : 'Villas'}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} className="accent-[#d9b26f]" /> Available only
                </label>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-md border border-white/10 bg-black/60 px-1.5 py-0.5 text-zinc-300">
                  <option value="map">Sort: map order</option>
                  <option value="price">Price: low to high</option>
                  <option value="price-desc">Price: high to low</option>
                  <option value="free">Most available</option>
                </select>
              </div>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto px-3 py-3 [scrollbar-width:thin]">
              {shown.map((b) => {
                const on = hovered === b.id
                return (
                  <button
                    key={b.id}
                    id={`row-${b.id}`}
                    onMouseEnter={() => setHovered(b.id)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => enterBuilding(b.id)}
                    className={`group flex w-full items-center gap-3 rounded-xl border p-2 text-left transition ${on ? 'border-gold/70 bg-white/[0.07]' : 'border-transparent hover:border-white/10 hover:bg-white/[0.04]'}`}
                  >
                    <img {...imgSet(b.image, '64px')} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover" loading="lazy" />
                    <span className="min-w-0 flex-1">
                      <span className="font-display block truncate text-[15px] leading-tight text-white">{b.name}</span>
                      <span className="text-[10px] text-zinc-400">
                        {b.kind === 'villa' ? `${b.total_units} villa${b.total_units > 1 ? 's' : ''}` : `${b.floors} floors`} · <span className="text-emerald-300">{b.available_units} available</span>
                      </span>
                      <span className="block text-[10px] text-gold">from {formatPKR(b.price_from).replace('PKR ', '')}</span>
                    </span>
                    <ChevronRight size={15} className={`shrink-0 transition ${on ? 'translate-x-0.5 text-gold' : 'text-zinc-600 group-hover:text-zinc-300'}`} />
                  </button>
                )
              })}
              {!shown.length && <p className="px-2 py-6 text-center text-xs text-zinc-500">No buildings match these filters.</p>}
            </div>
            <p className="border-t border-white/10 px-5 py-3 text-[10px] leading-relaxed text-zinc-500">Hover a row to find it on the photo · click to step inside.</p>
          </div>
        </motion.aside>
      )}
      </div>

      <AnimatePresence>
        {sheet && society && (
          <motion.div className="fixed inset-0 z-[60] lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button aria-label="Close buildings" onClick={() => setSheet(false)} className="absolute inset-0 bg-black/60" />
            <motion.div
              role="dialog"
              aria-label="Buildings"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => info.offset.y > 90 && setSheet(false)}
              className="absolute inset-x-0 bottom-0 flex max-h-[78svh] flex-col rounded-t-3xl border-t border-white/10 bg-[#0b0c10]"
            >
              <span className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-white/20" />
              <div className="flex items-center justify-between px-5 pt-3 pb-2">
                <p className="font-display text-2xl text-white">Choose a building</p>
                <button onClick={() => setSheet(false)} aria-label="Close" className="rounded-full p-1.5 text-zinc-400"><X size={20} /></button>
              </div>
              <div className="flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 pb-6">
                {society.buildings.map((b) => (
                  <button key={b.id} onClick={() => navigate(`/society/${b.id}`)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-white/5">
                    <img {...imgSet(b.image, '80px')} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" loading="lazy" />
                    <span className="min-w-0 flex-1">
                      <span className="font-display block truncate text-lg leading-tight text-white">{b.name}</span>
                      <span className="text-[11px] text-zinc-400">
                        {b.kind === 'villa' ? `${b.total_units} villa${b.total_units > 1 ? 's' : ''}` : `${b.floors} floors`} · <span className="text-emerald-300">{b.available_units} available</span>
                      </span>
                      <span className="block text-[11px] text-gold">from {formatPKR(b.price_from)}</span>
                    </span>
                    <ChevronRight size={16} className="text-zinc-500" />
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-5 sm:py-20">
        <div className="flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <Info size={18} className="mt-0.5 shrink-0" />
          FICTIONAL SAMPLE SOCIETY: Noor Vista Enclave, its buildings, units and prices are invented for this demo. Images are AI-generated visualisations, not photos of a real project.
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
                  {society.distances?.length ? (
                    <>
                      <span className="text-zinc-200">Distances from the main gate</span>
                      <span className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                        {society.distances.map((d) => (
                          <span key={d.place} className="flex justify-between gap-3"><span>{d.place}</span><span className="whitespace-nowrap text-zinc-300">{d.km} km · ~{d.drive_min} min</span></span>
                        ))}
                      </span>
                    </>
                  ) : <><span className="text-zinc-200">Nearby: </span>{society.nearby.join(' · ')}</>}
                  <span className="mt-2 block text-zinc-500">Faisal Mosque shown as an AI-generated visualisation; distances and drive times are approximate and illustrative.</span>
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
                      <img {...imgSet(b.image)} alt={`${b.name} — ${AI_LABEL}`} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover transition duration-1000 group-hover:scale-105" />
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
