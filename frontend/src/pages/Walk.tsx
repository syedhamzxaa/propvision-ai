import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDown, ArrowUpRight, ChevronLeft, ChevronRight, Keyboard, Map as MapIcon, MousePointer2, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AI_LABEL, interiorSet, WALK_SETS, type Room } from '../lib/visuals'
import { HOUSE_PLANS, roomPath, type Door } from '../lib/houseplan'
import { useTitle } from '../lib/useTitle'
import { imgSet } from '../lib/img'

/**
 * "Explore inside": look around flat (non-360°) interior photos, room by room.
 *
 * The camera stays exactly at each photo's capture point and only turns and zooms, so the photo is
 * never distorted (a pure rotation of a perspective photo is exact). Each photo is projected onto a
 * room box from that point; turning is clamped so the view stays inside the photo's frame.
 * The rooms are joined into one house (lib/houseplan.ts): doorway arrows sit on the doors in each
 * photo, going through one dollies the camera into that doorway and steps into the next room, and a
 * small floor plan shows where you are (click a room to walk there through the rooms between).
 * If /generated/transitions/<set>/<from>__<to>.mp4 exists, that clip plays instead of the dolly.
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
  /** Walking through a doorway: dolly-in time and zoom, then the arrival ease-out. */
  glide: { ms: 520, fov: 18, blur: 3, arriveMs: 520, arriveZoom: 8, hopPause: 250 },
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

interface Pose { yaw: number; pitch: number; fov: number; dYaw: number; dPitch: number; free: boolean; reserve: number }
/** A doorway arrow on screen: which room it leads to and where it is in the photo. */
interface Hot { to: number; name: string; at: Door; el: HTMLElement | null; sx: number; sy: number; on: boolean }

function Scene({ room, pose, hots, onReady }: { room: Room; pose: React.RefObject<Pose>; hots: React.RefObject<Hot[]>; onReady: () => void }) {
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
    // while walking through a door the turn is not capped (only the photo's edge limits it)
    const yawMax = Math.min(p.free ? 60 : WALK.look.yaw, Math.max(0, Math.atan(tanX) - Math.atan(camTanY * size.width / size.height)) / DEG + WALK.look.slack)
    const pitchMax = Math.min(p.free ? 40 : WALK.look.pitchUp, Math.max(0, Math.atan(tanX / WALK.photoAspect) - Math.atan(camTanY)) / DEG + WALK.look.slack)
    // Turning and tilting together reach the photo's corner sooner, so the limit is an ellipse.
    const fit = (y: number, x: number) => {
      const r = Math.hypot(yawMax ? y / yawMax : y ? 9 : 0, pitchMax ? x / pitchMax : x ? 9 : 0)
      return r > 1 ? [y / r, x / r] : [y, x]
    }
    ;[p.yaw, p.pitch] = fit(p.yaw, p.pitch)
    const [yaw, pitch] = fit(p.yaw + p.dYaw, p.pitch + p.dPitch)
    cam.rotation.set(pitch * DEG, -yaw * DEG, 0, 'YXZ')
    cam.updateMatrixWorld()
    // place the doorway arrows on their doors
    const v = new THREE.Vector3()
    for (const h of hots.current) {
      if (!h?.el) continue
      if (h.at[1] >= 80) { h.on = true; continue }
      v.set((h.at[0] / 100 - 0.5) * 2 * tanX, (0.5 - h.at[1] / 100) * 2 * (tanX / WALK.photoAspect), -1).project(cam)
      h.sx = (v.x + 1) / 2 * size.width
      h.sy = (1 - v.y) / 2 * size.height
      // a door outside the view waits at the screen edge, on its side, until you turn toward it
      const m = Math.min(120, size.width * 0.14)
      h.sx = clamp(h.sx, m, size.width - Math.max(m, p.reserve + 80))
      h.sy = clamp(h.sy, 90, size.height - 120)
      h.on = v.z < 1
      h.el.style.transform = `translate(${h.sx}px, ${h.sy}px) translate(-50%, -50%)`
      h.el.style.opacity = h.on ? '1' : '0'
      h.el.style.pointerEvents = h.on ? 'auto' : 'none'
    }
    if (fade < 1) setFade(Math.min(1, (performance.now() - fadeStart.current) / FADE_MS))
  })

  if (!cur) return null
  return (
    <>
      {prev && prev.src !== cur.src && fade < 1 && <RoomBox key={prev.src} tex={prev.tex} opacity={1} order={0} />}
      <RoomBox key={cur.src} tex={cur.tex} opacity={prev && prev.src !== cur.src ? fade : 1} order={1} />
    </>
  )
}

/** Schematic floor plan: rooms as boxes, the current one lit, the route just walked drawn through them. */
function FloorPlan({ plan, rooms, current, trail, onPick }: { plan: NonNullable<(typeof HOUSE_PLANS)[string]>; rooms: Room[]; current: string; trail: string[]; onPick: (i: number) => void }) {
  const U = 44
  const boxes = rooms.map((r, i) => ({ r, i, b: plan[r.id]?.plan })).filter((x) => x.b)
  const W = Math.max(...boxes.map((x) => x.b![0] + x.b![2])) * U
  const H = Math.max(...boxes.map((x) => x.b![1] + x.b![3])) * U
  const center = (id: string) => { const b = plan[id]?.plan; return b ? [(b[0] + b[2] / 2) * U, (b[1] + b[3] / 2) * U] : null }
  const pts = trail.map(center).filter(Boolean) as number[][]
  return (
    <div className="mb-2 border-b border-white/10 pb-2">
      <p className="px-1 pb-1 text-[10px] font-semibold tracking-widest text-zinc-500 uppercase">Floor plan</p>
      <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} className="w-full">
        {boxes.map(({ r, i, b }) => (
          <g key={r.id} onClick={() => onPick(i)} className="cursor-pointer">
            <rect x={b![0] * U + 1.5} y={b![1] * U + 1.5} width={b![2] * U - 3} height={b![3] * U - 3} rx={4}
              className={`transition-colors duration-500 ${r.id === current ? 'fill-gold/35 stroke-gold' : 'fill-white/5 stroke-white/25 hover:fill-white/15'}`} strokeWidth={1.2} />
            <text x={(b![0] + b![2] / 2) * U} y={(b![1] + b![3] / 2) * U + 3} textAnchor="middle" className={`pointer-events-none text-[8.5px] ${r.id === current ? 'fill-white' : 'fill-zinc-400'}`}>
              {r.name.split(/[ &]/)[0]}
            </text>
          </g>
        ))}
        {pts.length > 1 && (
          <polyline key={trail.join('>')} points={pts.map((p) => p.join(',')).join(' ')} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
            className="stroke-gold [stroke-dasharray:400] [animation:walkpath_1.2s_ease-out_forwards] [stroke-dashoffset:400]" />
        )}
      </svg>
      <style>{'@keyframes walkpath{to{stroke-dashoffset:0}}'}</style>
    </div>
  )
}

export default function Walk() {
  const { set = '' } = useParams()
  const navigate = useNavigate()
  const rooms = useMemo(() => interiorSet(set), [set])
  // the room lives in the URL hash (#kitchen), so reload, back/forward and shared links keep it
  const [index, setIndex] = useState(() => Math.max(0, rooms.findIndex((r) => r.id === decodeURIComponent(window.location.hash.slice(1)))))
  useEffect(() => {
    const id = rooms[index]?.id
    if (id && window.location.hash !== `#${id}`) window.history.replaceState(window.history.state, '', `#${id}`)
  }, [index, rooms])
  const [ready, setReady] = useState(false)
  const [locked, setLocked] = useState(false)
  const [help, setHelp] = useState(true)
  // phones: rooms panel starts closed and doorways show as a row of buttons instead of on the photo
  const [narrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches)
  const [mapOpen, setMapOpen] = useState(!narrow)
  const pose = useRef<Pose>({ yaw: 0, pitch: -3, fov: WALK.fov.start, dYaw: 0, dPitch: 0, free: false, reserve: 0 })
  const plan = HOUSE_PLANS[set]
  const hots = useRef<Hot[]>([])
  const hotLayer = useRef<HTMLDivElement>(null)
  const indexRef = useRef(0)
  const queue = useRef<number[]>([])
  const [trail, setTrail] = useState<string[]>([])
  const [clip, setClip] = useState<string | null>(null)
  const clipDone = useRef<(() => void) | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef(0)
  /** Two-finger swipe state: touchpad wheel accumulator, touchscreen start midpoint, and a cooldown. */
  const swipe = useRef({ acc: 0, until: 0, mid: null as { x: number; d: number } | null, done: false })
  const lastInput = useRef(0)
  const room = rooms[index]
  useTitle(room ? `Explore inside · ${room.name}` : 'Explore inside')
  // keep doorway arrows clear of the open rooms panel (wide screens only)
  useEffect(() => { pose.current.reserve = mapOpen ? 232 : 0 }, [mapOpen])
  useEffect(() => { indexRef.current = index }, [index])
  const doors = useMemo(() => {
    const d = plan?.[room?.id]?.doors ?? {}
    return Object.entries(d)
      .map(([id, at]) => ({ to: rooms.findIndex((r) => r.id === id), at }))
      .filter((x) => x.to >= 0)
      .map((x) => ({ ...x, name: rooms[x.to].name }))
  }, [plan, room, rooms])
  useEffect(() => { hots.current.length = narrow ? 0 : doors.filter((d) => d.at[1] < 80).length }, [doors, narrow])
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __walk: { pose: pose.current, limits: WALK } })
  }, [])

  const goRoom = useCallback((i: number) => {
    setIndex(((i % rooms.length) + rooms.length) % rooms.length)
    // Each photo has its own camera point: arrive at it, facing the photo.
    Object.assign(pose.current, { yaw: 0, pitch: -3, fov: WALK.fov.start, free: false })
  }, [rooms.length])

  const clipCache = useRef(new Map<string, Promise<string | null>>())
  /** An optional transition video for this pair of rooms, if one has been put in public/. */
  const findClip = useCallback((from: string, to: string) => {
    const url = `/generated/transitions/${set}/${from}__${to}.mp4`
    let p = clipCache.current.get(url)
    if (!p) {
      p = fetch(url, { method: 'HEAD' })
        .then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('video') ? url : null))
        .catch(() => null)
      clipCache.current.set(url, p)
    }
    return p
  }, [set])

  const gliding = useRef(false)
  const glideRef = useRef<(i: number) => void>(() => {})
  /**
   * Step into another room. Through a door: turn toward the doorway and dolly into it (with a little
   * blur), switch, then arrive slightly zoomed in and ease out, as if stepping in.
   */
  const glideTo = useCallback(async (raw: number) => {
    if (gliding.current) return
    const i = ((raw % rooms.length) + rooms.length) % rooms.length
    const fromRoom = rooms[indexRef.current]
    const toRoom = rooms[i]
    if (!fromRoom || !toRoom || i === indexRef.current) return
    gliding.current = true
    setTrail((t) => (t.at(-1) === fromRoom.id ? [...t, toRoom.id] : [fromRoom.id, toRoom.id]).slice(-6))
    const door = plan?.[fromRoom.id]?.doors[toRoom.id]
    const p = pose.current
    const canvas = wrap.current
    let dolly = true
    const layer = hotLayer.current
    if (layer) layer.style.opacity = '0'
    const finish = () => {
      dolly = false
      if (canvas) canvas.style.filter = ''
      if (layer) window.setTimeout(() => { layer.style.opacity = '1' }, WALK.glide.arriveMs)
      goRoom(i)
      // arrive: start a little zoomed in, ease out to the normal view
      const a0 = performance.now()
      p.fov = WALK.fov.start - WALK.glide.arriveZoom
      const ease = (t: number) => {
        const k = Math.min(1, (t - a0) / WALK.glide.arriveMs)
        p.fov = WALK.fov.start - WALK.glide.arriveZoom * (1 - k) * (1 - k)
        if (k < 1 && indexRef.current === i) requestAnimationFrame(ease)
      }
      requestAnimationFrame(ease)
      window.setTimeout(() => {
        p.fov = WALK.fov.start
        gliding.current = false
        const nxt = queue.current.shift()
        if (nxt !== undefined) window.setTimeout(() => glideRef.current(nxt), WALK.glide.hopPause)
      }, WALK.glide.arriveMs)
    }
    const video = await findClip(fromRoom.id, toRoom.id)
    if (video) {
      dolly = false
      clipDone.current = () => { setClip(null); clipDone.current = null; finish() }
      setClip(video)
      return
    }
    // dolly toward the doorway (or straight ahead when the rooms are not next to each other)
    const tanX = Math.tan((WALK.photoFov / 2) * DEG)
    const toYaw = door && door[1] < 80 ? Math.atan((door[0] / 100 - 0.5) * 2 * tanX) / DEG : p.yaw
    const toPitch = door && door[1] < 80 ? Math.atan((0.5 - door[1] / 100) * 2 * (tanX / WALK.photoAspect)) / DEG : p.pitch
    const back = !!door && door[1] >= 80
    const y0 = p.yaw, x0 = p.pitch, f0 = p.fov
    const f1 = back ? f0 + 6 : Math.max(14, f0 - WALK.glide.fov)
    p.free = true
    const t0 = performance.now()
    const step = (t: number) => {
      if (!dolly) return
      const k = Math.min(1, (t - t0) / WALK.glide.ms)
      const e = k * k * (3 - 2 * k)
      p.yaw = y0 + (toYaw - y0) * Math.min(1, e * 1.6)
      p.pitch = x0 + (toPitch - x0) * Math.min(1, e * 1.6)
      p.fov = f0 + (f1 - f0) * e * e
      if (canvas) canvas.style.filter = `blur(${(WALK.glide.blur * e * e).toFixed(2)}px)`
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    // a timer, not the animation frame, switches the room, so it happens even if frames are throttled
    window.setTimeout(finish, WALK.glide.ms)
  }, [findClip, goRoom, plan, rooms])

  useEffect(() => { glideRef.current = glideTo }, [glideTo])

  /** Walk to any room through the rooms in between (used by the floor plan and the number keys). */
  const travelTo = useCallback((target: number) => {
    const from = rooms[indexRef.current]?.id
    const to = rooms[target]?.id
    if (!from || !to || from === to || gliding.current) return
    const path = plan ? roomPath(plan, from, to) : [from, to]
    const steps = path.slice(1).map((id) => rooms.findIndex((r) => r.id === id)).filter((x) => x >= 0)
    queue.current = steps.slice(1)
    glideTo(steps[0] ?? target)
  }, [glideTo, plan, rooms])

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
      if (/^Digit[1-9]$/.test(e.code)) { const n = Number(e.code.slice(5)) - 1; if (n < rooms.length) travelTo(n) }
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
  }, [goRoom, glideTo, travelTo, index, rooms.length])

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
    <div className="dark-scope fixed inset-0 bg-black select-none">
      <div
        ref={wrap}
        style={{ touchAction: 'none' }}
        className={`absolute inset-0 ${locked ? 'cursor-none' : 'cursor-grab active:cursor-grabbing'}`}
        onClick={() => {
          // Desktop: click to capture the mouse (Esc releases). Touch: drag to look.
          if (locked) {
            // looking with the mouse: clicking near a doorway arrow (the dot) walks through it
            const w = wrap.current!.clientWidth / 2, hgt = wrap.current!.clientHeight / 2
            const near = hots.current.filter((h) => h?.el && h.on && h.at[1] < 80).sort((a, b) => Math.hypot(a.sx - w, a.sy - hgt) - Math.hypot(b.sx - w, b.sy - hgt))[0]
            if (near && Math.hypot(near.sx - w, near.sy - hgt) < 90) glideTo(near.to)
          }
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
          <Scene room={room} pose={pose} hots={hots} onReady={onReady} />
        </Canvas>
      </div>

      {/* doorway arrows, placed on the doors by the scene each frame */}
      <div ref={hotLayer} className="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-300">
        {!narrow && doors.filter((d) => d.at[1] < 80).map((d, k) => (
          <button
            key={`${room.id}-${d.to}`}
            ref={(el) => { hots.current[k] = { ...d, el, sx: 0, sy: 0, on: false } }}
            onClick={() => glideTo(d.to)}
            style={{ opacity: 0 }}
            className="group absolute top-0 left-0 inline-flex items-center gap-1.5 rounded-full border border-gold/70 bg-black/55 py-1.5 pr-3 pl-1.5 text-xs font-semibold text-white shadow-[0_0_24px_rgba(212,175,106,0.55)] backdrop-blur transition-[opacity,background-color] duration-300 hover:bg-gold hover:text-ink"
          >
            <span className="relative grid h-6 w-6 place-items-center rounded-full bg-gold text-ink">
              <span className="absolute inset-0 animate-ping rounded-full bg-gold/60" />
              <ArrowUpRight size={14} className="relative" />
            </span>
            {d.name}
          </button>
        ))}
      </div>
      {/* doors behind the camera: a back arrow at the bottom */}
      <div className="pointer-events-none absolute inset-x-0 bottom-24 flex flex-wrap justify-center gap-2 px-3 sm:bottom-8">
        {narrow && doors.filter((d) => d.at[1] < 80).map((d) => (
          <button key={d.to} onClick={() => glideTo(d.to)} className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-gold/70 bg-black/60 py-1.5 pr-3 pl-1.5 text-xs font-semibold text-white shadow-[0_0_18px_rgba(212,175,106,0.45)] backdrop-blur">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-gold text-ink"><ArrowUpRight size={12} /></span> {d.name}
          </button>
        ))}
        {doors.filter((d) => d.at[1] >= 80).map((d) => (
          <button key={d.to} onClick={() => glideTo(d.to)} className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur transition hover:border-gold hover:text-gold">
            <ArrowDown size={14} /> Behind you: {d.name}
          </button>
        ))}
      </div>

      {/* optional transition clip between two rooms */}
      {clip && (
        <video
          key={clip}
          src={clip}
          autoPlay
          muted
          playsInline
          onEnded={() => clipDone.current?.()}
          onError={() => clipDone.current?.()}
          className="absolute inset-0 z-10 h-full w-full bg-black object-cover"
        />
      )}

      {/* vignette softens the edges, where the projection stretches most */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.65)_100%)]" />
      {locked && <div className="pointer-events-none absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80" />}

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={exit} className={btn}><X size={16} /> Exit</button>
          <span className="max-w-[55vw] truncate rounded-xl border border-amber-400/40 bg-black/55 px-3 py-2 text-[10px] font-semibold text-amber-300 backdrop-blur sm:max-w-none sm:text-xs">
            Explore inside · {AI_LABEL}
          </span>
        </div>
        <button onClick={() => setMapOpen((o) => !o)} className={btn} aria-label="Rooms"><MapIcon size={16} /> <span className="hidden sm:inline">Rooms</span></button>
      </div>

      {/* rooms list (minimap) */}
      <AnimatePresence>
        {mapOpen && (
          <motion.nav initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="absolute top-20 right-4 max-h-[calc(100svh-11rem)] w-52 overflow-y-auto rounded-2xl border border-white/10 bg-black/70 p-2 backdrop-blur-md">
            {plan && <FloorPlan plan={plan} rooms={rooms} current={room.id} trail={trail} onPick={travelTo} />}
            {rooms.map((r, i) => (
              <button key={r.id} onClick={() => goRoom(i)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${i === index ? 'bg-gold/15 text-gold' : 'text-zinc-300 hover:bg-white/5'}`}>
                <img {...imgSet(r.src, '44px')} alt="" className="h-7 w-11 rounded object-cover" loading="lazy" />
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
          <motion.p key={room.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="font-display text-3xl text-white drop-shadow-lg sm:text-6xl">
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
            <div className="max-w-md rounded-3xl border border-line bg-panel/95 p-5 text-sm text-zinc-300 shadow-2xl md:p-6">
              <p className="font-display text-2xl text-white">Explore inside</p>
              <ul className="mt-4 space-y-2 text-sm md:hidden">
                <li><b className="text-white">Drag</b> with one finger to look around</li>
                <li><b className="text-white">Pinch</b> to zoom in and out</li>
                <li><b className="text-white">Tap a glowing doorway</b> or a room button to walk there</li>
                <li><b className="text-white">Swipe with two fingers</b>, or use the arrows, for the next room</li>
              </ul>
              <div className="mt-4 hidden grid-cols-2 gap-3 text-xs md:grid">
                <div className="rounded-xl border border-line bg-ink p-3">
                  <Keyboard size={16} className="mb-2 text-gold" />
                  <b className="text-white">A / D</b> turn · <b className="text-white">W / S</b> look up / down · <b className="text-white">Click a glowing doorway</b> to walk through · <b className="text-white">Space</b> / <b className="text-white">E</b> next room · <b className="text-white">Shift+Space</b> / <b className="text-white">Q</b> previous · <b className="text-white">1–{rooms.length}</b> or the floor plan: walk there · <b className="text-white">+ / −</b> zoom · <b className="text-white">R</b> reset view
                </div>
                <div className="rounded-xl border border-line bg-ink p-3">
                  <MousePointer2 size={16} className="mb-2 text-gold" />
                  <b className="text-white">Click</b> to look with the mouse, <b className="text-white">Esc</b> to free it. <b className="text-white">Scroll</b> to zoom. <b className="text-white">Two-finger swipe</b> sideways (touchpad or screen) for the next photo. On touch, drag to look and pinch to zoom.
                </div>
              </div>
              <p className="mt-4 text-[11px] text-zinc-500">Each room is one photo seen from where it was taken; the doorways and floor plan join them into one home. The photos are never stretched.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!ready && <div className="absolute inset-0 grid place-items-center text-zinc-400">Loading the rooms…</div>}
    </div>
  )
}
