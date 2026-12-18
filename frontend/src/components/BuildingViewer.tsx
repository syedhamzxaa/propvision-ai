import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BedDouble, Copy, MousePointerClick, Maximize, Sparkles, Star } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { formatPKR, type Property } from '../lib/api'
import { AI_LABEL, expandHotspots, fetchHotspots, visualsFor, type Hotspot, type HotspotFile } from '../lib/visuals'
import InteriorGallery from './InteriorGallery'

const round1 = (n: number) => Math.round(n * 10) / 10

/** Fit a box of the given aspect ratio inside the container. */
export function useFit(ratio: number) {
  // Callback ref, so the measurement starts whenever the element mounts (even after a loading state).
  const [el, ref] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    if (!el) return
    const update = () => {
      const { width, height } = el.getBoundingClientRect()
      const w = Math.min(width, height * ratio)
      setSize({ w, h: w / ratio })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el, ratio])
  return { ref, size }
}

export default function BuildingViewer({ property, children }: { property: Property; children?: ReactNode }) {
  const visuals = visualsFor(property.id)
  const [file, setFile] = useState<HotspotFile | null>(null)
  const [ratio, setRatio] = useState(0.88)
  const [active, setActive] = useState<Hotspot | null>(null)
  const [open, setOpen] = useState<Hotspot | 'all' | null>(null)
  const pointerType = useRef('mouse')
  const [params] = useSearchParams()
  const editing = params.get('edit') === '1'

  useEffect(() => {
    let live = true
    fetchHotspots(property.id).then((f) => live && setFile(f)).catch(() => live && setFile(null))
    return () => {
      live = false
    }
  }, [property.id])

  const hotspots = useMemo(() => (file ? expandHotspots(file) : []), [file])
  const image = file?.image ?? visuals?.building
  const { ref, size } = useFit(ratio)

  // Dev helper: drag on the image to measure a new hotspot box.
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const drawing = useRef(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const toPct = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
  }
  const draftBox = draft && {
    x: round1(Math.min(draft.x0, draft.x1)),
    y: round1(Math.min(draft.y0, draft.y1)),
    w: round1(Math.abs(draft.x1 - draft.x0)),
    h: round1(Math.abs(draft.y1 - draft.y0)),
  }

  if (!image || !visuals) return null

  const enter = (h: Hotspot) => setOpen(h)
  const card = active
  const towers = file?.mode === 'floors'
  const featured = hotspots.find((h) => h.featured)

  return (
    <section className="relative isolate h-[calc(100svh-4rem)] min-h-[620px] overflow-hidden bg-black">
      {/* ambient backdrop */}
      <motion.img
        src={image}
        alt=""
        aria-hidden
        className="absolute inset-0 -z-10 h-full w-full scale-125 object-cover opacity-40 blur-3xl"
        initial={{ scale: 1.4 }}
        animate={{ scale: 1.25 }}
        transition={{ duration: 2.4, ease: 'easeOut' }}
      />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,transparent_30%,#000_85%)]" />

      <div ref={ref} className="absolute inset-x-0 top-4 bottom-[17rem] flex items-center justify-center px-3 lg:right-[22rem] lg:bottom-6">
        <motion.div
          className="relative"
          style={{ width: size.w, height: size.h }}
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <img
            src={image}
            alt={`${property.name} — ${AI_LABEL}`}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            className="h-full w-full rounded-sm object-cover shadow-[0_40px_120px_-20px_rgba(0,0,0,0.9)]"
            draggable={false}
          />
          <svg
            ref={svgRef}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className={`absolute inset-0 h-full w-full ${editing ? 'cursor-crosshair' : ''}`}
            onPointerLeave={() => !editing && setActive(null)}
            onPointerDown={(e) => {
              if (!editing) return
              const p = toPct(e)
              drawing.current = true
              setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })
            }}
            onPointerMove={(e) => {
              if (!editing || !drawing.current) return
              const p = toPct(e)
              setDraft((d) => d && { ...d, x1: p.x, y1: p.y })
            }}
            onPointerUp={() => (drawing.current = false)}
          >
            {/* floor band glow */}
            {card?.band && (
              <rect x={0} y={card.band.y} width={100} height={card.band.h} fill="#d9b26f" opacity={0.08} className="pointer-events-none" />
            )}
            {hotspots.map((h) => {
              const on = card?.id === h.id
              return (
                <rect
                  key={h.id}
                  x={h.x}
                  y={h.y}
                  width={h.w}
                  height={h.h}
                  rx={0.4}
                  vectorEffect="non-scaling-stroke"
                  className={`transition-all duration-300 ${editing ? 'pointer-events-none' : 'cursor-pointer'}`}
                  fill={on ? 'rgba(217,178,111,0.32)' : h.featured ? 'rgba(217,178,111,0.10)' : 'rgba(255,255,255,0)'}
                  stroke={on ? '#f3d9a4' : editing ? '#22d3ee' : h.featured ? 'rgba(217,178,111,0.7)' : 'rgba(255,255,255,0)'}
                  strokeWidth={on ? 2 : 1.2}
                  style={on ? { filter: 'drop-shadow(0 0 6px rgba(217,178,111,0.9))' } : undefined}
                  onPointerDown={(e) => (pointerType.current = e.pointerType)}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(h)}
                  onClick={() => {
                    if (pointerType.current !== 'mouse' && active?.id !== h.id) setActive(h)
                    else enter(h)
                  }}
                >
                  <title>{h.label}</title>
                </rect>
              )
            })}
            {editing && draftBox && (
              <rect x={draftBox.x} y={draftBox.y} width={draftBox.w} height={draftBox.h} fill="rgba(34,211,238,0.2)" stroke="#22d3ee" vectorEffect="non-scaling-stroke" strokeWidth={2} />
            )}
          </svg>

          {/* hover card */}
          <AnimatePresence>
            {card && !editing && (
              <motion.div
                key={card.id}
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: 0.22 }}
                className="pointer-events-auto absolute z-10 w-60 rounded-xl border border-gold/40 bg-black/80 p-4 text-left shadow-2xl backdrop-blur-md"
                style={{
                  top: `${Math.min(card.y, 70)}%`,
                  ...(card.x + card.w / 2 < 50
                    ? { left: `calc(${card.x + card.w}% + 12px)` }
                    : { right: `calc(${100 - card.x}% + 12px)` }),
                }}
                onPointerEnter={() => setActive(card)}
              >
                <p className="text-[10px] font-semibold tracking-[0.25em] text-gold uppercase">
                  {typeof card.floor === 'number' ? `Floor ${card.floor}` : card.floor ?? 'Room'}
                </p>
                <p className="font-display mt-1 text-xl text-white">
                  {typeof card.floor === 'number' ? `Residence ${card.label.split('Unit ')[1]}` : card.label}
                </p>
                {card.featured && (
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-gold"><Star size={11} fill="currentColor" /> This listing</p>
                )}
                {card.sub && <p className="mt-1 text-xs text-zinc-400">{card.sub}</p>}
                <div className="mt-3 flex gap-3 text-xs text-zinc-300">
                  <span className="flex items-center gap-1"><BedDouble size={13} /> {card.beds ?? property.bedrooms} bed</span>
                  <span className="flex items-center gap-1"><Maximize size={13} /> {(card.sqft ?? property.area_sqft).toLocaleString()} sqft</span>
                </div>
                <p className="mt-2 text-sm font-semibold text-gold">
                  {formatPKR(Math.round((property.price_pkr * (card.priceFactor ?? 1)) / 100_000) * 100_000)}
                  {!card.featured && towers && <span className="ml-1 text-[10px] font-normal text-zinc-500">indicative</span>}
                </p>
                <button
                  onClick={() => enter(card)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-gold px-3 py-2 text-xs font-semibold text-ink transition hover:bg-[#e6c487]"
                >
                  Enter <ArrowRight size={13} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[10px] text-zinc-300 backdrop-blur">
            <Sparkles size={11} className="text-gold" /> {AI_LABEL}
          </span>
        </motion.div>
      </div>

      {/* side panel */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black via-black/85 to-transparent px-5 pt-10 pb-5 lg:inset-y-0 lg:right-0 lg:left-auto lg:flex lg:w-[22rem] lg:flex-col lg:justify-end lg:bg-gradient-to-l lg:from-black lg:via-black/90 lg:px-8 lg:pb-10">
        {children}
        <div className="mt-4 hidden items-start gap-2 text-xs text-zinc-400 lg:flex">
          <MousePointerClick size={15} className="mt-0.5 shrink-0 text-gold" />
          {towers ? 'Hover a window to preview each residence. Click to step inside.' : 'Hover a window to see the room. Click to step inside.'}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => setOpen(featured ?? 'all')}
            className="inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-[#e6c487]"
          >
            Step inside <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {editing && (
        <div className="absolute top-4 left-4 z-30 w-72 rounded-xl border border-cyan-400/40 bg-black/85 p-4 text-xs text-zinc-300 backdrop-blur">
          <p className="font-semibold text-cyan-300">Edit hotspots (dev)</p>
          <p className="mt-1 text-zinc-400">Drag on the image to measure a box, then paste it into <code>public/generated/hotspots/{property.id}.json</code>.</p>
          {draftBox && (
            <>
              <pre className="mt-2 overflow-x-auto rounded bg-zinc-900 p-2 text-[11px] text-cyan-200">{JSON.stringify(draftBox)}</pre>
              <button onClick={() => void navigator.clipboard?.writeText(JSON.stringify(draftBox))} className="mt-2 inline-flex items-center gap-1 rounded border border-cyan-400/40 px-2 py-1 text-cyan-200">
                <Copy size={12} /> Copy
              </button>
            </>
          )}
        </div>
      )}

      <AnimatePresence>
        {open && (
          <InteriorGallery
            key="gallery"
            rooms={visuals.rooms}
            startRoom={open === 'all' ? undefined : open.room}
            title={open === 'all' ? property.name : typeof open.floor === 'number' ? `Residence ${open.label.split('Unit ')[1]}` : open.label}
            subtitle={open === 'all' ? `${property.location}, ${property.city}` : `${property.name}${typeof open.floor === 'number' ? ` · Floor ${open.floor}` : ` · ${open.floor ?? ''}`}`}
            tourId={property.has_3d_tour ? property.id : undefined}
            onClose={() => setOpen(null)}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
