import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Keyboard, Map as MapIcon, MousePointer2, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AI_LABEL, interiorSet, WALK_SETS, type Room } from '../lib/visuals'

/**
 * "Explore inside": look around flat (non-360°) interior photos, room by room.
 *
 * The camera stays exactly at each photo's capture point and only turns and zooms, so the photo is
 * never distorted (a pure rotation of a perspective photo is exact). Each photo is projected onto a
 * room box from that point; turning is clamped so the view stays inside the photo's frame.
 * Moving keys glide to the next/previous room: a short zoom-in, then a crossfade.
 * (Per-pixel depth maps from scripts/interior_depth.py stay on disk but are not used: depth made
 * furniture float when the camera moved.)
 */

const DEG = Math.PI / 180
const clamp = THREE.MathUtils.clamp
const FADE_MS = 700

/** Limits: tune these to taste. Distances in metres, angles in degrees. */
const WALK = {
  /** Horizontal field of view the photos were taken with (AI renders are wide, ~75–85°). */
  photoFov: 80,
  room: { width: 9, height: 3.6, depth: 13, eye: 1.55 },
  /** Width / height of the photos. */
  photoAspect: 16 / 9,
  /**
   * Turning stops where the view's edge reaches the photo's edge (worked out per frame from the zoom,
   * so zooming in gives more room to look around); slack is how far past it the vignette hides.
   */
  look: { yaw: 20, pitchUp: 14, pitchDown: 14, slack: 0.5 },
  /** Camera vertical FOV; the photo is ~50° tall. Starting a little zoomed in leaves room to turn and tilt. */
  fov: { min: 26, max: 48, start: 36 },
  /** A/D turn and W/S tilt speed, degrees per second. */
  keyTurn: 28,
  /** Room-to-room glide: zoom-in amount (degrees of FOV) and duration before the crossfade. */
  glide: { zoom: 12, ms: 380 },
  /** Gentle sway after a few idle seconds (degrees). */
  drift: { yaw: 3, pitch: 0.8, afterMs: 4000 },
}

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

// Perspective projection of the photo from its capture point (the origin, looking down -z).
// Outside the photo's frame the edge pixels are smeared and darkened, which hides the seams.
const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uTan;      // tan(hfov/2), tan(vfov/2)
uniform float uOpacity;
varying vec3 vWorld;
void main() {
  vec3 d = vWorld;
  float z = max(-d.z, 0.0001);
  vec2 uv = vec2(0.5 + d.x / z / (2.0 * uTan.x), 0.5 + d.y / z / (2.0 * uTan.y));
  vec2 over = max(max(-uv, uv - 1.0), 0.0);
  float out_ = length(over);
  vec3 col = texture2D(uMap, clamp(uv, 0.002, 0.998)).rgb;
  col *= 1.0 - smoothstep(0.0, 0.35, out_) * 0.85;
  if (d.z > -0.05) col *= 0.15;
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}`

const texCache = new Map<string, Promise<THREE.Texture>>()
function loadTex(url: string, gl: THREE.WebGLRenderer) {
  let p = texCache.get(url)
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
      return t
    })
    texCache.set(url, p)
  }
  return p
}

function RoomBox({ tex, opacity, order }: { tex: THREE.Texture; opacity: number; order: number }) {
  const { width, height, depth, eye } = WALK.room
  const img = tex.image as { width: number; height: number } | undefined
  const aspect = img ? img.width / img.height : 16 / 9
  const tanX = Math.tan((WALK.photoFov / 2) * DEG)
  const geo = useMemo(() => new THREE.BoxGeometry(width, height, depth + 1.5), [width, height, depth])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: tex }, uTan: { value: new THREE.Vector2(tanX, tanX / aspect) }, uOpacity: { value: 1 } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      }),
    [tex, tanX, aspect],
  )
  mat.uniforms.uOpacity.value = opacity
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  // Box spans z from +1.5 (behind the camera point) to -depth; floor at -eye.
  return <mesh geometry={geo} material={mat} position={[0, height / 2 - eye, -(depth - 1.5) / 2]} renderOrder={order} />
}

interface Pose { yaw: number; pitch: number; fov: number; dYaw: number; dPitch: number }

function Scene({ room, pose, onReady }: { room: Room; pose: React.RefObject<Pose>; onReady: () => void }) {
  const { gl, camera, size } = useThree()
  type Loaded = { src: string; tex: THREE.Texture }
  const [cur, setCur] = useState<Loaded | null>(null)
  const [prev, setPrev] = useState<Loaded | null>(null)
  const [fade, setFade] = useState(1)
  const fadeStart = useRef(0)
  const curRef = useRef(cur)

  useEffect(() => {
    let alive = true
    loadTex(room.src, gl).then((tex) => {
      if (!alive) return
      setPrev(curRef.current)
      curRef.current = { src: room.src, tex }
      setCur(curRef.current)
      fadeStart.current = performance.now()
      setFade(0)
      onReady()
    })
    return () => { alive = false }
  }, [room.src, gl, onReady])

  useFrame(() => {
    const p = pose.current
    const cam = camera as THREE.PerspectiveCamera
    if (cam.fov !== p.fov) { cam.fov = p.fov; cam.updateProjectionMatrix() }
    cam.position.set(0, 0, 0)
    // How far the view can turn before its edge leaves the photo depends on the zoom and screen shape.
    const tanX = Math.tan((WALK.photoFov / 2) * DEG)
    const camTanY = Math.tan((p.fov / 2) * DEG)
    const yawMax = Math.min(WALK.look.yaw, Math.max(0, Math.atan(tanX) - Math.atan(camTanY * size.width / size.height)) / DEG + WALK.look.slack)
    const pitchMax = Math.min(WALK.look.pitchUp, Math.max(0, Math.atan(tanX / WALK.photoAspect) - Math.atan(camTanY)) / DEG + WALK.look.slack)
    // Turning and tilting together reach the photo's corner sooner, so the limit is an ellipse.
    const fit = (y: number, x: number) => {
      const r = Math.hypot(yawMax ? y / yawMax : y ? 9 : 0, pitchMax ? x / pitchMax : x ? 9 : 0)
      return r > 1 ? [y / r, x / r] : [y, x]
    }
    ;[p.yaw, p.pitch] = fit(p.yaw, p.pitch)
    const [yaw, pitch] = fit(p.yaw + p.dYaw, p.pitch + p.dPitch)
    cam.rotation.set(pitch * DEG, -yaw * DEG, 0, 'YXZ')
    if (fade < 1) setFade(Math.min(1, (performance.now() - fadeStart.current) / FADE_MS))
  })

  if (!cur) return null
  return (
    <>
      {prev && fade < 1 && <RoomBox key={prev.src} tex={prev.tex} opacity={1} order={0} />}
      <RoomBox key={cur.src} tex={cur.tex} opacity={prev ? fade : 1} order={1} />
    </>
  )
}

export default function Walk() {
  const { set = '' } = useParams()
  const navigate = useNavigate()
  const rooms = useMemo(() => interiorSet(set), [set])
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(false)
  const [locked, setLocked] = useState(false)
  const [help, setHelp] = useState(true)
  const [mapOpen, setMapOpen] = useState(true)
  const pose = useRef<Pose>({ yaw: 0, pitch: -3, fov: WALK.fov.start, dYaw: 0, dPitch: 0 })
  const wrap = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef(0)
  /** Two-finger swipe state: touchpad wheel accumulator, touchscreen start midpoint, and a cooldown. */
  const swipe = useRef({ acc: 0, until: 0, mid: null as { x: number; d: number } | null, done: false })
  const lastInput = useRef(0)
  const gliding = useRef(false)
  const room = rooms[index]
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __walk: { pose: pose.current, limits: WALK } })
  }, [])

  const goRoom = useCallback((i: number) => {
    setIndex(((i % rooms.length) + rooms.length) % rooms.length)
    // Each photo has its own camera point: arrive at it, facing the photo.
    Object.assign(pose.current, { yaw: 0, pitch: -3, fov: WALK.fov.start })
  }, [rooms.length])

  /** Glide to a neighbouring room: zoom in toward the middle of the view, then crossfade. */
  const glideTo = useCallback((i: number) => {
    if (gliding.current) return
    gliding.current = true
    const p = pose.current
    const from = p.fov
    const to = Math.max(WALK.fov.min - 6, from - WALK.glide.zoom)
    const t0 = performance.now()
    const step = (t: number) => {
      if (!gliding.current) return
      const k = Math.min(1, (t - t0) / WALK.glide.ms)
      p.fov = from + (to - from) * (1 - (1 - k) * (1 - k))
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    // a timer, not the animation frame, switches the room, so it happens even if frames are throttled
    window.setTimeout(() => { gliding.current = false; goRoom(i) }, WALK.glide.ms)
  }, [goRoom])

  const touch = () => { lastInput.current = performance.now(); pose.current.dYaw = 0; pose.current.dPitch = 0 }
  const zoom = (d: number) => { touch(); pose.current.fov = clamp(pose.current.fov + d, WALK.fov.min, WALK.fov.max) }
  const look = (dx: number, dy: number, k: number) => {
    touch()
    const p = pose.current
    p.yaw = clamp(p.yaw + dx * k, -WALK.look.yaw, WALK.look.yaw)
    p.pitch = clamp(p.pitch - dy * k, -WALK.look.pitchDown, WALK.look.pitchUp)
  }

  useEffect(() => {
    const held = new Set<string>()
    const NEXT = ['KeyE', 'BracketRight', 'KeyN', 'PageDown', 'Enter']
    const PREV = ['KeyQ', 'BracketLeft', 'KeyP', 'PageUp']
    const TURN = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
    const down = (e: KeyboardEvent) => {
      if (TURN.includes(e.code)) { e.preventDefault(); held.add(e.code); setHelp(false); touch(); return }
      if (e.repeat && (NEXT.includes(e.code) || PREV.includes(e.code))) { e.preventDefault(); return }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { setHelp(false); touch(); glideTo(index + (e.shiftKey ? -1 : 1)) } return }
      if (e.code === 'Backspace') { e.preventDefault(); if (!e.repeat) { touch(); glideTo(index - 1) } return }
      if (NEXT.includes(e.code)) { e.preventDefault(); setHelp(false); touch(); glideTo(index + 1) }
      if (PREV.includes(e.code)) { e.preventDefault(); setHelp(false); touch(); glideTo(index - 1) }
      if (/^Digit[1-9]$/.test(e.code)) { const n = Number(e.code.slice(5)) - 1; if (n < rooms.length) goRoom(n) }
      if (e.code === 'KeyR') { touch(); Object.assign(pose.current, { yaw: 0, pitch: -3, fov: WALK.fov.start }) }
      if (e.code === 'KeyM') setMapOpen((o) => !o)
      if (e.code === 'Equal' || e.code === 'NumpadAdd') zoom(-4)
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoom(4)
    }
    const up = (e: KeyboardEvent) => held.delete(e.code)
    const blur = () => held.clear()
    const onLock = () => setLocked(document.pointerLockElement === wrap.current)
    const onMouse = (e: MouseEvent) => {
      if (document.pointerLockElement === wrap.current) look(e.movementX, e.movementY, 0.08)
    }
    lastInput.current = performance.now()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    document.addEventListener('pointerlockchange', onLock)
    document.addEventListener('mousemove', onMouse)
    let raf = 0
    let last = performance.now()
    const tick = (t: number) => {
      // A/D (←/→) turn, W/S (↑/↓) tilt, from the fixed camera point; the scene clamps to the photo
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const h = (c: string) => Number(held.has(c))
      const turn = h('KeyD') + h('ArrowRight') - h('KeyA') - h('ArrowLeft')
      const tilt = h('KeyW') + h('ArrowUp') - h('KeyS') - h('ArrowDown')
      if (turn || tilt) {
        touch()
        const p0 = pose.current
        p0.yaw = clamp(p0.yaw + Math.sign(turn) * WALK.keyTurn * dt, -WALK.look.yaw, WALK.look.yaw)
        p0.pitch = clamp(p0.pitch + Math.sign(tilt) * WALK.keyTurn * 0.7 * dt, -WALK.look.pitchDown, WALK.look.pitchUp)
      }
      // idle drift: a slow sway, eased in so it never jumps
      const idle = t - lastInput.current - WALK.drift.afterMs
      const p = pose.current
      if (idle > 0 && !gliding.current) {
        const ease = Math.min(1, idle / 3000)
        p.dYaw = Math.sin(idle / 4200) * WALK.drift.yaw * ease
        p.dPitch = Math.sin(idle / 3100) * WALK.drift.pitch * ease
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      document.removeEventListener('pointerlockchange', onLock)
      document.removeEventListener('mousemove', onMouse)
      cancelAnimationFrame(raf)
    }
  }, [goRoom, glideTo, index, rooms.length])

  const exit = () => {
    if (document.pointerLockElement) document.exitPointerLock()
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate('/society')
  }
  const onReady = useCallback(() => setReady(true), [])

  if (!WALK_SETS.includes(set) || !rooms.length) {
    return (
      <div className="grid h-screen place-items-center bg-ink px-6 text-center text-zinc-300">
        <div>
          <p>There is no interior view for this building yet.</p>
          <Link to="/society" className="mt-4 inline-block rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-ink">Back to the society</Link>
        </div>
      </div>
    )
  }

  const btn = 'pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-sm text-white backdrop-blur transition hover:border-gold'

  return (
    <div className="fixed inset-0 bg-black select-none">
      <div
        ref={wrap}
        style={{ touchAction: 'none' }}
        className={`absolute inset-0 ${locked ? 'cursor-none' : 'cursor-grab active:cursor-grabbing'}`}
        onClick={() => {
          // Desktop: click to capture the mouse (Esc releases). Touch: drag to look.
          if (!locked && matchMedia('(pointer: fine)').matches) wrap.current?.requestPointerLock?.()
          setHelp(false)
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          pinch.current = 0
        }}
        onPointerMove={(e) => {
          const ps = pointers.current
          const last = ps.get(e.pointerId)
          if (!last) return
          ps.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (ps.size === 1) look(-(e.clientX - last.x), -(e.clientY - last.y), 0.12)
          else if (ps.size === 2) {
            const [a, b] = [...ps.values()]
            const dist = Math.hypot(a.x - b.x, a.y - b.y)
            const midX = (a.x + b.x) / 2
            const sw = swipe.current
            if (!sw.mid) sw.mid = { x: midX, d: dist }
            // both fingers sliding sideways (spread barely changing) = swipe to the next/previous room
            if (!sw.done && Math.abs(midX - sw.mid.x) > 70 && Math.abs(dist - sw.mid.d) < 50) {
              sw.done = true
              setHelp(false)
              glideTo(index + (midX < sw.mid.x ? 1 : -1))
            }
            if (!sw.done && pinch.current) zoom((pinch.current - dist) * 0.08)
            pinch.current = dist
          }
        }}
        onPointerUp={(e) => { pointers.current.delete(e.pointerId); pinch.current = 0; if (pointers.current.size < 2) swipe.current = { ...swipe.current, mid: null, done: false } }}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = 0; swipe.current = { ...swipe.current, mid: null, done: false } }}
        onWheel={(e) => {
          // Touchpad two-finger sideways swipe changes room (one swipe = one room); up/down and pinch zoom.
          const sw = swipe.current
          if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            const now = performance.now()
            if (now < sw.until) { sw.acc = 0; return }
            sw.acc += e.deltaX
            if (Math.abs(sw.acc) > 90) {
              setHelp(false)
              glideTo(index + (sw.acc > 0 ? 1 : -1))
              sw.acc = 0
              sw.until = now + 700
            }
            return
          }
          sw.acc = 0
          zoom(e.deltaY * (e.ctrlKey ? 0.15 : 0.03))
        }}
      >
        <Canvas dpr={[1, 1.5]} camera={{ fov: WALK.fov.start, near: 0.05, far: 40 }} gl={{ antialias: false }}>
          <Scene room={room} pose={pose} onReady={onReady} />
        </Canvas>
      </div>

      {/* vignette softens the edges, where the projection stretches most */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.65)_100%)]" />
      {locked && <div className="pointer-events-none absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80" />}

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={exit} className={btn}><X size={16} /> Exit</button>
          <span className="rounded-xl border border-amber-400/40 bg-black/55 px-3 py-2 text-xs font-semibold text-amber-300 backdrop-blur">
            Explore inside · {AI_LABEL}
          </span>
        </div>
        <button onClick={() => setMapOpen((o) => !o)} className={btn} aria-label="Rooms"><MapIcon size={16} /> <span className="hidden sm:inline">Rooms</span></button>
      </div>

      {/* rooms list (minimap) */}
      <AnimatePresence>
        {mapOpen && (
          <motion.nav initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="absolute top-20 right-4 w-48 rounded-2xl border border-white/10 bg-black/70 p-2 backdrop-blur-md">
            {rooms.map((r, i) => (
              <button key={r.id} onClick={() => goRoom(i)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${i === index ? 'bg-gold/15 text-gold' : 'text-zinc-300 hover:bg-white/5'}`}>
                <img src={r.src} alt="" className="h-7 w-11 rounded object-cover" />
                <span className="flex-1">{r.name}</span>
                <span className="text-[10px] text-zinc-600">{i + 1}</span>
              </button>
            ))}
          </motion.nav>
        )}
      </AnimatePresence>

      {/* room name + prev/next */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-6">
        <AnimatePresence mode="wait">
          <motion.p key={room.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="font-display text-4xl text-white drop-shadow-lg sm:text-6xl">
            {room.name}
          </motion.p>
        </AnimatePresence>
        <div className="flex gap-2">
          <button onClick={() => glideTo(index - 1)} className={btn} aria-label="Previous room"><ChevronLeft size={18} /></button>
          <button onClick={() => glideTo(index + 1)} className={btn} aria-label="Next room"><ChevronRight size={18} /></button>
        </div>
      </div>

      {/* help */}
      <AnimatePresence>
        {help && ready && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 grid place-items-center p-6">
            <div className="max-w-md rounded-3xl border border-line bg-panel/95 p-6 text-sm text-zinc-300 shadow-2xl">
              <p className="font-display text-2xl text-white">Explore inside</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-line bg-ink p-3">
                  <Keyboard size={16} className="mb-2 text-gold" />
                  <b className="text-white">A / D</b> turn · <b className="text-white">W / S</b> look up / down · <b className="text-white">Space</b> / <b className="text-white">E</b> next photo · <b className="text-white">Shift+Space</b> / <b className="text-white">Q</b> previous · <b className="text-white">1–{rooms.length}</b> jump · <b className="text-white">+ / −</b> zoom · <b className="text-white">R</b> reset view
                </div>
                <div className="rounded-xl border border-line bg-ink p-3">
                  <MousePointer2 size={16} className="mb-2 text-gold" />
                  <b className="text-white">Click</b> to look with the mouse, <b className="text-white">Esc</b> to free it. <b className="text-white">Scroll</b> to zoom. <b className="text-white">Two-finger swipe</b> sideways (touchpad or screen) for the next photo. On touch, drag to look and pinch to zoom.
                </div>
              </div>
              <p className="mt-4 text-[11px] text-zinc-500">Each room is one photo seen from where it was taken: you can look around and zoom, and move between rooms. The photo is never stretched.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!ready && <div className="absolute inset-0 grid place-items-center text-zinc-400">Loading the rooms…</div>}
    </div>
  )
}
