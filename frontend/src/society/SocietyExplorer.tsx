import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { fetchSociety, type BuildingSummary, type Society } from '../lib/society'
import type { SceneMeta } from './AerialScene'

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
}: {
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
  const onReady = () => {
    const wait = Math.max(0, 900 - (Date.now() - switchedAt.current))
    window.setTimeout(() => setPoster(null), wait)
  }

  const switchTo = (i: number) => {
    if (!views || i === viewIdx) return
    setViewIdx(i)
    setHovered(null)
    setPoster(views[i].source) // fade the next photo in over the current view…
    switchedAt.current = Date.now()
    window.setTimeout(() => setShown(i), 650) // …swap the 3D view underneath; onReady reveals it.
  }

  useEffect(() => {
    if (hovered) lastHover.current = Date.now()
  }, [hovered])
  useEffect(() => {
    if (!autoCycle || !views) return
    const t = window.setInterval(() => {
      if (Date.now() - lastHover.current < 8000 || leaving) return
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

  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      {meta && society && (
        <Suspense fallback={null}>
          <AerialScene meta={meta} intro={shown === 0 && viewIdx === 0} buildings={buildings} hovered={hovered} setHovered={setHovered} onEnter={onEnter} allowWheel={allowWheel} idleSway={idleSway} onReady={onReady} />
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
      {children}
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

export function enterBuilding(id: string) {
  window.dispatchEvent(new CustomEvent('society:enter', { detail: id }))
}
