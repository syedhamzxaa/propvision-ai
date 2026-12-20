import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, BedDouble, Box, ChevronLeft, ChevronRight, LayoutGrid, Maximize, Sparkles } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useFit } from '../components/BuildingViewer'
import { ErrorBox, SampleBadge, Spinner } from '../components/ui'
import { formatPKR } from '../lib/api'
import { imgSet } from '../lib/img'
import { bedsLabel, fetchBuilding, STATUS_STYLE, type Unit } from '../lib/society'
import { useAsync } from '../lib/useAsync'
import { AI_LABEL, backdrop, expandHotspots, fetchHotspotFile, fetchHotspots, type Hotspot, type HotspotFile } from '../lib/visuals'
import { useTitle } from '../lib/useTitle'

const VIEW_KEYS: [string, string][] = [['left', 'Left'], ['back', 'Back'], ['right', 'Right'], ['top', 'Top']]
/** Walking round the building: D / → / drag left go this way. */
const ORBIT = ['front', 'right', 'back', 'left']
/** Where the camera stands for each view on the little compass (degrees, 0 = in front, clockwise). */
const COMPASS: Record<string, number> = { front: 180, right: 90, back: 0, left: 270 }
const SWING_MS = 650
const ZOOM = { step: 0.08, max: 1.24 }
type Dir = { x: number; y: number }

/** Building view: its front image with floor/window hotspots (where traced) and every unit by floor. */
export default function SocietyBuilding() {
  const { buildingId = '' } = useParams()
  const navigate = useNavigate()
  const { data: b, error, loading } = useAsync(() => fetchBuilding(buildingId), [buildingId])
  useTitle(b?.name)
  const [file, setFile] = useState<HotspotFile | null>(null)
  const [ratio, setRatio] = useState(0.88)
  const [params] = useSearchParams()
  const [active, setActive] = useState<string | null>(params.get('unit')) // unit id (?unit= opens one, e.g. from the AI agent)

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
  useEffect(() => {
    setExtra([])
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

  // Orbit: A/D, arrows, drag or a two-finger swipe walk round the building front → right → back → left
  // (views without a picture are skipped); W/S rise to the top view and back down, then zoom a little.
  const ring = useMemo(() => ORBIT.map((k) => views.find((v) => v.key === k)).filter((v): v is (typeof views)[number] => !!v), [views])
  const hasTop = views.some((v) => v.key === 'top')
  const [at, setAt] = useState('front')
  const [dir, setDir] = useState<Dir>({ x: 1, y: 0 })
  const [zoom, setZoom] = useState(1)
  const ground = useRef('front') // the ground view to come back down to from the top
  const lastMove = useRef(0)
  useEffect(() => { setAt('front'); setZoom(1); ground.current = 'front' }, [b])

  const show = useCallback((key: string, d: Dir) => {
    if (key === at) return
    if (key !== 'top') ground.current = key
    setDir(d)
    setAt(key)
    setZoom(1)
    setActive(null)
  }, [at])
  const turn = useCallback((step: number) => {
    if (ring.length < 2 && at !== 'top') return
    const from = at === 'top' ? ground.current : at
    const i = Math.max(0, ring.findIndex((v) => v.key === from))
    const n = at === 'top' ? i : (i + step + ring.length) % ring.length
    show(ring[n].key, at === 'top' ? { x: 0, y: 1 } : { x: step, y: 0 })
  }, [ring, at, show])
  const up = useCallback(() => {
    if (at !== 'top' && hasTop) show('top', { x: 0, y: -1 })
    else setZoom((z) => Math.min(ZOOM.max, +(z + ZOOM.step).toFixed(2)))
  }, [at, hasTop, show])
  const down = useCallback(() => {
    if (zoom > 1) setZoom((z) => Math.max(1, +(z - ZOOM.step).toFixed(2)))
    else if (at === 'top') show(ground.current, { x: 0, y: 1 })
  }, [zoom, at, show])
  const jump = (key: string) => {
    if (key === 'top' || at === 'top') return show(key, { x: 0, y: key === 'top' ? -1 : 1 })
    const i = ring.findIndex((v) => v.key === at), j = ring.findIndex((v) => v.key === key)
    const fwd = (j - i + ring.length) % ring.length
    show(key, { x: fwd <= ring.length / 2 ? 1 : -1, y: 0 })
  }
  /** Held keys and fast swipes move once per swing, not once per event. */
  const paced = (fn: () => void) => {
    const now = performance.now()
    if (now - lastMove.current < SWING_MS) return
    lastMove.current = now
    fn()
  }

  useEffect(() => {
    if (views.length < 2) return
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return
      const k = e.key.toLowerCase()
      const act = k === 'd' || e.key === 'ArrowRight' ? () => turn(1)
        : k === 'a' || e.key === 'ArrowLeft' ? () => turn(-1)
        : k === 'w' || e.key === 'ArrowUp' ? up
        : k === 's' || e.key === 'ArrowDown' ? down : null
      if (!act) return
      e.preventDefault()
      paced(act)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  // drag (mouse or finger) and two-finger touchpad swipe
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const wheel = useRef(0)
  useEffect(() => {
    const el = stage.current
    if (!el || views.length < 2) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey) return
      e.preventDefault() // horizontal only: stops the browser's swipe-back, leaves page scrolling alone
      wheel.current += e.deltaX
      if (Math.abs(wheel.current) > 60) { const s = Math.sign(wheel.current); wheel.current = 0; paced(() => turn(s)) }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })
  const onPointerDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; dragged.current = false }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    dragged.current = true
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) paced(() => turn(dx < 0 ? 1 : -1)) // drag left = walk right round it
    else if (Math.abs(dy) > 50) paced(dy > 0 ? up : down) // pull down = rise up
  }

  const cur = views.find((v) => v.key === at) ?? views[0]
  const shown = cur?.src ?? image
  const onFront = at === 'front'

  const { ref, size } = useFit(file ? ratio : 16 / 10)

  if (loading) return <div className="dark-scope h-[calc(100svh-4rem)] bg-black"><Spinner label="Opening building…" /></div>
  if (error || !b) return <div className="mx-auto max-w-3xl px-5 py-16"><ErrorBox message={error ?? 'Building not found'} /></div>

  const activeUnit = active ? unitsById.get(active) : undefined
  const activeSpot = spots.find((s) => s.unit.id === active)
  const floors = b.kind === 'villa' ? [null] : Array.from({ length: b.floors }, (_, i) => b.floors - i)
  const open = (u: Unit) => navigate(`/society/unit/${u.id}`)

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} className="relative lg:flex lg:h-[calc(100svh-4rem)]">
      {/* image stage */}
      <div
        className="dark-scope relative h-[var(--stage-h)] overflow-hidden bg-black lg:h-auto lg:flex-1"
        // Below lg the stage hugs the photo (wide photos get a short stage) instead of a fixed tall box.
        style={{ '--stage-h': `max(300px, min(70svh, calc((100vw - 1rem) / ${file ? ratio : 16 / 10} + 7rem)))` } as React.CSSProperties}
      >
        {image && <img src={backdrop(image) ?? image} alt="" aria-hidden className={`absolute inset-0 h-full w-full object-cover ${backdrop(image) ? 'opacity-70' : 'opacity-25 blur-xl'}`} />}
        <div ref={ref} className="absolute inset-x-2 top-16 bottom-11 flex items-center justify-center lg:inset-4">
          <motion.div
            // drags and swipes are caught over the whole picture, hotspots included
            ref={stage}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => { drag.current = null }}
            onClickCapture={(e) => { if (dragged.current) { e.stopPropagation(); e.preventDefault(); dragged.current = false } }}
            className="relative"
            style={{ width: size.w, height: size.h }}
            initial={{ scale: 1.15, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* hidden front image keeps the stage sized to the hotspot photo */}
            <img src={image} alt="" aria-hidden onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} className="hidden" />
            <div
              className={`absolute inset-0 overflow-hidden rounded-sm shadow-2xl shadow-black/80 [perspective:1400px] ${views.length > 1 ? 'cursor-grab touch-pan-y active:cursor-grabbing' : ''}`}
            >
              {/* zoom only ever scales up from 1, so the photo always covers the frame (no black edges) */}
              <motion.div className="absolute inset-0" animate={{ scale: zoom }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
                <AnimatePresence initial={false} custom={dir}>
                  <motion.img
                    key={shown}
                    // the front stays the full-size jpg (sharp under the hotspots); other angles use their WebP copies
                    {...(onFront ? { src: shown } : imgSet(shown, '(min-width: 1024px) 75vw, 100vw'))}
                    alt={`${b.name}, ${cur?.label ?? 'front'} view — ${AI_LABEL}`}
                    draggable={false}
                    custom={dir}
                    // a camera swing: sideways round the building, or up to the top view and back down
                    initial={{ opacity: 0, x: `${dir.x * 18}%`, y: `${dir.y * 14}%`, rotateY: dir.x * -14, rotateX: dir.y * 10, scale: 1.08 }}
                    animate={{ opacity: 1, x: '0%', y: '0%', rotateY: 0, rotateX: 0, scale: 1 }}
                    exit={{ opacity: 0, x: `${dir.x * -18}%`, y: `${dir.y * -14}%`, rotateY: dir.x * 14, rotateX: dir.y * -10, scale: 1.08 }}
                    transition={{ duration: SWING_MS / 1000 + 0.05, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 h-full w-full object-cover select-none"
                  />
                </AnimatePresence>
              </motion.div>
            </div>
            {onFront && zoom === 1 && spots.length > 0 && (
              // hotspots belong to the front photo: they fade in once the camera has landed on it
              <motion.svg
                key={`spots-${at}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.45, duration: 0.5 }}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full"
              >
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
              </motion.svg>
            )}
            {views.length > 1 && (
              <>
                {/* big orbit arrows at the picture's edges */}
                {(ring.length > 1 || at === 'top') && ([[-1, ChevronLeft, 'Turn left'], [1, ChevronRight, 'Turn right']] as const).map(([s, Icon, label]) => (
                  <button
                    key={s}
                    onClick={() => paced(() => turn(s))}
                    aria-label={label}
                    title={`${label} (${s < 0 ? 'A' : 'D'})`}
                    className={`absolute top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 place-items-center sm:h-12 sm:w-12 rounded-full border border-white/20 bg-black/50 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-gold hover:text-gold ${s < 0 ? 'left-2 sm:left-3' : 'right-2 sm:right-3'}`}
                  >
                    <Icon className="h-5 w-5 sm:h-[26px] sm:w-[26px]" />
                  </button>
                ))}
                {/* compass: where the camera stands round the building, and the top view in the middle */}
                <svg viewBox="-30 -30 60 60" className="absolute top-2 right-2 z-10 h-11 w-11 drop-shadow-lg sm:top-3 sm:right-3 sm:h-16 sm:w-16" aria-label={`Viewing: ${cur?.label}`}>
                  <circle r={27} fill="rgba(0,0,0,0.55)" stroke="rgba(255,255,255,0.18)" />
                  <circle r={19} fill="none" stroke="rgba(255,255,255,0.12)" strokeDasharray="2 3" />
                  {ring.map((v) => {
                    const t = (COMPASS[v.key] * Math.PI) / 180, on = v.key === at
                    return (
                      <circle key={v.key} cx={19 * Math.sin(t)} cy={-19 * Math.cos(t)} r={on ? 4.5 : 3} onClick={() => jump(v.key)}
                        className="cursor-pointer transition-all duration-300" fill={on ? '#d9b26f' : 'rgba(255,255,255,0.55)'}>
                        <title>{v.label}</title>
                      </circle>
                    )
                  })}
                  <rect x={-6} y={-6} width={12} height={12} rx={2} onClick={() => hasTop && jump('top')}
                    className={hasTop ? 'cursor-pointer' : ''} fill={at === 'top' ? '#d9b26f' : 'rgba(255,255,255,0.22)'}
                    stroke={hasTop ? 'rgba(255,255,255,0.5)' : 'none'}>
                    <title>{hasTop ? 'Top' : 'Building'}</title>
                  </rect>
                </svg>
                <div className="absolute inset-x-0 top-full z-10 mt-1.5 flex flex-col items-center gap-1.5 lg:top-auto lg:bottom-12 lg:mt-0">
                  <div className="flex gap-1 rounded-full border border-white/10 bg-black/60 p-1 backdrop-blur-md">
                    {views.map((v) => (
                      <button
                        key={v.key}
                        onClick={() => jump(v.key)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition sm:px-3 sm:py-1.5 sm:text-xs ${v.key === at ? 'bg-gold text-ink' : 'text-zinc-300 hover:text-white'}`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                  <span className="hidden rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] text-zinc-400 backdrop-blur sm:inline">
                    A / D or drag to walk round{hasTop ? ' · W / S up and down' : ' · W / S zoom'}
                  </span>
                </div>
              </>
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
      <aside className="flex flex-col border-l border-white/5 bg-ink lg:w-[26rem]">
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
                <div className="flex gap-2">
                  <Link to={`/home3d/${activeUnit.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-gold/60 px-3 py-2 text-xs font-semibold text-gold transition hover:bg-gold/10">
                    <Box size={13} /> 3D walk
                  </Link>
                  <button onClick={() => open(activeUnit)} className="inline-flex items-center gap-1.5 rounded-full bg-gold px-4 py-2 text-xs font-semibold text-ink transition hover:bg-[#e6c487]">
                    Enter <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <PlanTypes units={b.units} />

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

/** One entry per home type in the building: its measured floor plan and the 3D walk-through built from it. */
function PlanTypes({ units }: { units: Unit[] }) {
  const types = [...new Map(units.map((u) => [`${u.bedrooms}-${u.area_sqft}`, u])).values()].sort((a, b) => a.area_sqft - b.area_sqft)
  return (
    <div className="border-b border-white/5 p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.2em] text-gold uppercase"><LayoutGrid size={13} /> Floor plans &amp; 3D walk-through</p>
      <div className="mt-2.5 grid gap-1.5">
        {types.map((u) => (
          <Link key={u.id} to={`/home3d/${u.id}`} className="group flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 transition hover:border-gold/50">
            <span className="text-xs text-zinc-200"><span className="font-semibold text-white">{bedsLabel(u.bedrooms)}</span> · {u.area_sqft.toLocaleString()} sqft{u.floors && u.floors > 1 ? ` · ${u.floors} storeys` : ''}</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold">Plan &amp; 3D <ArrowRight size={12} className="transition group-hover:translate-x-0.5" /></span>
          </Link>
        ))}
      </div>
    </div>
  )
}
