import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, BedDouble, Maximize, Sparkles } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFit } from '../components/BuildingViewer'
import { ErrorBox, SampleBadge, Spinner } from '../components/ui'
import { formatPKR } from '../lib/api'
import { imgSet } from '../lib/img'
import { bedsLabel, fetchBuilding, STATUS_STYLE, type Unit } from '../lib/society'
import { useAsync } from '../lib/useAsync'
import { AI_LABEL, backdrop, expandHotspots, fetchHotspotFile, fetchHotspots, type Hotspot, type HotspotFile } from '../lib/visuals'
import { useTitle } from '../lib/useTitle'

const VIEW_KEYS: [string, string][] = [['left', 'Left'], ['back', 'Back'], ['right', 'Right'], ['top', 'Top']]

/** Building view: its front image with floor/window hotspots (where traced) and every unit by floor. */
export default function SocietyBuilding() {
  const { buildingId = '' } = useParams()
  const navigate = useNavigate()
  const { data: b, error, loading } = useAsync(() => fetchBuilding(buildingId), [buildingId])
  useTitle(b?.name)
  const [file, setFile] = useState<HotspotFile | null>(null)
  const [ratio, setRatio] = useState(0.88)
  const [active, setActive] = useState<string | null>(null) // unit id

  useEffect(() => {
    setFile(null)
    if (!b) return
    // The building's own close-up (matched to the aerial) first; a linked listing's front image otherwise.
    fetchHotspotFile(`/generated/society/closeups/hotspots/${encodeURIComponent(b.id)}.json`)
      .then((f) => f ?? (b.listing_id ? fetchHotspots(b.listing_id) : null))
      .then(setFile)
      .catch(() => setFile(null))
  }, [b])

  const unitsById = useMemo(() => new Map((b?.units ?? []).map((u) => [u.id, u])), [b])
  // Hotspot ids are "f<floor>-<letter>"; unit ids are "nv-<building>-<floor><letter>".
  const spots = useMemo(() => {
    if (!file || !b) return []
    return expandHotspots(file)
      .map((h) => ({ h, unit: unitsById.get(`nv-${b.id}-${String(h.id).replace(/^f(\d+)-/, '$1')}`) }))
      .filter((s): s is { h: Hotspot; unit: Unit } => !!s.unit)
  }, [file, b, unitsById])

  const image = file?.image ?? b?.image

  // Extra angles of the building, when their pictures exist:
  // /generated/buildings/<id>/{left,back,right,top}.jpg. The front (with the window hotspots) is always first.
  const [extra, setExtra] = useState<{ key: string; label: string; src: string }[]>([])
  const [vi, setVi] = useState(0)
  const [dir, setDir] = useState(1)
  useEffect(() => {
    setExtra([])
    setVi(0)
    if (!b) return
    let alive = true
    Promise.all(
      VIEW_KEYS.map(async ([key, label]) => {
        const src = `/generated/buildings/${encodeURIComponent(b.id)}/${key}.jpg`
        const r = await fetch(src, { method: 'HEAD' }).catch(() => null)
        return r?.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? { key, label, src } : null
      }),
    ).then((list) => alive && setExtra(list.filter((x): x is { key: string; label: string; src: string } => !!x)))
    return () => { alive = false }
  }, [b])
  const views = useMemo(() => (image ? [{ key: 'front', label: 'Front', src: image }, ...extra] : []), [image, extra])
  const go = (i: number) => {
    if (!views.length) return
    const n = (i + views.length) % views.length
    setDir(n > vi || (vi === views.length - 1 && n === 0) ? 1 : -1)
    setVi(n)
    setActive(null)
  }
  useEffect(() => {
    if (views.length < 2) return
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      const k = e.key.toLowerCase()
      if (k === 'd' || e.key === 'ArrowRight') go(vi + 1)
      else if (k === 'a' || e.key === 'ArrowLeft') go(vi - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const shown = views[vi]?.src ?? image
  const onFront = vi === 0

  const { ref, size } = useFit(file ? ratio : 16 / 10)

  if (loading) return <div className="h-[calc(100svh-4rem)] bg-black"><Spinner label="Opening building…" /></div>
  if (error || !b) return <div className="mx-auto max-w-3xl px-5 py-16"><ErrorBox message={error ?? 'Building not found'} /></div>

  const activeUnit = active ? unitsById.get(active) : undefined
  const activeSpot = spots.find((s) => s.unit.id === active)
  const floors = b.kind === 'villa' ? [null] : Array.from({ length: b.floors }, (_, i) => b.floors - i)
  const open = (u: Unit) => navigate(`/society/unit/${u.id}`)

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} className="relative lg:flex lg:h-[calc(100svh-4rem)]">
      {/* image stage */}
      <div
        className="relative h-[var(--stage-h)] overflow-hidden bg-black lg:h-auto lg:flex-1"
        // Below lg the stage hugs the photo (wide photos get a short stage) instead of a fixed tall box.
        style={{ '--stage-h': `max(300px, min(70svh, calc((100vw - 1rem) / ${file ? ratio : 16 / 10} + 4.5rem)))` } as React.CSSProperties}
      >
        {image && <img src={backdrop(image) ?? image} alt="" aria-hidden className={`absolute inset-0 h-full w-full object-cover ${backdrop(image) ? 'opacity-70' : 'opacity-25 blur-xl'}`} />}
        <div ref={ref} className="absolute inset-x-2 top-16 bottom-2 flex items-center justify-center lg:inset-4">
          <motion.div
            className="relative"
            style={{ width: size.w, height: size.h }}
            initial={{ scale: 1.15, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* hidden front image keeps the stage sized to the hotspot photo */}
            <img src={image} alt="" aria-hidden onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} className="hidden" />
            <div className="absolute inset-0 overflow-hidden rounded-sm shadow-2xl shadow-black/80 [perspective:1400px]">
              <AnimatePresence initial={false} custom={dir}>
                <motion.img
                  key={shown}
                  // the front stays the full-size jpg (sharp under the hotspots); other angles use their WebP copies
                  {...(onFront ? { src: shown } : imgSet(shown, '(min-width: 1024px) 75vw, 100vw'))}
                  alt={`${b.name}, ${views[vi]?.label ?? 'front'} view — ${AI_LABEL}`}
                  custom={dir}
                  // a short camera swing: the next angle slides and turns in as the last one leaves
                  initial={{ opacity: 0, x: `${dir * 18}%`, rotateY: dir * -14, scale: 1.06 }}
                  animate={{ opacity: 1, x: '0%', rotateY: 0, scale: 1 }}
                  exit={{ opacity: 0, x: `${dir * -18}%`, rotateY: dir * 14, scale: 1.06 }}
                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </AnimatePresence>
            </div>
            {onFront && spots.length > 0 && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                {activeSpot?.h.band && <rect x={0} y={activeSpot.h.band.y} width={100} height={activeSpot.h.band.h} fill="#d9b26f" opacity={0.08} className="pointer-events-none" />}
                {spots.map(({ h, unit }) => {
                  const on = unit.id === active
                  const sold = unit.status === 'sold'
                  return (
                    <rect
                      key={h.id}
                      x={h.x} y={h.y} width={h.w} height={h.h} rx={0.4}
                      vectorEffect="non-scaling-stroke"
                      className="cursor-pointer transition-all duration-300"
                      fill={on ? 'rgba(217,178,111,0.32)' : unit.listing_id ? 'rgba(217,178,111,0.12)' : 'rgba(255,255,255,0)'}
                      stroke={on ? '#f3d9a4' : unit.listing_id ? 'rgba(217,178,111,0.7)' : 'transparent'}
                      strokeWidth={on ? 2 : 1.2}
                      style={on ? { filter: `drop-shadow(0 0 6px ${sold ? 'rgba(160,160,160,0.8)' : 'rgba(217,178,111,0.9)'})` } : undefined}
                      onPointerEnter={() => setActive(unit.id)}
                      onClick={() => (active === unit.id ? open(unit) : setActive(unit.id))}
                    >
                      <title>{unit.name}</title>
                    </rect>
                  )
                })}
              </svg>
            )}
            {views.length > 1 && (
              <div className="absolute inset-x-0 bottom-12 z-10 flex justify-center">
                <div className="flex gap-1 rounded-full border border-white/10 bg-black/60 p-1 backdrop-blur-md">
                  {views.map((v, i) => (
                    <button
                      key={v.key}
                      onClick={() => go(i)}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${i === vi ? 'bg-gold text-ink' : 'text-zinc-300 hover:text-white'}`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[10px] text-zinc-300 backdrop-blur">
              <Sparkles size={11} className="text-gold" /> {AI_LABEL}
            </span>
          </motion.div>
        </div>
        {/* phones: the tapped unit, so it can be entered without scrolling down */}
        <AnimatePresence>
          {activeUnit && (
            <motion.div
              key={activeUnit.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl border border-gold/40 bg-black/90 p-3 pl-4 shadow-2xl backdrop-blur-md lg:hidden"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-semibold tracking-[0.2em] text-gold uppercase">{activeUnit.floor ? `Floor ${activeUnit.floor}` : `${activeUnit.floors} storeys`} · {activeUnit.status}</span>
                <span className="font-display block truncate text-xl text-white">{activeUnit.floor ? `Residence ${activeUnit.floor}${activeUnit.unit}` : `Villa ${activeUnit.unit.slice(1)}`}</span>
                <span className="text-xs text-zinc-400">{bedsLabel(activeUnit.bedrooms)} · {activeUnit.area_sqft.toLocaleString()} sqft · <span className="text-gold">{formatPKR(activeUnit.price_pkr)}</span></span>
              </span>
              <button onClick={() => open(activeUnit)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gold px-4 py-2.5 text-xs font-semibold text-ink">
                Enter <ArrowRight size={13} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <Link to="/society" className="absolute top-4 left-4 z-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/60 px-4 py-2 text-sm text-white backdrop-blur transition hover:border-gold">
          <ArrowLeft size={15} /> Society
        </Link>
      </div>

      {/* floors & units */}
      <aside className="flex flex-col border-l border-white/5 bg-black lg:w-[26rem]">
        <div className="border-b border-white/5 p-5 sm:p-6">
          <div className="flex items-center gap-2"><SampleBadge /> <span className="text-[11px] text-zinc-500">Noor Vista Enclave (fictional)</span></div>
          <h1 className="font-display mt-3 text-3xl leading-tight text-white sm:text-4xl">{b.name}</h1>
          <p className="mt-2 text-sm text-zinc-400">{b.blurb}</p>
          <p className="mt-3 text-sm text-zinc-300">
            <span className="text-emerald-300">{b.available_units} of {b.total_units} available</span> · from <span className="text-gold">{formatPKR(b.price_from)}</span>
          </p>
          <div className="mt-3 flex gap-3 text-[11px] text-zinc-500">
            {(['available', 'reserved', 'sold'] as const).map((s) => (
              <span key={s} className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm border ${STATUS_STYLE[s]}`} /> {s}</span>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {activeUnit && (
            <motion.div key={activeUnit.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="hidden border-b border-white/5 bg-gold/5 p-5 lg:block">
              <p className="text-[10px] font-semibold tracking-[0.25em] text-gold uppercase">{activeUnit.floor ? `Floor ${activeUnit.floor}` : `${activeUnit.floors} storeys`} · {activeUnit.status}</p>
              <p className="font-display mt-1 text-2xl text-white">{activeUnit.floor ? `Residence ${activeUnit.floor}${activeUnit.unit}` : `Villa ${activeUnit.unit.slice(1)}`}</p>
              <div className="mt-2 flex gap-3 text-xs text-zinc-300">
                <span className="flex items-center gap-1"><BedDouble size={13} /> {bedsLabel(activeUnit.bedrooms)}</span>
                <span className="flex items-center gap-1"><Maximize size={13} /> {activeUnit.area_sqft.toLocaleString()} sqft</span>
                <span>{activeUnit.view}</span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-lg font-semibold text-gold">{formatPKR(activeUnit.price_pkr)}</p>
                <button onClick={() => open(activeUnit)} className="inline-flex items-center gap-1.5 rounded-full bg-gold px-4 py-2 text-xs font-semibold text-ink transition hover:bg-[#e6c487]">
                  Enter <ArrowRight size={13} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex-1 space-y-1 overflow-y-auto p-4 lg:max-h-none">
          {floors.map((f) => {
            const units = b.units.filter((u) => u.floor === f)
            return (
              <div key={f ?? 'v'} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/5">
                <span className="w-14 shrink-0 text-xs text-zinc-500">{f ? `Floor ${f}` : 'Villas'}</span>
                <div className="flex flex-wrap gap-1.5">
                  {units.map((u) => (
                    <button
                      key={u.id}
                      onMouseEnter={() => setActive(u.id)}
                      // On touch screens the list sits below the photo, so a tap opens the unit directly.
                      onClick={() => (active === u.id || window.matchMedia('(hover: none)').matches ? open(u) : setActive(u.id))}
                      title={`${u.name} · ${bedsLabel(u.bedrooms)} · ${formatPKR(u.price_pkr)} · ${u.status}`}
                      className={`min-w-11 rounded-md border px-2 py-1.5 text-xs transition ${STATUS_STYLE[u.status]} ${active === u.id ? 'ring-2 ring-gold' : ''}`}
                    >
                      {f ? `${f}${u.unit}` : u.unit}
                      {u.listing_id && <span className="ml-1 text-gold">★</span>}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        <p className="border-t border-white/5 px-6 py-3 text-[11px] text-zinc-500">
          {spots.length ? 'Hover or tap a window or a unit, then tap Enter.' : 'Pick a unit, then tap Enter.'} ★ = featured listing.
        </p>
      </aside>
    </motion.div>
  )
}
