import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BedDouble, Box, Camera, ChevronDown, ChevronUp, Expand, Footprints, Info, Keyboard, Map, Maximize, Minimize, MousePointer2, X,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { SampleBadge } from '../components/ui'
import { fetchProperty, formatPKR } from '../lib/api'
import { useAsync } from '../lib/useAsync'
import type { Property } from '../lib/api'
import { loadTourConfig, type PanoNode, type TourConfig } from '../tour/config'
import { allColliders, buildWalls } from '../tour/geometry'
import Minimap from '../tour/Minimap'
import type { PlayerState } from '../tour/Player'
import TourScene from '../tour/TourScene'
import PhotoTour from '../tour/PhotoTour'

type Phase = 'loading' | 'intro' | 'playing' | 'paused' | 'error'

function LoadingScreen({ text }: { text: string }) {
  return (
    <div className="dark-scope fixed inset-0 z-[60] grid place-items-center bg-ink text-zinc-300">
      <div className="flex flex-col items-center gap-4">
        <span className="h-10 w-10 animate-spin rounded-full border-2 border-zinc-700 border-t-gold" />
        {text}
      </div>
    </div>
  )
}

/** The owner wants real photo tours only, so the drawn 3D model is hidden when real photos exist. */
const SHOW_MODEL_TOGGLE = false

export default function Tour() {
  const { id = '' } = useParams()
  const { data: property } = useAsync(() => fetchProperty(id), [id])
  const { data: config } = useAsync(() => loadTourConfig(id), [id])
  if (!config) return <LoadingScreen text="Preparing the tour…" />
  return <TourView key={id} id={id} config={config} property={property ?? null} />
}

function TourView({ id, config, property }: { id: string; config: TourConfig; property: Property | null }) {
  const walls = useMemo(() => buildWalls(config.plan), [config])
  const colliders = useMemo(() => allColliders(config.plan, walls), [config, walls])

  const state = useRef<PlayerState>({ ...config.plan.spawn, pitch: -0.05 })
  const container = useRef<HTMLDivElement>(null)
  const canvasEl = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const ready = useRef({ canvas: false, scene: false })
  const [mode, setMode] = useState<'photo' | 'walk'>(config.photoTour ? 'photo' : 'walk')
  const [pano, setPano] = useState<PanoNode | null>(null)
  const [room, setRoom] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(true)
  const [mapOpen, setMapOpen] = useState(true)
  const phaseRef = useRef(phase)
  // Tours are shared by several society units, so leaving goes back to where the visitor came from.
  const navigate = useNavigate()
  const exitTo = property ? `/property/${id}` : '/society'
  const exit = (e: React.MouseEvent) => {
    if ((window.history.state?.idx ?? 0) > 0) {
      e.preventDefault()
      navigate(-1)
    }
  }
  phaseRef.current = phase

  // Debug hook for automated checks in development.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __tour: unknown }).__tour = { state: state.current, colliders }
  }, [colliders])

  // Show the intro only once both the canvas and the scene source (model/splat) are ready.
  const maybeReady = useCallback(() => {
    if (!ready.current.canvas || !ready.current.scene) return
    // Wait two frames so the first render (texture uploads, shader compile) is done.
    requestAnimationFrame(() => requestAnimationFrame(() => setPhase((p) => (p === 'loading' ? 'intro' : p))))
  }, [])
  const onCanvas = useCallback((canvas: HTMLCanvasElement) => {
    canvasEl.current = canvas
    ready.current.canvas = true
    maybeReady()
  }, [maybeReady])
  const onLoaded = useCallback(() => {
    ready.current.scene = true
    maybeReady()
  }, [maybeReady])
  const onError = useCallback((message: string) => {
    setErrorMsg(message)
    setPhase('error')
  }, [])

  useEffect(() => {
    const onLock = () => {
      if (document.pointerLockElement === canvasEl.current) setPhase('playing')
      else if (phaseRef.current === 'playing') setPhase('paused')
    }
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('pointerlockchange', onLock)
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      document.removeEventListener('pointerlockchange', onLock)
      document.removeEventListener('fullscreenchange', onFs)
      if (document.pointerLockElement) document.exitPointerLock()
    }
  }, [])

  // Esc without pointer lock (drag-look mode) also pauses.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phaseRef.current === 'playing' && !document.pointerLockElement) setPhase('paused')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onPhotoLoaded = useCallback(() => {
    ready.current = { canvas: true, scene: true }
    maybeReady()
  }, [maybeReady])

  function switchMode(next: 'photo' | 'walk') {
    if (document.pointerLockElement) document.exitPointerLock()
    ready.current = { canvas: false, scene: false }
    canvasEl.current = null
    setRoom('')
    setPhase('loading')
    setMode(next)
  }

  async function start() {
    const canvas = canvasEl.current
    setPhase('playing')
    if (mode === 'photo') return
    try {
      await canvas?.requestPointerLock()
    } catch {
      // Pointer lock unavailable (some browsers/iframes): drag-to-look still works.
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await container.current?.requestFullscreen()
    } catch {
      /* fullscreen not allowed here */
    }
  }

  const label = mode === 'photo' && config.photoTour ? config.photoTour.label : config.label
  const roomName = mode === 'photo' ? pano?.name ?? '' : room
  const btn = 'inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/55 px-3.5 py-2 text-sm text-white backdrop-blur transition hover:bg-black/75'

  return (
    <div ref={container} className="dark-scope fixed inset-0 z-[60] bg-ink select-none">
      {mode === 'photo' && config.photoTour ? (
        <PhotoTour tour={config.photoTour} active={phase === 'playing'} onNode={setPano} onLoaded={onPhotoLoaded} onError={onError} />
      ) : (
        <TourScene
          config={config}
          walls={walls}
          colliders={colliders}
          active={phase === 'playing'}
          state={state}
          onRoom={setRoom}
          onCanvas={onCanvas}
          onLoaded={onLoaded}
          onError={onError}
        />
      )}

      {/* Crosshair */}
      {phase === 'playing' && mode === 'walk' && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow" />
      )}

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <Link to={exitTo} onClick={exit} className={btn}>
            <X size={16} /> Exit Tour
          </Link>
          <span className="max-w-[46vw] truncate rounded-xl border border-amber-400/40 bg-black/55 px-3 py-2 text-xs font-semibold tracking-wide text-amber-300 backdrop-blur" title={label}>
            {label}
          </span>
        </div>
        <AnimatePresence mode="wait">
          {roomName && (
            <motion.div
              key={roomName}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl border border-white/10 bg-black/55 px-4 py-2 text-sm font-medium text-white backdrop-blur"
              aria-live="polite"
            >
              {roomName}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="pointer-events-auto flex gap-2">
        {SHOW_MODEL_TOGGLE && config.photoTour && (
          <button onClick={() => switchMode(mode === 'photo' ? 'walk' : 'photo')} className={btn}>
            {mode === 'photo' ? <Footprints size={16} /> : <Camera size={16} />}
            <span className="hidden sm:inline">{mode === 'photo' ? 'Floor plan walk' : '360° photos'}</span>
          </button>
        )}
        <button onClick={toggleFullscreen} className={btn} aria-label="Toggle fullscreen">
          {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          <span className="hidden sm:inline">{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
        </button>
        </div>
      </div>

      {/* Property info panel */}
      <div className="absolute bottom-4 left-4 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-black/60 text-sm text-zinc-200 backdrop-blur">
        <button onClick={() => setInfoOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-left">
          <span className="flex items-center gap-2 font-medium text-white"><Info size={15} className="text-gold" /> Property info</span>
          {infoOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
        {infoOpen && (
          <div className="space-y-2 border-t border-white/10 px-4 py-3">
            {property ? (
              <>
                <div className="flex items-center gap-2"><SampleBadge /></div>
                <p className="font-semibold text-white">{property.name}</p>
                <p className="text-zinc-400">{property.location}, {property.city}</p>
                <p className="text-lg font-semibold text-gold">{formatPKR(property.price_pkr)}</p>
                <p className="flex gap-3 text-zinc-300">
                  <span className="flex items-center gap-1"><BedDouble size={14} /> {property.bedrooms} bed</span>
                  <span className="flex items-center gap-1"><Expand size={14} /> {property.area_sqft.toLocaleString()} sqft</span>
                </p>
              </>
            ) : (
              <p className="text-zinc-400">Loading listing…</p>
            )}
            <p className="text-xs leading-relaxed text-zinc-500">
              {mode === 'photo'
                ? 'Real reference photography (CC0) of a sample interior. It is not this property.'
                : config.source.kind === 'procedural'
                  ? 'This walkthrough is a SAMPLE 3-bedroom layout for demonstration. It is not a replica of this or any real property.'
                  : 'This walkthrough is a real 3D scan of a sample interior. It is not the listed property.'}
            </p>
            {mode === 'photo' ? pano?.credit && <CreditLine credit={pano.credit} prefix="Photo" /> : config.credit && <CreditLine credit={config.credit} />}
          </div>
        )}
      </div>

      {/* Minimap */}
      {mode === 'walk' && <div className="absolute right-4 bottom-4 rounded-2xl border border-white/10 bg-black/60 backdrop-blur">
        <button onClick={() => setMapOpen((o) => !o)} className="flex w-full items-center justify-between gap-6 px-4 py-2.5 text-sm text-white">
          <span className="flex items-center gap-2"><Map size={15} className="text-gold" /> Floor plan</span>
          {mapOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
        {mapOpen && (
          <div className="border-t border-white/10 p-2">
            <Minimap plan={config.plan} walls={walls.colliders} state={state} room={room} />
          </div>
        )}
      </div>}

      {/* Loading / intro / paused overlays */}
      <AnimatePresence>
        {phase !== 'playing' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 grid place-items-center bg-ink/75 p-5 backdrop-blur-sm"
          >
            {phase === 'loading' ? (
              <div className="flex flex-col items-center gap-4 text-zinc-300">
                <span className="h-10 w-10 animate-spin rounded-full border-2 border-zinc-700 border-t-gold" />
                {config.source.kind === 'procedural' ? 'Building the 3D apartment…' : 'Loading the 3D scan…'}
              </div>
            ) : phase === 'error' ? (
              <div className="w-full max-w-md rounded-3xl border border-line bg-panel p-7 text-center">
                <h1 className="text-xl font-semibold text-white">The 3D tour could not load</h1>
                <p className="mt-2 text-sm break-words text-zinc-400">{errorMsg}</p>
                <Link to={exitTo} onClick={exit} className="mt-5 inline-block rounded-xl bg-gold px-5 py-2.5 text-sm font-semibold text-ink">
                  Back
                </Link>
              </div>
            ) : (
              <div className="w-full max-w-md rounded-3xl border border-line bg-panel p-7 text-center shadow-2xl">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gold/10 text-gold"><Box size={26} /></span>
                <h1 className="mt-4 text-2xl font-semibold text-white">
                  {phase === 'paused' ? 'Tour paused' : mode === 'photo' ? '360° Photo Tour' : '3D Walkthrough'}
                </h1>
                <p className="mt-1 text-sm text-zinc-400">{property ? property.name : 'Sample apartment'}</p>
                <div className="mt-5 grid grid-cols-2 gap-3 text-left text-xs text-zinc-300">
                  <div className="rounded-xl border border-line bg-ink p-3">
                    <Keyboard size={16} className="mb-2 text-gold" />
                    {mode === 'photo' ? (
                      <><b className="text-white">W A S D</b> to walk inside the room (<b className="text-white">Shift</b> = faster). Walk into a <b className="text-white">floor ring</b> or click it to enter the next room. <b className="text-white">Backspace</b> goes back.</>
                    ) : (
                      <><b className="text-white">W A S D</b> or <b className="text-white">arrows</b> to walk. Hold <b className="text-white">Shift</b> to walk faster.</>
                    )}
                  </div>
                  <div className="rounded-xl border border-line bg-ink p-3">
                    <MousePointer2 size={16} className="mb-2 text-gold" />
                    {mode === 'photo' ? (
                      <><b className="text-white">Drag</b> the mouse or use <b className="text-white">← →</b> to look around. Scroll to zoom.</>
                    ) : (
                      <><b className="text-white">Move the mouse</b> to look around. Press <b className="text-white">Esc</b> to pause.</>
                    )}
                  </div>
                </div>
                <button
                  onClick={start}
                  className="mt-6 w-full rounded-xl bg-gold px-5 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6c487]"
                >
                  {phase === 'paused' ? 'Click to resume' : 'Click to start the tour'}
                </button>
                <Link to={exitTo} onClick={exit} className="mt-3 inline-block text-sm text-zinc-400 hover:text-white">
                  Back
                </Link>
                <p className="mt-4 text-[11px] text-zinc-500">{label}</p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function CreditLine({ credit, prefix = 'Scan' }: { credit: NonNullable<TourConfig['credit']>; prefix?: string }) {
  return (
    <p className="text-[11px] leading-relaxed text-zinc-500">
      {prefix}: <a href={credit.sourceUrl} target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">{credit.title}</a>{' '}
      by {credit.author},{' '}
      {credit.licenceUrl ? (
        <a href={credit.licenceUrl} target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">{credit.licence}</a>
      ) : credit.licence}
    </p>
  )
}
