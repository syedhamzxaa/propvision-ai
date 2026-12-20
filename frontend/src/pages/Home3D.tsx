import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { ArrowLeft, Box, Footprints, LayoutGrid, Move, MousePointer2 } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import FloorPlan from '../components/FloorPlan'
import { ErrorBox, Spinner } from '../components/ui'
import { feet, fetchPlan, type Level, type Plan, type Room } from '../lib/plans'
import { fetchUnit } from '../lib/society'
import { useAsync } from '../lib/useAsync'
import { useTitle } from '../lib/useTitle'
import { LevelModel } from '../home3d/Building'
import { Surroundings } from '../home3d/Outdoor'
import { FilmRecorder, TourRecorder, tourShots, type Shot } from '../home3d/Tour'

type Mode = 'walk' | 'dollhouse' | 'plan'
type Pose = { x: number; z: number; yaw: number; pitch: number }
const EYE = 1.62, RADIUS = 0.22

export default function Home3D() {
  const { unitId = '' } = useParams()
  const { data: plan, error } = useAsync(() => fetchPlan(unitId), [unitId])
  const { data: unit } = useAsync(() => fetchUnit(unitId), [unitId])
  const title = unit ? (unit.floor ? `Residence ${unit.floor}${unit.unit}` : `Villa ${unit.unit.slice(1)}`) : 'Home'
  useTitle(`${title} · 3D walk-through`)
  const [mode, setMode] = useState<Mode>('walk')
  const [li, setLi] = useState(0)
  const pose = useRef<Pose>({ x: 1, z: 0, yaw: 0, pitch: 0 })
  const move = useRef({ f: 0, s: 0 })
  const [room, setRoom] = useState<Room | null>(null)
  const [started, setStarted] = useState(false)
  const [params] = useSearchParams()
  const recording = params.has('record')
  const [tourStatus, setTourStatus] = useState('Starting…')
  const shots = useMemo<Shot[]>(() => (plan && recording ? tourShots(plan) : []), [plan, recording])

  const level = plan?.levels[li]
  // start in the entrance hall, looking down the corridor
  useEffect(() => {
    if (!plan || !level) return
    const c = level.rooms.find((r) => r.type === 'corridor')!
    const st = level.rooms.find((r) => r.type === 'stairs')
    // the entrance can be on either end (some buildings are mirrored); face into the home
    const entranceRight = level.walls.some((w) => w.x1 > plan.width / 2 && w.x1 === w.x2 && w.openings.some((o) => o.entrance))
    const stairsRight = st ? st.x + st.w / 2 > plan.width / 2 : false
    pose.current = li === 0
      ? { x: entranceRight ? plan.width - 0.7 : 0.7, z: c.y + c.d / 2, yaw: entranceRight ? Math.PI / 2 : -Math.PI / 2, pitch: 0 }
      : { x: st ? st.x + st.w / 2 : c.x + c.w / 2, z: c.y + c.d / 2, yaw: stairsRight ? Math.PI / 2 : -Math.PI / 2, pitch: 0 }
  }, [plan, level, li])

  const goToRoom = (r: Room) => {
    // stand just inside the door (corridor side), looking across the room towards its window
    pose.current = { ...pose.current, x: r.x + r.w / 2, z: r.row === 'front' ? r.y + 0.55 : r.y + r.d - 0.55, yaw: r.row === 'front' ? Math.PI : 0, pitch: -0.12 }
    setMode('walk')
    setStarted(true)
  }

  if (error) return <div className="mx-auto max-w-3xl px-5 py-16"><ErrorBox message={error} /></div>
  if (!plan || !level) return <div className="grid h-[70vh] place-items-center"><Spinner /></div>

  if (recording) return (
    <div className="dark-scope min-h-dvh bg-[#0b0b0c] p-4 text-zinc-300">
      <p className="mb-2 text-sm">Recording the AI tour kit for <b className="text-white">{title}</b>: {shots.length} shots, 1280 × 720. Keep this tab open and visible. <span className="text-gold">{tourStatus}</span></p>
      <div style={{ width: 1280, height: 720 }} className="overflow-hidden rounded-lg border border-white/10">
        <Canvas camera={{ fov: 65, near: 0.05, far: 200 }} dpr={1}
          gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}>
          <Suspense fallback={null}>
            <Scene plan={plan} level={level} mode="walk" pose={pose} move={move} onRoom={setRoom}
              tour={{ unit: unitId, shots, onLevel: setLi, onStatus: setTourStatus, film: params.get('record') === 'video' }} />
          </Suspense>
        </Canvas>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-x-6 text-xs text-zinc-400 sm:grid-cols-3">{shots.map((s) => <li key={s.name}>{s.name} · {s.levelName}</li>)}</ol>
    </div>
  )

  const totalRooms = plan.levels.reduce((n, l) => n + l.rooms.filter((r) => r.type !== 'corridor').length, 0)
  const stairsHere = room?.type === 'stairs' && plan.levels.length > 1

  return (
    <div className="dark-scope relative h-dvh w-full overflow-hidden bg-[#0b0b0c]">
      {mode !== 'plan' && (
        <Canvas camera={{ fov: 70, near: 0.05, far: 200, position: [plan.width / 2, 18, plan.depth + 10] }} dpr={[1, 1.75]} style={{ touchAction: 'none' }}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}>
          <Suspense fallback={null}>
            <Scene plan={plan} level={level} mode={mode} pose={pose} move={move} onRoom={setRoom} />
          </Suspense>
        </Canvas>
      )}
      {mode === 'plan' && (
        <div className="h-full overflow-auto bg-[#f6f4ef] px-4 pt-36 pb-10 sm:px-8 sm:pt-28">
          <div className="mx-auto max-w-5xl">
            <FloorPlan plan={plan} level={level} onRoom={goToRoom} active={room?.id} />
            <p className="mt-3 text-center text-xs text-zinc-500">Tap any room to walk into it. {plan.note}</p>
          </div>
        </div>
      )}

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 z-20 top-0 flex flex-wrap items-start justify-between gap-3 p-3 sm:p-4">
        <div className="pointer-events-auto rounded-2xl border border-white/10 bg-black/60 px-4 py-3 backdrop-blur">
          <Link to={`/society/unit/${unitId}`} className="mb-1 flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"><ArrowLeft size={13} /> Back to the home</Link>
          <p className="font-display text-xl text-white">{title}{unit && <span className="text-zinc-400"> · {unit.building.name}</span>}</p>
          <p className="text-xs text-zinc-400">{plan.bedrooms} bed · {plan.area_sqft.toLocaleString()} sqft · {totalRooms} rooms · {plan.width.toFixed(1)} × {plan.depth.toFixed(1)} m{plan.levels.length > 1 ? ' per floor' : ''}</p>
          {plan.style?.label && <p className="mt-1 hidden max-w-xs text-[11px] leading-snug text-gold/90 sm:block">Interior: {plan.style.label}</p>}
          {['localhost', '127.0.0.1'].includes(window.location.hostname) && (
            <a href="?record" className="mt-1 hidden text-[11px] text-zinc-500 underline hover:text-gold sm:inline-block">Record AI video kit (frames + prompts)</a>
          )}
        </div>
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex rounded-full border border-white/10 bg-black/60 p-1 backdrop-blur">
            {([['walk', 'Walk', Footprints], ['dollhouse', 'Dollhouse', Box], ['plan', 'Floor plan', LayoutGrid]] as const).map(([m, label, Icon]) => (
              <button key={m} onClick={() => { setMode(m); setStarted(true) }} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${mode === m ? 'bg-gold text-ink' : 'text-zinc-300 hover:text-white'}`}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          {plan.levels.length > 1 && (
            <div className="flex rounded-full border border-white/10 bg-black/60 p-1 backdrop-blur">
              {plan.levels.map((l) => (
                <button key={l.index} onClick={() => setLi(l.index)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${li === l.index ? 'bg-white text-ink' : 'text-zinc-300'}`}>{l.name}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* current room */}
      {mode === 'walk' && room && (
        <div className="pointer-events-none absolute inset-x-0 bottom-28 flex flex-col items-center gap-2 sm:bottom-6">
          <div className="rounded-full border border-white/10 bg-black/60 px-4 py-2 text-center backdrop-blur">
            <p className="text-sm font-semibold text-white">{room.label}</p>
            {room.type !== 'corridor' && <p className="text-[11px] text-zinc-400">{room.w.toFixed(2)} × {room.d.toFixed(2)} m · {feet(room.w)} × {feet(room.d)} · {Math.round(room.area_m2 / 0.092903)} sqft</p>}
          </div>
          {stairsHere && (
            <div className="pointer-events-auto flex gap-2">
              {li > 0 && <button onClick={() => setLi(li - 1)} className="rounded-full border border-gold bg-black/60 px-4 py-2 text-xs font-semibold text-gold">Go down to the {plan.levels[li - 1].name.toLowerCase()}</button>}
              {li < plan.levels.length - 1 && <button onClick={() => setLi(li + 1)} className="rounded-full bg-gold px-4 py-2 text-xs font-semibold text-ink">Go up to the {plan.levels[li + 1].name.toLowerCase()}</button>}
            </div>
          )}
        </div>
      )}

      {/* room list */}
      {mode !== 'plan' && (
        <div className="absolute top-36 right-3 z-20 hidden max-h-[55vh] w-52 overflow-auto rounded-2xl border border-white/10 bg-black/60 p-2 backdrop-blur sm:top-28 md:block">
          <p className="px-2 pt-1 pb-2 text-[10px] font-semibold tracking-widest text-zinc-500 uppercase">{level.name}: rooms</p>
          {level.rooms.filter((r) => r.type !== 'corridor').map((r) => (
            <button key={r.id} onClick={() => goToRoom(r)} className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${room?.id === r.id ? 'bg-gold/15 text-gold' : 'text-zinc-300 hover:bg-white/5'}`}>
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm border border-white/20" style={{ background: r.wall_color }} />{r.label}</span>
              <span className="text-zinc-500">{r.w.toFixed(1)}×{r.d.toFixed(1)}</span>
            </button>
          ))}
        </div>
      )}

      {/* first-time hint */}
      {mode === 'walk' && !started && (
        <button onClick={() => setStarted(true)} className="absolute inset-0 z-10 grid place-items-center bg-black/35">
          <span className="rounded-2xl border border-white/10 bg-black/75 px-6 py-5 text-center backdrop-blur">
            <span className="font-display block text-2xl text-white">Walk through the home</span>
            <span className="mt-2 flex items-center justify-center gap-4 text-xs text-zinc-300">
              <span className="flex items-center gap-1.5"><Move size={14} className="text-gold" /> W A S D or arrows to walk</span>
              <span className="flex items-center gap-1.5"><MousePointer2 size={14} className="text-gold" /> drag to look</span>
            </span>
            <span className="mt-1 block text-xs text-zinc-400">On a phone: the round pad to walk, drag the screen to look.</span>
            <span className="mt-4 inline-block rounded-full bg-gold px-5 py-2 text-sm font-semibold text-ink">Start</span>
          </span>
        </button>
      )}

      {mode === 'walk' && started && <TouchStick move={move} />}
      <p className="pointer-events-none absolute bottom-2 left-3 text-[10px] text-zinc-500">Built from the floor plan to scale · finishes follow this building's own interior pictures · fictional sample home</p>
    </div>
  )
}

/* ------------------------------------------------------------------ scene */
function Scene({ plan, level, mode, pose, move, onRoom, tour }: {
  tour?: { unit: string; shots: Shot[]; onLevel: (i: number) => void; onStatus: (s: string) => void; film?: boolean }
  plan: Plan; level: Level; mode: Mode; pose: React.MutableRefObject<Pose>; move: React.MutableRefObject<{ f: number; s: number }>; onRoom: (r: Room | null) => void
}) {
  const others = plan.levels.filter((l) => l.index < level.index)
  return (
    <>
      <Surroundings plan={plan} apartment={plan.levels.length === 1} />
      {others.map((l) => <LevelModel key={l.index} plan={plan} level={l} showCeiling lights={false} />)}
      <LevelModel plan={plan} level={level} showCeiling={mode === 'walk'} />
      {tour ? (tour.film ? <FilmRecorder plan={plan} level={level} {...tour} /> : <TourRecorder plan={plan} level={level} {...tour} />) : mode === 'walk' ? <Walker level={level} pose={pose} move={move} onRoom={onRoom} /> : <Dollhouse plan={plan} level={level} />}
    </>
  )
}

/** Vertical field of view that keeps about `h` degrees across, so a tall phone screen still sees the room. */
function fovFor(aspect: number, h: number, min: number, max: number) {
  const v = (2 * Math.atan(Math.tan((h * Math.PI) / 360) / aspect) * 180) / Math.PI
  return Math.max(min, Math.min(max, v))
}

function Dollhouse({ plan, level }: { plan: Plan; level: Level }) {
  const { camera, size } = useThree()
  useEffect(() => {
    const aspect = size.width / size.height
    const far = aspect < 1 ? 1 + (1 - aspect) * 0.9 : 1
    camera.position.set(plan.width / 2, level.z + Math.max(plan.width, plan.depth) * 1.05 * far, plan.depth + plan.depth * 0.9 * far)
    ;(camera as THREE.PerspectiveCamera).fov = fovFor(aspect, 62, 50, 80)
    camera.updateProjectionMatrix()
  }, [camera, plan, level, size])
  return <OrbitControls target={[plan.width / 2, level.z, plan.depth / 2]} maxPolarAngle={Math.PI / 2.15} minDistance={4} maxDistance={60} enableDamping />
}

/** First-person walking with wall collisions (doors and openings let you through). */
function Walker({ level, pose, move, onRoom }: { level: Level; pose: React.MutableRefObject<Pose>; move: React.MutableRefObject<{ f: number; s: number }>; onRoom: (r: Room | null) => void }) {
  const { camera, gl, size } = useThree()
  const keys = useRef(new Set<string>())
  useEffect(() => {
    ;(camera as THREE.PerspectiveCamera).fov = fovFor(size.width / size.height, 82, 72, 100)
    camera.updateProjectionMatrix()
  }, [camera, size])
  const last = useRef<string | null>(null)
  const segs = useMemo(() => level.walls.map((w) => {
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
    return { ...w, L, ux: (w.x2 - w.x1) / L, uy: (w.y2 - w.y1) / L, pass: w.openings.filter((o) => o.type !== 'window' || o.sill < 0.1 && false) }
  }), [level])

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { keys.current.add(e.code); e.preventDefault() } }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    // drag to look: mouse, or one finger anywhere on a touchscreen (the joystick has its own pad)
    const el = gl.domElement
    let drag: { x: number; y: number; id: number } | null = null
    let k = 1
    const pd = (e: PointerEvent) => { if (drag) return; k = e.pointerType === 'touch' ? 1.5 : 1; drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; el.setPointerCapture(e.pointerId) }
    const pm = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      pose.current.yaw -= (e.clientX - drag.x) * 0.0042 * k
      pose.current.pitch = Math.max(-1.1, Math.min(1.1, pose.current.pitch - (e.clientY - drag.y) * 0.0035 * k))
      drag.x = e.clientX; drag.y = e.clientY
    }
    const pu = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null }
    el.addEventListener('pointerdown', pd)
    el.addEventListener('pointermove', pm)
    el.addEventListener('pointerup', pu)
    el.addEventListener('pointercancel', pu)
    return () => {
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up)
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerup', pu); el.removeEventListener('pointercancel', pu)
    }
  }, [camera, gl, pose])

  const blocked = (x: number, z: number) => {
    for (const w of segs) {
      const dx = x - w.x1, dz = z - w.y1
      const s = dx * w.ux + dz * w.uy
      if (s < -RADIUS || s > w.L + RADIUS) continue
      const dist = Math.abs(dx * -w.uy + dz * w.ux)
      if (dist > w.t / 2 + RADIUS) continue
      const through = w.openings.some((o) => o.type !== 'window' && s > o.at + 0.05 && s < o.at + o.w - 0.05)
      if (!through) return true
    }
    return false
  }

  useFrame((_, dt) => {
    const p = pose.current
    const k = keys.current
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + move.current.f
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + move.current.s
    if (k.has('ArrowLeft')) p.yaw += dt * 1.8
    if (k.has('ArrowRight')) p.yaw -= dt * 1.8
    const speed = 2.1 * Math.min(dt, 0.05)
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw)
    const dx = (fx * f + -fz * s) * speed, dz = (fz * f + fx * s) * speed
    if (dx && !blocked(p.x + dx, p.z)) p.x += dx
    if (dz && !blocked(p.x, p.z + dz)) p.z += dz
    camera.position.set(p.x, level.z + EYE, p.z)
    camera.rotation.set(0, 0, 0)
    camera.rotateY(p.yaw)
    camera.rotateX(p.pitch)
    const r = level.rooms.find((rm) => p.x >= rm.x && p.x <= rm.x + rm.w && p.z >= rm.y && p.z <= rm.y + rm.d) ?? null
    if ((r?.id ?? null) !== last.current) { last.current = r?.id ?? null; onRoom(r) }
  })
  return null
}

/** On-screen thumbstick for phones (left side). */
function TouchStick({ move }: { move: React.MutableRefObject<{ f: number; s: number }> }) {
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const set = (x: number, y: number) => {
    const o = origin.current!
    let dx = x - o.x, dy = y - o.y
    const m = Math.hypot(dx, dy), R = 50
    if (m > R) { dx = (dx / m) * R; dy = (dy / m) * R }
    setKnob({ x: dx, y: dy })
    move.current = { f: -dy / R, s: dx / R }
  }
  const end = () => { origin.current = null; setKnob(null); move.current = { f: 0, s: 0 } }
  return (
    <div className="absolute bottom-6 left-6 h-32 w-32 touch-none rounded-full border border-white/15 bg-black/30 backdrop-blur md:hidden"
      onPointerDown={(e) => { origin.current = { x: e.clientX, y: e.clientY }; (e.target as HTMLElement).setPointerCapture(e.pointerId); set(e.clientX, e.clientY) }}
      onPointerMove={(e) => origin.current && set(e.clientX, e.clientY)} onPointerUp={end} onPointerCancel={end}>
      <span className="absolute top-1/2 left-1/2 h-12 w-12 rounded-full bg-gold/80"
        style={{ transform: `translate(calc(-50% + ${knob?.x ?? 0}px), calc(-50% + ${knob?.y ?? 0}px))` }} />
    </div>
  )
}
