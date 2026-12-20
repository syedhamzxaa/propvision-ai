import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { fetchSociety, type BuildingSummary, type Society } from '../lib/society'
import type { SceneControl, SceneMeta } from './AerialScene'
import { Pause, Play, Route, X } from 'lucide-react'
import { formatPKR } from '../lib/api'

const AerialScene = lazy(() => import('./AerialScene'))

let metaCache: Promise<SceneMeta[]> | null = null
/** All camera angles; the first one is the main aerial view. */
export function fetchSceneViews(): Promise<SceneMeta[]> {
  metaCache ??= fetch('/generated/society/buildings.json')
    .then((r) => r.json())
    .then((j: { views: SceneMeta[] }) => j.views)
  return metaCache
}

export function useSociety() {
  const [society, setSociety] = useState<Society | null>(null)
  const [views, setViews] = useState<SceneMeta[] | null>(null)
  useEffect(() => {
    let live = true
    Promise.all([fetchSociety(), fetchSceneViews()])
      .then(([s, v]) => {
        if (!live) return
        setSociety(s)
        setViews(v)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return { society, views }
}

/**
 * The interactive photoreal society. Angles switch with a crossfade; clicking a building
 * pushes the camera in, fades to black and opens that building.
 */
export default function SocietyExplorer({
  hovered,
  setHovered,
  allowWheel = true,
  idleSway = false,
  autoCycle = false,
  showViews = true,
  className = '',
  children,
  onData,
  orbit = false,
}: {
  /** Home hero: walk round the angles (A/D, drag past the edge, two-finger swipe), W/S zoom, guided tour, compass. */
  orbit?: boolean
  hovered: string | null
  setHovered: (id: string | null) => void
  allowWheel?: boolean
  idleSway?: boolean
  autoCycle?: boolean
  showViews?: boolean
  className?: string
  children?: ReactNode
  onData?: (s: Society) => void
}) {
  const { society, views } = useSociety()
  const [viewIdx, setViewIdx] = useState(0)
  const [shown, setShown] = useState(0) // the view the canvas renders (changes mid-crossfade)
  const [poster, setPoster] = useState<string | null>('/generated/society/aerial.jpg')
  const [leaving, setLeaving] = useState(false)
  const navigate = useNavigate()
  const lastHover = useRef(0)

  useEffect(() => {
    if (society) onData?.(society)
  }, [society, onData])

  // The poster (a plain photo) covers the canvas until the 3D view has drawn its first frame.
  const switchedAt = useRef(0)
  // A glide between angles: the frame on screen slides away while the next angle slides in, like the
  // camera moving round the society; the 3D view of the new angle is mounted underneath and revealed once drawn.
  const [glide, setGlide] = useState<{ id: number; from: string | null; to: string; dir: number } | null>(null)
  const glideId = useRef(0)
  const onReady = () => {
    const wait = Math.max(0, (glide ? 1150 : 900) - (Date.now() - switchedAt.current))
    const id = glideId.current
    window.setTimeout(() => {
      setPoster(null)
      setGlide((g) => (g && g.id === id ? null : g))
    }, wait)
  }

  const control = useRef<SceneControl | null>(null)
  const lastWalk = useRef(0)
  const switchTo = (i: number, dir?: number) => {
    if (!views || i === viewIdx) return
    const n = views.length
    const d = dir ?? (((i - viewIdx + n) % n) <= n / 2 ? 1 : -1)
    const from = control.current?.snapshot() ?? null
    setViewIdx(i)
    setHovered(null)
    glideId.current += 1
    setGlide({ id: glideId.current, from, to: views[i].source, dir: d })
    switchedAt.current = Date.now()
    window.setTimeout(() => setShown(i), 80) // mount the new 3D view under the glide; onReady reveals it
    const id = glideId.current
    window.setTimeout(() => setGlide((g) => (g && g.id === id ? null : g)), 5000) // never leave a glide stuck
  }
  // Preload every angle's photo and depth map, so a glide never waits on the network.
  useEffect(() => {
    if (!views) return
    const t = window.setTimeout(() => views.forEach((v) => { new Image().src = v.source; new Image().src = v.depth }), 1500)
    return () => clearTimeout(t)
  }, [views])

  useEffect(() => {
    if (hovered) lastHover.current = Date.now()
  }, [hovered])
  useEffect(() => {
    if (!autoCycle || !views) return
    const t = window.setInterval(() => {
      if (Date.now() - lastHover.current < 8000 || Date.now() - lastWalk.current < 15000 || leaving || touring) return
      switchTo((viewIdx + 1) % views.length)
    }, 11000)
    return () => clearInterval(t)
  })

  const onEnter = (id: string) => {
    setLeaving(true)
    window.setTimeout(() => navigate(`/society/${id}`), 450)
  }
  const buildings: BuildingSummary[] = society?.buildings ?? []
  const meta = views?.[shown]

  /* ---------- walking round the society (orbit) ---------- */
  const walking = useRef(false)
  const walk = useCallback((dir: number) => {
    if (!views || walking.current || leaving) return
    walking.current = true
    lastWalk.current = Date.now()
    switchTo((viewIdx + dir + views.length) % views.length, dir)
    window.setTimeout(() => { walking.current = false }, 1100)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [views, viewIdx, leaving])

  const box = useRef<HTMLDivElement>(null)
  const visible = useRef(true)
  useEffect(() => {
    if (!orbit || !box.current) return
    const io = new IntersectionObserver(([e]) => { visible.current = e.intersectionRatio > 0.5 }, { threshold: [0, 0.5, 1] })
    io.observe(box.current)
    return () => io.disconnect()
  }, [orbit])
  useEffect(() => {
    if (!orbit) return
    const key = (e: KeyboardEvent) => {
      if (!visible.current || e.metaKey || e.ctrlKey || (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) return
      if (e.code === 'KeyD' || e.code === 'ArrowRight') { e.preventDefault(); stopTour(); walk(1) }
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') { e.preventDefault(); stopTour(); walk(-1) }
      if (e.code === 'KeyW') { control.current?.zoomBy(1.15); lastWalk.current = Date.now() }
      if (e.code === 'KeyS') { control.current?.zoomBy(1 / 1.15); lastWalk.current = Date.now() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const swipe = useRef({ acc: 0, until: 0, release: 0 })
  useEffect(() => {
    const el = box.current
    if (!orbit || !el) return
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) { e.preventDefault(); control.current?.zoomBy(Math.exp(-e.deltaY * 0.01)); return } // pinch on a touchpad
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return // vertical: let the page scroll
      e.preventDefault()
      const sw = swipe.current
      const now = performance.now()
      if (now < sw.until) return // ignore the touchpad's momentum tail after a glide
      sw.acc += e.deltaX
      clearTimeout(sw.release)
      if (Math.abs(sw.acc) > 140) { stopTour(); walk(sw.acc > 0 ? 1 : -1); sw.acc = 0; sw.until = now + 1100; return }
      control.current?.peek(sw.acc / 140) // the view follows the fingers…
      sw.release = window.setTimeout(() => { sw.acc = 0; control.current?.peek(0) }, 180) // …and springs back if let go early
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  /* ---------- guided tour ---------- */
  const [touring, setTouring] = useState(false)
  const [paused, setPaused] = useState(false)
  const [step, setStep] = useState(0)
  const tourSteps = useMemo(() => {
    if (!views) return []
    const b = (id: string) => buildings.find((x) => x.id === id)
    const at = (id: string) => Math.max(0, views.findIndex((v) => v.id === id))
    const home = (id: string, view: string) => {
      const x = b(id)
      return x ? { view: at(view), building: id, zoom: 1.32, title: x.name, text: `${x.available_units} available · from ${formatPKR(x.price_from)}` } : null
    }
    return [
      { view: at('aerial'), building: null, zoom: 1.12, title: 'Noor Vista Enclave', text: 'Nine buildings round a central park, below the Margalla Hills' },
      { view: at('gate'), building: null, zoom: 1.2, title: 'Main gate', text: 'Gated entry with 24/7 security' },
      home('crest', 'gate'),
      { view: at('east'), building: null, zoom: 1.18, title: 'Central park & lake', text: 'Jogging and cycling paths, kids’ play areas' },
      home('pinewood', 'east'),
      home('terracotta', 'east'),
      home('hillview', 'north'),
      home('manor', 'north'),
      home('garden-east', 'top'),
      { view: at('top'), building: null, zoom: 1.05, title: 'Pick your home', text: 'Click any building to step inside' },
    ].filter(Boolean) as { view: number; building: string | null; zoom: number; title: string; text: string }[]
  }, [views, buildings])
  const stopTour = () => {
    setTouring(false)
    setPaused(false)
    control.current?.hold(false)
  }
  const startTour = () => {
    setStep(0)
    setPaused(false)
    setTouring(true)
    lastWalk.current = Date.now()
  }
  // run the current stop: change angle if needed, then slowly frame the building and light it up
  useEffect(() => {
    if (!touring || paused) return
    const st = tourSteps[step]
    if (!st) return
    control.current?.hold(true)
    const needSwitch = st.view !== viewIdx
    if (needSwitch) switchTo(st.view)
    const t1 = window.setTimeout(() => {
      control.current?.hold(true)
      control.current?.frame(st.building, st.zoom)
      setHovered(st.building)
    }, needSwitch ? 1300 : 200)
    const t2 = window.setTimeout(() => {
      if (step + 1 < tourSteps.length) setStep(step + 1)
      else { stopTour(); setHovered(null) }
    }, needSwitch ? 5600 : 4300)
    return () => { clearTimeout(t1); clearTimeout(t2) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touring, paused, step, tourSteps])
  const stopNow = tourSteps[step]

  return (
    <div ref={box} className={`relative overflow-hidden bg-black ${className}`}>
      {meta && society && (
        <Suspense fallback={null}>
          <AerialScene meta={meta} intro={shown === 0 && viewIdx === 0} buildings={buildings} hovered={hovered} setHovered={setHovered} onEnter={onEnter} allowWheel={allowWheel} idleSway={idleSway} onReady={onReady} control={control} onEdge={orbit ? (d) => { stopTour(); walk(d) } : undefined} />
        </Suspense>
      )}
      <AnimatePresence>
        {(poster || !meta) && (
          <motion.img
            key={poster ?? 'initial'}
            src={poster ?? '/generated/society/aerial.jpg'}
            alt="Noor Vista Enclave — AI-generated visualisation of a fictional society"
            className="pointer-events-none absolute inset-0 h-full w-full scale-[1.05] object-cover"
            initial={{ opacity: viewIdx === 0 && shown === 0 ? 1 : 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65 }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {glide && (
          <motion.div key={glide.id} className="pointer-events-none absolute inset-0 overflow-hidden bg-black" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7, ease: 'easeInOut' }}>
            <motion.img src={glide.to} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ willChange: 'transform, opacity' }}
              initial={{ opacity: 0, x: `${glide.dir * 12}%`, scale: 1.3 }} animate={{ opacity: 1, x: '0%', scale: 1.05 }}
              transition={{ duration: 1.05, ease: [0.4, 0, 0.2, 1] }} />
            {glide.from && (
              <motion.img src={glide.from} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ willChange: 'transform, opacity' }}
                initial={{ opacity: 1, x: '0%', scale: 1 }} animate={{ opacity: 0, x: `${-glide.dir * 12}%`, scale: 1.3 }}
                transition={{ x: { duration: 1.05, ease: [0.4, 0, 0.2, 1] }, scale: { duration: 1.05, ease: [0.4, 0, 0.2, 1] }, opacity: { duration: 0.85, ease: 'easeInOut' } }} />
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <div className={`transition-opacity duration-500 ${touring ? 'pointer-events-none opacity-0' : ''}`}>{children}</div>
      {orbit && views && (
        <>
          <Compass views={views} current={viewIdx} onPick={(i) => { stopTour(); switchTo(i) }} />
          {!touring ? (
            <button
              onClick={startTour}
              className="absolute top-20 right-4 z-20 inline-flex items-center gap-2 rounded-full border border-gold/60 bg-black/55 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-gold hover:text-ink sm:top-24 sm:right-6"
            >
              <Route size={16} /> Take the tour
            </button>
          ) : (
            <div className="absolute top-20 right-4 z-20 flex gap-2 sm:top-24 sm:right-6">
              <button onClick={() => setPaused((p) => !p)} className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/60 px-4 py-2 text-sm text-white backdrop-blur-md hover:border-gold">
                {paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}
              </button>
              <button onClick={() => { stopTour(); setHovered(null) }} aria-label="Exit tour" className="inline-flex items-center rounded-full border border-white/20 bg-black/60 px-3 py-2 text-white backdrop-blur-md hover:border-gold">
                <X size={16} />
              </button>
            </div>
          )}
          <AnimatePresence mode="wait">
            {touring && stopNow && (
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.6 }}
                className="pointer-events-none absolute bottom-24 left-4 z-20 max-w-sm rounded-2xl border border-white/10 bg-black/65 p-5 backdrop-blur-md sm:bottom-16 sm:left-8"
              >
                <p className="text-[10px] font-semibold tracking-[0.3em] text-gold uppercase">Society tour · {step + 1}/{tourSteps.length}</p>
                <p className="font-display mt-2 text-3xl leading-tight text-white">{stopNow.title}</p>
                <p className="mt-1 text-sm text-zinc-300">{stopNow.text}</p>
                {stopNow.building && <p className="mt-2 text-xs text-gold">Click the building to step inside</p>}
                <div className="mt-3 h-0.5 overflow-hidden rounded bg-white/10">
                  <motion.div key={`${step}-${paused}`} className="h-full bg-gold" initial={{ width: '0%' }} animate={{ width: paused ? undefined : '100%' }} transition={{ duration: 4.6, ease: 'linear' }} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
      {showViews && views && views.length > 1 && (
        <div className="absolute bottom-24 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 gap-1 overflow-x-auto rounded-full border border-white/10 bg-black/55 p-1 backdrop-blur-md [scrollbar-width:none] sm:bottom-16 lg:bottom-16">
          {views.map((v, i) => (
            <button
              key={v.id}
              onClick={() => switchTo(i)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs whitespace-nowrap transition ${i === viewIdx ? 'bg-gold text-ink' : 'text-zinc-300 hover:text-white'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}
      <AnimatePresence>
        {leaving && (
          <motion.div className="absolute inset-0 z-40 bg-black" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.45 }} />
        )}
      </AnimatePresence>
    </div>
  )
}

/** Where the camera is: a compass with the society's masterplan and the current angle marked. */
const BEARING: Record<string, number | null> = { aerial: 210, gate: 180, east: 90, north: 0, top: null }
function Compass({ views, current, onPick }: { views: SceneMeta[]; current: number; onPick: (i: number) => void }) {
  const v = views[current]
  const bearing = BEARING[v?.id] ?? null
  const R = 44
  const pos = (b: number) => [56 + Math.sin((b * Math.PI) / 180) * R, 56 - Math.cos((b * Math.PI) / 180) * R]
  return (
    <div className="absolute right-4 bottom-24 z-20 hidden items-end gap-3 sm:flex lg:right-6 lg:bottom-16">
      <svg viewBox="0 0 112 112" className="h-28 w-28 drop-shadow-lg">
        <defs>
          <clipPath id="mp"><circle cx="56" cy="56" r="34" /></clipPath>
        </defs>
        <circle cx="56" cy="56" r="52" className="fill-black/60 stroke-white/15" />
        <image href="/generated/society/view-top.jpg" x="22" y="22" width="68" height="68" preserveAspectRatio="xMidYMid slice" clipPath="url(#mp)" opacity="0.85" />
        <circle cx="56" cy="56" r="34" fill="none" className="stroke-white/25" />
        {['N', 'E', 'S', 'W'].map((d, i) => {
          const [x, y] = pos(i * 90)
          return <text key={d} x={x} y={y + 3} textAnchor="middle" className={`text-[9px] font-semibold ${d === 'N' ? 'fill-gold' : 'fill-zinc-400'}`}>{d}</text>
        })}
        {views.map((vw, i) => {
          const b = BEARING[vw.id]
          const [x, y] = b === null || b === undefined ? [56, 56] : pos(b)
          return (
            <circle key={vw.id} cx={b === null ? 56 : (x + 56) / 2 + (x - 56) * 0.32} cy={b === null ? 56 : (y + 56) / 2 + (y - 56) * 0.32} r={i === current ? 5 : 3.2}
              onClick={() => onPick(i)} className={`cursor-pointer transition-all ${i === current ? 'fill-gold' : 'fill-white/60 hover:fill-white'}`}>
              <title>{vw.label}</title>
            </circle>
          )
        })}
        {bearing !== null && (() => {
          const [x, y] = pos(bearing)
          const cx = (x + 56) / 2 + (x - 56) * 0.32
          const cy = (y + 56) / 2 + (y - 56) * 0.32
          const a = Math.atan2(56 - cy, 56 - cx)
          return <path d={`M${cx},${cy} L${cx + Math.cos(a - 0.45) * 22},${cy + Math.sin(a - 0.45) * 22} L${cx + Math.cos(a + 0.45) * 22},${cy + Math.sin(a + 0.45) * 22} Z`} className="fill-gold/25 stroke-gold/60" strokeWidth={0.8} />
        })()}
      </svg>
      <div className="mb-2 rounded-xl border border-white/10 bg-black/55 px-3 py-2 text-xs text-zinc-300 backdrop-blur-md">
        <p className="font-semibold text-white">{v?.label}</p>
        <p className="mt-0.5 text-[10px] text-zinc-500">A / D or swipe to walk round · W / S zoom</p>
      </div>
    </div>
  )
}

export function enterBuilding(id: string) {
  window.dispatchEvent(new CustomEvent('society:enter', { detail: id }))
}
