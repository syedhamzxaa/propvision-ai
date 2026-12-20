import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { fetchSociety, type BuildingSummary, type Society } from '../lib/society'
import type { SceneControl, SceneMeta } from './AerialScene'
import { Pause, Play, Route, X } from 'lucide-react'
import { formatPKR } from '../lib/api'

const AerialScene = lazy(() => import('./AerialScene'))

let metaCache: Promise<SceneMeta[]> | null = null

/** Phones, small screens, low-memory devices and slow connections get the lighter photo set. */
export function lightPhotos() {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } }
  const c = nav.connection
  return (
    window.innerWidth * Math.min(window.devicePixelRatio || 1, 2) <= 1700 ||
    (nav.deviceMemory ?? 8) <= 4 ||
    !!c?.saveData ||
    /(^|-)(2g|3g)$/.test(c?.effectiveType ?? '')
  )
}

/** The web-sized WebP of a society photo (2560 px, or 1600 px for light devices). */
export function webPhoto(jpg: string, light = lightPhotos()) {
  return jpg.replace(/(-hd)?\.jpg$/, light ? '-1600.webp' : '.webp')
}

/** All camera angles; the first one is the main aerial view. */
export function fetchSceneViews(): Promise<SceneMeta[]> {
  metaCache ??= fetch('/generated/society/buildings.json')
    .then((r) => r.json())
    .then((j: { views: SceneMeta[] }) => j.views.map((v) => ({ ...v, image: webPhoto(v.image), source: webPhoto(v.source, true) })))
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
  const [poster, setPoster] = useState<string | null>('/generated/society/aerial-1600.webp')
  const [leaving, setLeaving] = useState(false)
  const navigate = useNavigate()
  const lastHover = useRef(0)

  useEffect(() => {
    if (society) onData?.(society)
  }, [society, onData])

  // The poster (a plain photo) covers the canvas until the 3D view has drawn its first frame.
  const switchedAt = useRef(0)
  const lastWalk = useRef(0)

  /*
   * Changing angle is a camera move between two live 3D views: the next angle mounts on top (hidden),
   * and once it has drawn, it swings in from the side while the current one swings away the other way;
   * the two crossfade mid-motion, so the depth parallax carries the eye across.
   */
  type Layer = { key: number; idx: number; dir: number; on: boolean }
  const [layers, setLayers] = useState<Layer[]>([{ key: 0, idx: 0, dir: 0, on: true }])
  const layerCtl = useRef(new Map<number, React.MutableRefObject<SceneControl | null>>([[0, { current: null }]]))
  const activeKey = useRef(0)
  const nextKey = useRef(1)
  const revealed = useRef(new Set<number>())
  const control = useMemo(
    () => ({ get current() { return layerCtl.current.get(activeKey.current)?.current ?? null }, set current(_v: SceneControl | null) {} }),
    [],
  ) as React.MutableRefObject<SceneControl | null>

  const reveal = (key: number, dir: number) => {
    if (key === 0) {
      const wait = Math.max(0, 900 - (Date.now() - switchedAt.current))
      window.setTimeout(() => setPoster(null), wait)
      return
    }
    if (revealed.current.has(key) || !layerCtl.current.has(key)) return
    revealed.current.add(key)
    setLayers((ls) => ls.map((l) => (l.key === key ? { ...l, on: true } : l)))
    for (const [k, c] of layerCtl.current) if (k !== key) c.current?.swingOut(dir)
    window.setTimeout(() => {
      setLayers((ls) => ls.filter((l) => l.key >= key || l.key === activeKey.current))
      for (const k of [...layerCtl.current.keys()]) if (k < key && k !== activeKey.current) layerCtl.current.delete(k)
    }, 900)
  }

  const switchTo = (i: number, dir?: number) => {
    if (!views || i === viewIdx) return
    const n = views.length
    const d = dir ?? (((i - viewIdx + n) % n) <= n / 2 ? 1 : -1)
    const key = nextKey.current++
    const prev = activeKey.current
    layerCtl.current.set(key, { current: null })
    activeKey.current = key
    setLayers((ls) => [...ls.filter((l) => l.key === prev), { key, idx: i, dir: d, on: false }])
    setViewIdx(i)
    setHovered(null)
    switchedAt.current = Date.now()
    window.setTimeout(() => reveal(key, d), 4000) // never leave the next angle hidden
  }
  // Once the first view is on screen, fetch the other angles one at a time in the background,
  // so a glide never waits on the network but the first paint never competes with them.
  useEffect(() => {
    if (!views) return
    let stop = false
    const t = window.setTimeout(async () => {
      for (const v of views.slice(1)) {
        if (stop) return
        await Promise.all([v.image, v.depth].map((src) => new Promise((done) => { const im = new Image(); im.onload = im.onerror = done; im.src = src })))
      }
    }, poster ? 4000 : 2500)
    return () => { stop = true; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    <div ref={box} className={`dark-scope relative overflow-hidden bg-black ${className}`}>
      {views && society && layers.map((l) => (
        <div key={l.key} className="absolute inset-0 transition-opacity ease-in-out"
          style={{ opacity: l.on ? 1 : 0, transitionDuration: '700ms', pointerEvents: l.key === activeKey.current ? 'auto' : 'none' }}>
          <Suspense fallback={null}>
            <AerialScene meta={views[l.idx]} intro={l.key === 0 && l.idx === 0} enterFrom={l.key === 0 ? 0 : l.dir} buildings={buildings}
              hovered={l.key === activeKey.current ? hovered : null} setHovered={setHovered} onEnter={onEnter} allowWheel={allowWheel} idleSway={idleSway}
              onReady={() => reveal(l.key, l.dir)} control={layerCtl.current.get(l.key)} onEdge={orbit ? (d) => { stopTour(); walk(d) } : undefined} onSwipe={(d) => { stopTour(); walk(d) }} />
          </Suspense>
        </div>
      ))}
      <AnimatePresence>
        {poster && (
          <motion.img
            key="poster"
            src={poster}
            alt="Noor Vista Enclave — AI-generated visualisation of a fictional society"
            className="pointer-events-none absolute inset-0 h-full w-full scale-[1.05] object-cover"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65 }}
          />
        )}
      </AnimatePresence>
      <div className={`transition-opacity duration-500 ${touring ? 'pointer-events-none opacity-0' : ''}`}>{children}</div>
      {orbit && views && (
        <>
          <Compass views={views} current={viewIdx} onPick={(i) => { stopTour(); switchTo(i) }} />
          {!touring ? (
            <button
              onClick={startTour}
              className="absolute top-3 right-3 z-20 inline-flex items-center gap-2 rounded-full border border-gold/60 bg-black/55 px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm font-semibold text-white backdrop-blur-md transition hover:bg-gold hover:text-ink sm:top-24 sm:right-6"
            >
              <Route size={16} /> Take the tour
            </button>
          ) : (
            <div className="absolute top-3 right-3 z-20 flex gap-2 sm:top-24 sm:right-6">
              <button onClick={() => setPaused((p) => !p)} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur-md hover:border-gold sm:gap-2 sm:px-4 sm:py-2 sm:text-sm">
                {paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}
              </button>
              <button onClick={() => { stopTour(); setHovered(null) }} aria-label="Exit tour" className="inline-flex items-center rounded-full border border-white/20 bg-black/60 px-2 py-1.5 text-white backdrop-blur-md hover:border-gold sm:px-3 sm:py-2">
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
                className="pointer-events-none absolute bottom-2 left-2 z-20 max-w-[70%] rounded-lg border border-white/10 bg-black/60 px-2.5 py-1.5 backdrop-blur-md sm:right-auto sm:bottom-16 sm:left-8 sm:max-w-sm sm:rounded-2xl sm:p-5"
              >
                <p className="text-[9px] font-semibold tracking-[0.2em] text-gold uppercase sm:text-[10px] sm:tracking-[0.3em]">Tour · {step + 1}/{tourSteps.length}</p>
                <p className="font-display truncate text-base leading-tight text-white sm:mt-2 sm:text-3xl">{stopNow.title}</p>
                <p className="mt-1 hidden text-sm text-zinc-300 sm:block">{stopNow.text}</p>
                {stopNow.building && <p className="mt-2 hidden text-xs text-gold sm:block">Click the building to step inside</p>}
                <div className="mt-1.5 h-0.5 overflow-hidden rounded bg-white/10 sm:mt-3">
                  <motion.div key={`${step}-${paused}`} className="h-full bg-gold" initial={{ width: '0%' }} animate={{ width: paused ? undefined : '100%' }} transition={{ duration: 4.6, ease: 'linear' }} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
      {showViews && !touring && views && views.length > 1 && (
        <div className="absolute bottom-2 left-1/2 z-20 flex max-w-[calc(100%-1rem)] -translate-x-1/2 gap-1 overflow-x-auto rounded-full border border-white/10 bg-black/55 p-1 backdrop-blur-md [scrollbar-width:none] md:bottom-24 lg:bottom-16">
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
    <div className="absolute right-4 bottom-32 z-20 hidden items-end gap-3 sm:flex lg:right-6 lg:bottom-32">
      <svg viewBox="0 0 112 112" className="h-28 w-28 drop-shadow-lg">
        <defs>
          <clipPath id="mp"><circle cx="56" cy="56" r="34" /></clipPath>
        </defs>
        <circle cx="56" cy="56" r="52" className="fill-black/60 stroke-white/15" />
        <image href="/generated/society/view-top-thumb.webp" x="22" y="22" width="68" height="68" preserveAspectRatio="xMidYMid slice" clipPath="url(#mp)" opacity="0.85" />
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
