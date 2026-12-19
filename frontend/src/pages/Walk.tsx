import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Keyboard, Map as MapIcon, MousePointer2, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AI_LABEL, interiorSet, WALK_SETS, type Room } from '../lib/visuals'

/**
 * WASD walk through flat (non-360°) interior photos, as 2.5D.
 *
 * Each photo has a per-pixel depth map (<room>-depth.png, made offline by scripts/interior_depth.py
 * with Depth Anything V2). The photo is drawn on a mesh displaced by that depth, so furniture stands
 * at its own distance and moves correctly as you walk. Where depth jumps (the edge of a chair in front
 * of a wall) the mesh is cut, and the gap shows a room-shaped box projection of the same photo behind
 * it instead of a rubber-sheet stretch. Movement and turning are still clamped (WALK) because a photo
 * only shows what its camera saw.
 */

const DEG = Math.PI / 180
const FADE_MS = 700

/** Limits: tune these to taste. Distances in metres, angles in degrees. */
const WALK = {
  /** Horizontal field of view the photos were taken with (AI renders are wide, ~75–85°). */
  photoFov: 80,
  room: { width: 9, height: 3.6, depth: 13, eye: 1.55 },
  /** Depth range the photos are assumed to span (metres): nearest furniture … far wall. */
  depth: { near: 3, far: 14 },
  /**
   * How much of the AI depth is used (0 = flat room box, 1 = full depth). Full depth makes furniture
   * pop off the walls and float; a little keeps it attached to the floor and walls without the box stretch.
   */
  relief: 0.3,
  /** Mesh is cut where neighbouring depths differ by more than this (log-metres); off, so nothing floats. */
  tear: 99,
  /** Stepping back shows past the photo's bottom edge, so back is kept short. */
  move: { side: 0.5, forward: 0.7, back: 0.1, up: 0.2, down: 0.3 },
  /** Beyond ~18° the view runs past the photo's edge (the dark smear), so turning stops there. */
  look: { yaw: 18, pitchUp: 10, pitchDown: 10 },
  /** Camera vertical FOV; ~50 matches an 80° wide 16:9 photo, so the start view is the photo itself. */
  fov: { min: 38, max: 54, start: 48 },
  speed: 0.9,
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

const MESH_VERT = /* glsl */ `
attribute float aTear;
varying vec2 vUv;
varying float vTear;
void main() {
  vUv = uv;
  vTear = aTear;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const MESH_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uTear;
varying vec2 vUv;
varying float vTear;
void main() {
  if (vTear > uTear) discard;
  gl_FragColor = vec4(texture2D(uMap, vUv).rgb, uOpacity);
  #include <colorspace_fragment>
}`

const depthCache = new Map<string, Promise<{ w: number; h: number; d: Float32Array } | null>>()
/** Reads <room>-depth.png into a 0..1 array (1 = near). Null when a photo has no depth map. */
function loadDepth(src: string) {
  const url = src.replace(/\.jpg$/, '-depth.png')
  let p = depthCache.get(url)
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, 0, 0)
        const px = ctx.getImageData(0, 0, c.width, c.height).data
        const d = new Float32Array(c.width * c.height)
        for (let i = 0; i < d.length; i++) d[i] = px[i * 4] / 255
        resolve({ w: c.width, h: c.height, d })
      }
      img.onerror = () => resolve(null)
      img.src = url
    })
    depthCache.set(url, p)
  }
  return p
}

/** Grid mesh: each vertex sits along its pixel's camera ray, at the depth the model estimated. */
function buildDepthGeometry(depth: { w: number; h: number; d: Float32Array }, aspect: number) {
  const GX = 200
  const GY = Math.round(GX / aspect)
  const tanX = Math.tan((WALK.photoFov / 2) * DEG)
  const tanY = tanX / aspect
  const { near, far } = WALK.depth
  const zOf = (u: number, v: number) => {
    const x = Math.min(depth.w - 1, Math.round(u * (depth.w - 1)))
    const y = Math.min(depth.h - 1, Math.round((1 - v) * (depth.h - 1)))
    const disp = depth.d[y * depth.w + x]
    return 1 / (disp * (1 / near - 1 / far) + 1 / far)
  }
  const n = (GX + 1) * (GY + 1)
  const pos = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  const logZ = new Float32Array(n)
  for (let j = 0; j <= GY; j++) {
    for (let i = 0; i <= GX; i++) {
      const k = j * (GX + 1) + i
      const u = i / GX
      const v = j / GY
      const dx = Math.abs((u - 0.5) * 2 * tanX)
      const dy = (v - 0.5) * 2 * tanY
      const { width, height, depth: roomDepth, eye } = WALK.room
      const boxZ = Math.min(dx > 1e-4 ? width / 2 / dx : 1e9, dy < -1e-4 ? eye / -dy : dy > 1e-4 ? (height - eye) / dy : 1e9, roomDepth)
      const z = Math.exp((1 - WALK.relief) * Math.log(boxZ) + WALK.relief * Math.log(zOf(u, v)))
      logZ[k] = Math.log(z)
      pos.set([(u - 0.5) * 2 * tanX * z, (v - 0.5) * 2 * tanY * z, -z], k * 3)
      uv.set([u, v], k * 2)
    }
  }
  const tear = new Float32Array(n)
  for (let j = 0; j <= GY; j++) {
    for (let i = 0; i <= GX; i++) {
      const k = j * (GX + 1) + i
      let m = 0
      if (i < GX) m = Math.max(m, Math.abs(logZ[k] - logZ[k + 1]))
      if (i > 0) m = Math.max(m, Math.abs(logZ[k] - logZ[k - 1]))
      if (j < GY) m = Math.max(m, Math.abs(logZ[k] - logZ[k + GX + 1]))
      if (j > 0) m = Math.max(m, Math.abs(logZ[k] - logZ[k - GX - 1]))
      tear[k] = m
    }
  }
  const idx = new Uint32Array(GX * GY * 6)
  let t = 0
  for (let j = 0; j < GY; j++) {
    for (let i = 0; i < GX; i++) {
      const a = j * (GX + 1) + i
      const b = a + 1
      const c = a + GX + 1
      const d = c + 1
      idx.set([a, b, d, a, d, c], t)
      t += 6
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setAttribute('aTear', new THREE.BufferAttribute(tear, 1))
  geo.setIndex(new THREE.BufferAttribute(idx, 1))
  return geo
}

function DepthMesh({ tex, depth, opacity, order }: { tex: THREE.Texture; depth: { w: number; h: number; d: Float32Array }; opacity: number; order: number }) {
  const img = tex.image as { width: number; height: number } | undefined
  const aspect = img ? img.width / img.height : 16 / 9
  const geo = useMemo(() => buildDepthGeometry(depth, aspect), [depth, aspect])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: tex }, uOpacity: { value: 1 }, uTear: { value: WALK.tear } },
        vertexShader: MESH_VERT,
        fragmentShader: MESH_FRAG,
        transparent: true,
      }),
    [tex],
  )
  mat.uniforms.uOpacity.value = opacity
  // While fading in, ignore the other room's depth so the crossfade is clean.
  mat.depthTest = opacity >= 1
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  return <mesh geometry={geo} material={mat} renderOrder={order} frustumCulled={false} />
}

interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }

function Scene({ room, pose, onReady }: { room: Room; pose: React.RefObject<Pose>; onReady: () => void }) {
  const { gl, camera } = useThree()
  type Loaded = { src: string; tex: THREE.Texture; depth: { w: number; h: number; d: Float32Array } | null }
  const [cur, setCur] = useState<Loaded | null>(null)
  const [prev, setPrev] = useState<Loaded | null>(null)
  const [fade, setFade] = useState(1)
  const fadeStart = useRef(0)
  const curRef = useRef(cur)

  useEffect(() => {
    let alive = true
    Promise.all([loadTex(room.src, gl), loadDepth(room.src)]).then(([tex, depth]) => {
      if (!alive) return
      setPrev(curRef.current)
      curRef.current = { src: room.src, tex, depth }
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
    cam.position.set(p.x, p.y, p.z)
    cam.rotation.set(p.pitch * DEG, -p.yaw * DEG, 0, 'YXZ')
    if (fade < 1) setFade(Math.min(1, (performance.now() - fadeStart.current) / FADE_MS))
  })

  if (!cur) return null
  return (
    <>
      {/* the box fills the gaps where the depth mesh is cut at furniture edges */}
      {prev && fade < 1 && <RoomBox key={prev.src} tex={prev.tex} opacity={1} order={0} />}
      {prev && fade < 1 && prev.depth && <DepthMesh key={`${prev.src}-d`} tex={prev.tex} depth={prev.depth} opacity={1} order={1} />}
      <RoomBox key={cur.src} tex={cur.tex} opacity={prev ? fade : 1} order={2} />
      {cur.depth && <DepthMesh key={`${cur.src}-d`} tex={cur.tex} depth={cur.depth} opacity={prev ? fade : 1} order={3} />}
    </>
  )
}

const clamp = THREE.MathUtils.clamp

export default function Walk() {
  const { set = '' } = useParams()
  const navigate = useNavigate()
  const rooms = useMemo(() => interiorSet(set), [set])
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(false)
  const [locked, setLocked] = useState(false)
  const [help, setHelp] = useState(true)
  const [mapOpen, setMapOpen] = useState(true)
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0, pitch: -3, fov: WALK.fov.start })
  const keys = useRef(new Set<string>())
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const room = rooms[index]
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __walk: { pose: pose.current, limits: WALK } })
  }, [])

  const goRoom = useCallback((i: number) => {
    setIndex(((i % rooms.length) + rooms.length) % rooms.length)
    // Each photo has its own camera point: arrive at it, facing the photo.
    Object.assign(pose.current, { x: 0, y: 0, z: 0, yaw: 0, pitch: -3 })
  }, [rooms.length])

  const look = (dx: number, dy: number, k: number) => {
    const p = pose.current
    p.yaw = clamp(p.yaw + dx * k, -WALK.look.yaw, WALK.look.yaw)
    p.pitch = clamp(p.pitch - dy * k, -WALK.look.pitchDown, WALK.look.pitchUp)
  }

  useEffect(() => {
    const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
    const down = (e: KeyboardEvent) => {
      if (MOVE.includes(e.code)) { e.preventDefault(); keys.current.add(e.code); setHelp(false) }
      if (e.code === 'BracketRight' || e.code === 'KeyN' || e.code === 'PageDown') goRoom(index + 1)
      if (e.code === 'BracketLeft' || e.code === 'KeyP' || e.code === 'PageUp') goRoom(index - 1)
      if (/^Digit[1-9]$/.test(e.code)) { const n = Number(e.code.slice(5)) - 1; if (n < rooms.length) goRoom(n) }
      if (e.code === 'KeyR') Object.assign(pose.current, { x: 0, y: 0, z: 0, yaw: 0, pitch: -3 })
      if (e.code === 'KeyM') setMapOpen((o) => !o)
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const blur = () => keys.current.clear()
    const onLock = () => setLocked(document.pointerLockElement === wrap.current)
    const onMouse = (e: MouseEvent) => {
      if (document.pointerLockElement === wrap.current) look(e.movementX, e.movementY, 0.08)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    document.addEventListener('pointerlockchange', onLock)
    document.addEventListener('mousemove', onMouse)
    let raf = 0
    let last = performance.now()
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const k = keys.current
      const p = pose.current
      const fwd = Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown'))
      const side = Number(k.has('KeyD')) - Number(k.has('KeyA'))
      const vert = Number(k.has('KeyE') || k.has('Space')) - Number(k.has('KeyQ') || k.has('KeyC'))
      p.yaw = clamp(p.yaw + (Number(k.has('ArrowRight')) - Number(k.has('ArrowLeft'))) * 50 * dt, -WALK.look.yaw, WALK.look.yaw)
      const speed = WALK.speed * (k.has('ShiftLeft') || k.has('ShiftRight') ? 1.8 : 1) * dt
      if (fwd || side) {
        const y = p.yaw * DEG
        const len = Math.hypot(fwd, side)
        p.x += ((Math.sin(y) * fwd + Math.cos(y) * side) / len) * speed
        p.z += ((-Math.cos(y) * fwd + Math.sin(y) * side) / len) * speed
      }
      p.y += vert * speed * 0.7
      p.x = clamp(p.x, -WALK.move.side, WALK.move.side)
      p.z = clamp(p.z, -WALK.move.forward, WALK.move.back)
      p.y = clamp(p.y, -WALK.move.down, WALK.move.up)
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
  }, [goRoom, index, rooms.length])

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
          <p>There is no walk for these interiors yet.</p>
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
        className={`absolute inset-0 ${locked ? 'cursor-none' : 'cursor-grab active:cursor-grabbing'}`}
        onClick={() => {
          // Desktop: click to capture the mouse (Esc releases). Touch: drag to look.
          if (!locked && matchMedia('(pointer: fine)').matches) wrap.current?.requestPointerLock?.()
          setHelp(false)
        }}
        onPointerDown={(e) => { if (e.pointerType !== 'mouse') drag.current = { x: e.clientX, y: e.clientY } }}
        onPointerMove={(e) => {
          if (!drag.current) return
          look(-(e.clientX - drag.current.x), -(e.clientY - drag.current.y), 0.12)
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => (drag.current = null)}
        onWheel={(e) => { pose.current.fov = clamp(pose.current.fov + e.deltaY * 0.03, WALK.fov.min, WALK.fov.max) }}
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
            2.5D walk · {AI_LABEL}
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
          <button onClick={() => goRoom(index - 1)} className={btn} aria-label="Previous room"><ChevronLeft size={18} /></button>
          <button onClick={() => goRoom(index + 1)} className={btn} aria-label="Next room"><ChevronRight size={18} /></button>
        </div>
      </div>

      {/* help */}
      <AnimatePresence>
        {help && ready && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 grid place-items-center p-6">
            <div className="max-w-md rounded-3xl border border-line bg-panel/95 p-6 text-sm text-zinc-300 shadow-2xl">
              <p className="font-display text-2xl text-white">Walk inside</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-line bg-ink p-3">
                  <Keyboard size={16} className="mb-2 text-gold" />
                  <b className="text-white">W A S D</b> walk · <b className="text-white">Q / E</b> down / up · <b className="text-white">Shift</b> faster · <b className="text-white">1–{rooms.length}</b> or <b className="text-white">[ ]</b> rooms · <b className="text-white">R</b> reset
                </div>
                <div className="rounded-xl border border-line bg-ink p-3">
                  <MousePointer2 size={16} className="mb-2 text-gold" />
                  <b className="text-white">Click</b> to look with the mouse, <b className="text-white">Esc</b> to free it. <b className="text-white">Scroll</b> to zoom. On touch, drag to look.
                </div>
              </div>
              <p className="mt-4 text-[11px] text-zinc-500">Each room is one photo given depth by AI, so furniture stands in 3D, but walking is limited to about a metre around where it was taken.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!ready && <div className="absolute inset-0 grid place-items-center text-zinc-400">Loading the rooms…</div>}
    </div>
  )
}
