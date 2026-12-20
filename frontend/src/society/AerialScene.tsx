import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { formatPKR } from '../lib/api'
import type { BuildingSummary } from '../lib/society'

/**
 * Photoreal 2.5D society view: the owner's aerial photo on a plane displaced by a depth map,
 * with a gently limited orbit (yaw ±20°, pitch ±10°), zoom (up to about 1:1 of the photo) and pan.
 * Building outlines are traced polygons in image-percent coordinates (buildings.json).
 */

/** One camera angle of the society: photo, depth map and traced building outlines. */
export interface SceneMeta {
  id: string
  label: string
  image: string
  source: string
  depth: string
  amp: number
  buildings: { id: string; polygons: [number, number][][] }[]
}

const PLANE_W = 16
const PLANE_H = 9
const FOV = 32
const SEG_X = 192
const SEG_Y = 108
/** Lighter rendering on phones and low-end devices (same rule as the photo size). */
const LIGHT = typeof window !== 'undefined' && (window.innerWidth <= 900 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4)
const YAW_MAX = THREE.MathUtils.degToRad(20)
const PITCH_MAX = THREE.MathUtils.degToRad(10)

type Pt = [number, number]

function inside(p: Pt, poly: Pt[]) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

function useImageData(src: string) {
  const [data, setData] = useState<ImageData | null>(null)
  useEffect(() => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      setData(ctx.getImageData(0, 0, img.width, img.height))
    }
    img.src = src
  }, [src])
  return data
}

function sampleDepth(d: ImageData, u: number, v: number) {
  const x = Math.min(d.width - 1, Math.max(0, Math.round(u * (d.width - 1))))
  const y = Math.min(d.height - 1, Math.max(0, Math.round((1 - v) * (d.height - 1))))
  return d.data[(y * d.width + x) * 4] / 255
}

/** Percent coords (x right, y down) -> world point on the displaced plane. */
function toWorld(d: ImageData, px: number, py: number, AMP: number) {
  const u = px / 100
  const v = 1 - py / 100
  return new THREE.Vector3((u - 0.5) * PLANE_W, (v - 0.5) * PLANE_H, sampleDepth(d, u, v) * AMP)
}

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const fragment = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D mask;
  uniform float focus;
  uniform vec2 texel;
  uniform float sharp;
  uniform float time;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(map, vUv).rgb;
    // Zoomed in, a light unsharp mask (clamped, so no halos) and fine grain make the
    // photo read crisp and photographic instead of smeared.
    if (sharp > 0.001) {
      vec3 blur = (texture2D(map, vUv + vec2(texel.x, 0.0)).rgb + texture2D(map, vUv - vec2(texel.x, 0.0)).rgb
                 + texture2D(map, vUv + vec2(0.0, texel.y)).rgb + texture2D(map, vUv - vec2(0.0, texel.y)).rgb) * 0.25;
      col += clamp((col - blur) * sharp, -0.05, 0.05);
      float n = fract(sin(dot(gl_FragCoord.xy + time * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += n * 0.018 * min(sharp, 1.0);
    }
    vec4 m = texture2D(mask, vUv);
    float fill = m.r;
    float edge = m.g;
    // Spotlight the hovered building: dim the rest a little, warm glow + gold outline on it.
    col *= mix(1.0, 0.62 + 0.38 * fill, focus);
    col += vec3(1.0, 0.78, 0.42) * (fill * 0.10 + edge * 0.85) * focus;
    // Soft cinematic vignette.
    float vig = smoothstep(0.95, 0.35, distance(vUv, vec2(0.5)));
    col *= mix(0.78, 1.0, vig);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

/** Lets the page drive the camera: walk-around nudges, zoom keys and the guided tour. */
export interface SceneControl {
  /** Swing the camera sideways and in (a parallax push before switching angle). */
  nudge: (dir: number) => void
  zoomBy: (f: number) => void
  /** Slowly frame a building (or the whole view when null) at this zoom, for the tour. */
  frame: (id: string | null, zoom: number) => void
  /** Keep the idle sway off (tour running). */
  hold: (on: boolean) => void
  /** Follow a two-finger swipe live: -1..1 of the full sideways swing (0 springs back). */
  peek: (f: number) => void
  /** The frame on screen right now, for the glide to the next angle. */
  snapshot: () => string | null
  /** Swing away to the side and in, as the next angle takes over. */
  swingOut: (dir: number) => void
}

interface ViewState {
  yaw: number
  pitch: number
  zoom: number
  pan: THREE.Vector2
}

function Photo({
  meta,
  summaries,
  hovered,
  setHovered,
  onEnter,
  interactive,
  allowWheel,
  idleSway,
  intro,
  enterFrom = 0,
  onReady,
  control,
  onEdge,
  onSwipe,
}: {
  onReady?: () => void
  control?: React.MutableRefObject<SceneControl | null>
  onEdge?: (dir: number) => void
  /** A quick one-finger flick sideways on a touchscreen (changes the angle). */
  onSwipe?: (dir: number) => void
  intro: boolean
  enterFrom?: number
  meta: SceneMeta
  summaries: Map<string, BuildingSummary>
  hovered: string | null
  setHovered: (id: string | null) => void
  onEnter: (id: string) => void
  interactive: boolean
  allowWheel: boolean
  idleSway: boolean
}) {
  const depth = useImageData(meta.depth)
  const AMP = meta.amp
  const { camera, gl, size, scene } = useThree()
  // Dev-only hook for measuring render cost from the console.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__society = { gl, scene, camera }
  }, [gl, scene, camera])
  const [tex, setTex] = useState<THREE.Texture | null>(null)
  const sheet = useRef<THREE.Mesh>(null)

  useEffect(() => {
    new THREE.TextureLoader().load(meta.image, (t) => {
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = Math.min(LIGHT ? 4 : 8, gl.capabilities.getMaxAnisotropy())
      setTex(t)
    })
  }, [meta.image, gl])

  // Displace the plane on the CPU so raycasts match exactly what is drawn.
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(PLANE_W, PLANE_H, SEG_X, SEG_Y)
    if (depth) {
      const pos = g.attributes.position as THREE.BufferAttribute
      const uv = g.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) pos.setZ(i, sampleDepth(depth, uv.getX(i), uv.getY(i)) * AMP)
      pos.needsUpdate = true
      g.computeBoundingSphere()
    }
    return g
  }, [depth, AMP])

  // Highlight mask: R = soft fill, G = outline.
  const mask = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1344
    c.height = 756
    const t = new THREE.CanvasTexture(c)
    return { canvas: c, texture: t }
  }, [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { map: { value: null }, mask: { value: mask.texture }, focus: { value: 0 }, texel: { value: new THREE.Vector2(1 / 3840, 1 / 2160) }, sharp: { value: 0 }, time: { value: 0 } },
        vertexShader: vertex,
        fragmentShader: fragment,
      }),
    [mask.texture],
  )
  useEffect(() => {
    material.uniforms.map.value = tex
    const img = tex?.image as HTMLImageElement | undefined
    if (img?.width) material.uniforms.texel.value.set(1 / img.width, 1 / img.height)
  }, [tex, material])

  useEffect(() => {
    const { canvas, texture } = mask
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const b = meta.buildings.find((x) => x.id === hovered)
    if (b) {
      const path = (poly: Pt[]) => {
        ctx.beginPath()
        poly.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, (x / 100) * canvas.width, (y / 100) * canvas.height))
        ctx.closePath()
      }
      ctx.globalCompositeOperation = 'lighter'
      ctx.filter = 'blur(10px)'
      ctx.fillStyle = '#ff0000'
      b.polygons.forEach((p) => {
        path(p)
        ctx.fill()
      })
      ctx.filter = 'blur(1.2px)'
      ctx.strokeStyle = '#00ff00'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      b.polygons.forEach((p) => {
        path(p)
        ctx.stroke()
      })
      // Cut out buildings standing in front of this one, so only what you see of it lights up.
      const base = (x: { polygons: Pt[][] }) => Math.max(...x.polygons.flat().map((q) => q[1]))
      ctx.filter = 'none'
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = '#000'
      meta.buildings
        .filter((o) => o.id !== b.id && base(o) > base(b))
        .forEach((o) =>
          o.polygons.forEach((p) => {
            path(p)
            ctx.fill()
          }),
        )
      ctx.globalCompositeOperation = 'source-over'
    }
    texture.needsUpdate = true
  }, [hovered, meta.buildings, mask])

  // Hit-testing order: nearest building (lowest base in the photo) first.
  const order = useMemo(
    () =>
      [...meta.buildings].sort(
        (a, b) => Math.max(...b.polygons.flat().map((p) => p[1])) - Math.max(...a.polygons.flat().map((p) => p[1])),
      ),
    [meta.buildings],
  )
  const hit = (uv: THREE.Vector2 | undefined) => {
    if (!uv) return null
    const p: Pt = [uv.x * 100, (1 - uv.y) * 100]
    return order.find((b) => b.polygons.some((poly) => inside(p, poly)))?.id ?? null
  }

  /* ---------------- camera rig ---------------- */
  const view = useRef<ViewState>(
    enterFrom
      ? { yaw: enterFrom * YAW_MAX, pitch: THREE.MathUtils.degToRad(2), zoom: 1.25, pan: new THREE.Vector2(0, 0) } // swings in from the side
      : intro
        ? { yaw: THREE.MathUtils.degToRad(9), pitch: THREE.MathUtils.degToRad(4), zoom: 1.3, pan: new THREE.Vector2(0, 0) }
        : { yaw: THREE.MathUtils.degToRad(-4), pitch: 0, zoom: 1.08, pan: new THREE.Vector2(0, 0) },
  )
  const goal = useRef<ViewState>({ yaw: 0, pitch: 0, zoom: 1, pan: new THREE.Vector2(0, 0) })
  const lastInput = useRef(performance.now() - 4000)
  const entering = useRef(false)
  const held = useRef(false)
  const slow = useRef(false)
  const swingUntil = useRef(0) // a gentler spring while gliding between angles

  const baseDistance = () => {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const aspect = size.width / size.height
    // "cover": the photo fills the viewport, with a margin so orbiting never shows its edges.
    return Math.min(PLANE_H / (2 * t), PLANE_W / (2 * t * aspect)) * 0.95
  }
  // Never magnify the photo past about 1:1 on screen: beyond that it only gets softer.
  const maxZoom = () => {
    const img = tex?.image as HTMLImageElement | undefined
    const srcW = img?.width || 3840
    return THREE.MathUtils.clamp(srcW / (size.width * Math.min(window.devicePixelRatio || 1, 2)), 1.5, 2.2)
  }
  const clampGoal = () => {
    const g = goal.current
    g.yaw = THREE.MathUtils.clamp(g.yaw, -YAW_MAX, YAW_MAX)
    g.pitch = THREE.MathUtils.clamp(g.pitch, -PITCH_MAX, PITCH_MAX)
    g.zoom = THREE.MathUtils.clamp(g.zoom, 1, maxZoom())
    const lim = (1 - 1 / g.zoom) * 0.5
    g.pan.x = THREE.MathUtils.clamp(g.pan.x, -lim * PLANE_W, lim * PLANE_W)
    g.pan.y = THREE.MathUtils.clamp(g.pan.y, -lim * PLANE_H, lim * PLANE_H)
  }

  const inertia = useRef({ x: 0, y: 0 })
  const springV = useRef({ yaw: 0, pitch: 0, zoom: 0, px: 0, py: 0 })
  const reduceMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  // Photo corners (inset slightly, since the edge rows are displaced by depth) in screen space.
  const corner = useMemo(() => new THREE.Vector3(), [])
  const covers = () => {
    const ix = PLANE_W * 0.485
    const iy = PLANE_H * 0.485
    const q: [number, number][] = []
    for (const [x, y] of [[-ix, -iy], [ix, -iy], [ix, iy], [-ix, iy]] as const) {
      corner.set(x, y, 0).project(camera)
      if (corner.z > 1) return false
      q.push([corner.x, corner.y])
    }
    // every screen corner (with a hair of margin) must be inside the projected photo
    for (const [sx, sy] of [[-1.01, -1.01], [1.01, -1.01], [1.01, 1.01], [-1.01, 1.01]]) {
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = q[i]
        const [bx, by] = q[(i + 1) % 4]
        if ((bx - ax) * (sy - ay) - (by - ay) * (sx - ax) < 0) return false
      }
    }
    return true
  }

  const ready = useRef(false)
  useFrame((state, dt) => {
    if (!ready.current && tex && depth) {
      ready.current = true
      requestAnimationFrame(() => onReady?.()) // after this frame is on screen
      if (enterFrom) swingUntil.current = performance.now() + 1400
    }
    if (!ready.current) return // hold the starting pose until the photo is there to show
    const v = view.current
    const g = goal.current
    if (idleSway && !reduceMotion && !held.current && !entering.current && performance.now() - lastInput.current > 3500) {
      g.yaw = Math.sin(state.clock.elapsedTime * 0.18) * THREE.MathUtils.degToRad(7)
      g.pitch = Math.sin(state.clock.elapsedTime * 0.11) * THREE.MathUtils.degToRad(3)
    }
    // Momentum after a drag is released.
    const m = inertia.current
    if (Math.abs(m.x) + Math.abs(m.y) > 1e-5) {
      g.yaw -= m.x * dt
      g.pitch += m.y * dt
      const decay = Math.exp(-dt * 5)
      m.x *= decay
      m.y *= decay
      clampGoal()
    }
    // Critically damped springs: moves start and settle softly, never overshoot.
    const omega = entering.current ? 4.2 : slow.current ? 0.9 : performance.now() < swingUntil.current ? 4.6 : 7.5
    const h = Math.min(dt, 1 / 30)
    const sv = springV.current
    const spring = (key: 'yaw' | 'pitch' | 'zoom' | 'px' | 'py', cur: number, to: number, vmax: number) => {
      let vel = sv[key] + (omega * omega * (to - cur) - 2 * omega * sv[key]) * h
      vel = THREE.MathUtils.clamp(vel, -vmax, vmax)
      sv[key] = vel
      return cur + vel * h
    }
    v.yaw = spring('yaw', v.yaw, g.yaw, 2.2)
    v.pitch = spring('pitch', v.pitch, g.pitch, 1.5)
    v.zoom = spring('zoom', v.zoom, g.zoom, 4)
    v.pan.x = spring('px', v.pan.x, g.pan.x, 20)
    v.pan.y = spring('py', v.pan.y, g.pan.y, 12)
    // The photo is one depth-displaced sheet, so a turn while zoomed in smears the side walls of
    // buildings into their neighbours. Keep the relief gentle and flatten it as the camera moves in;
    // the camera path itself is unchanged.
    const flat = 1 / ((1 + Math.max(0, v.zoom - 1) * 2.2) * (1 + (Math.abs(v.yaw) / YAW_MAX) * 1.6 + (Math.abs(v.pitch) / PITCH_MAX) * 0.6))
    if (sheet.current) sheet.current.scale.z = 0.5 * flat
    const yaw = v.yaw
    const pitch = v.pitch
    // Orbiting reveals the photo's edges, so zoom in a touch as the angle grows.
    const coverZoom = 1 + Math.abs(yaw) * 0.6 + Math.abs(pitch) * 0.55
    let r = baseDistance() / (v.zoom * coverZoom)
    const target = new THREE.Vector3(v.pan.x, v.pan.y, AMP * 0.55 * 0.5 * flat)
    const place = (dist: number) => {
      camera.position.set(
        target.x + dist * Math.sin(yaw) * Math.cos(pitch),
        target.y + dist * Math.sin(pitch),
        target.z + dist * Math.cos(yaw) * Math.cos(pitch),
      )
      camera.lookAt(target)
      camera.updateMatrixWorld()
    }
    // Hard guarantee: the photo always fills the screen (no black corners at any angle,
    // pan, zoom or screen shape). If a screen corner would fall outside the photo, move in.
    place(r)
    if (!covers()) {
      let lo = r * 0.3
      let hi = r
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2
        place(mid)
        if (covers()) lo = mid
        else hi = mid
      }
      r = lo
      place(r)
    }
    const eff = baseDistance() / r
    material.uniforms.sharp.value = THREE.MathUtils.clamp((eff - 1.05) * 0.9, 0, 1.1)
    material.uniforms.time.value = state.clock.elapsedTime
    material.uniforms.focus.value += ((hovered ? 1 : 0) - material.uniforms.focus.value) * (1 - Math.exp(-dt * 8))
  })

  /* ---------------- input ---------------- */
  useEffect(() => {
    if (!interactive) return
    const el = gl.domElement
    const pointers = new Map<number, { x: number; y: number }>()
    let pinch = 0
    let panning = false
    let edge = 0
    let vx = 0
    let vy = 0
    let lastMove = 0
    let flick: { x: number; y: number; t: number; id: number } | null = null
    const down = (e: PointerEvent) => {
      inertia.current = { x: 0, y: 0 }
      flick = e.pointerType === 'touch' && pointers.size === 0 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null
      if (pointers.size > 0) flick = null
      vx = vy = 0
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      panning = e.button === 2 || e.shiftKey
      lastInput.current = performance.now()
    }
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId)
      if (!prev) return
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      lastInput.current = performance.now()
      const g = goal.current
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch) g.zoom *= dist / pinch
        pinch = dist
        g.pan.x -= (dx / size.width) * (PLANE_W / g.zoom) * 0.5
        g.pan.y += (dy / size.height) * (PLANE_H / g.zoom) * 0.5
      } else if (panning || (e.pointerType === 'touch' && g.zoom > 1.2)) {
        // touch: once zoomed in, one finger moves the picture instead of turning it
        g.pan.x -= (dx / size.width) * (PLANE_W / g.zoom) * 0.9
        g.pan.y += (dy / size.height) * (PLANE_H / g.zoom) * 0.9
      } else {
        const before = g.yaw
        g.yaw -= dx * 0.0035
        g.pitch += dy * 0.0025
        const now = performance.now()
        const ms = Math.max(8, now - lastMove)
        lastMove = now
        vx = vx * 0.6 + ((dx * 0.0035) / ms) * 1000 * 0.4
        vy = vy * 0.6 + ((dy * 0.0025) / ms) * 1000 * 0.4
        clampGoal()
        // dragging on past the turn limit walks round to the next angle
        if (onEdge && g.yaw === before && Math.abs(g.yaw) >= YAW_MAX - 1e-6) {
          edge += dx
          if (Math.abs(edge) > 140) { onEdge(edge < 0 ? 1 : -1); edge = 0; pointers.clear() }
        } else edge = 0
      }
      clampGoal()
    }
    const up = (e: PointerEvent) => {
      if (flick && flick.id === e.pointerId && onSwipe && pointers.size === 1 && goal.current.zoom <= 1.2) {
        const dx = e.clientX - flick.x
        const dy = e.clientY - flick.y
        if (performance.now() - flick.t < 450 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          flick = null
          pointers.delete(e.pointerId)
          inertia.current = { x: 0, y: 0 }
          onSwipe(dx < 0 ? 1 : -1)
          return
        }
      }
      flick = null
      if (pointers.has(e.pointerId) && pointers.size === 1 && !panning && performance.now() - lastMove < 80 && !reduceMotion) {
        inertia.current = { x: THREE.MathUtils.clamp(vx, -1.2, 1.2), y: THREE.MathUtils.clamp(vy, -0.8, 0.8) }
      }
      vx = vy = 0
      pointers.delete(e.pointerId)
      if (pointers.size < 2) pinch = 0
    }
    const wheel = (e: WheelEvent) => {
      if (!allowWheel) return
      e.preventDefault()
      lastInput.current = performance.now()
      const g = goal.current
      g.zoom *= Math.exp(-e.deltaY * 0.0012)
      clampGoal()
    }
    // page-level wheel handling (two-finger swipe, ctrl+wheel pinch) lives in the explorer
    const ctx = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', ctx)
    el.style.touchAction = allowWheel ? 'none' : 'pan-y'
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('contextmenu', ctx)
    }
  }, [interactive, allowWheel, gl, size, onEdge, onSwipe])

  useEffect(() => {
    if (!control) return
    control.current = {
      nudge: (dir) => {
        lastInput.current = performance.now()
        slow.current = false
        goal.current.yaw = -dir * YAW_MAX
        goal.current.zoom = Math.min(maxZoom(), goal.current.zoom * 1.18)
      },
      zoomBy: (f) => {
        lastInput.current = performance.now()
        slow.current = false
        goal.current.zoom *= f
        clampGoal()
      },
      frame: (id, zoom) => {
        slow.current = true
        const b = id ? meta.buildings.find((x) => x.id === id) : null
        let pan = new THREE.Vector2(0, 0)
        if (b && depth) {
          const pts = b.polygons[0]
          const w = toWorld(depth, pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length, AMP)
          pan = new THREE.Vector2(w.x * 0.6, w.y * 0.6)
        }
        goal.current = { yaw: goal.current.yaw * 0.3, pitch: 0, zoom, pan }
        clampGoal()
      },
      hold: (on) => { held.current = on; if (!on) slow.current = false },
      peek: (f) => {
        lastInput.current = performance.now()
        slow.current = false
        goal.current.yaw = -THREE.MathUtils.clamp(f, -1, 1) * YAW_MAX * 0.7
        goal.current.zoom = Math.min(maxZoom(), Math.max(1, goal.current.zoom, 1 + Math.abs(f) * 0.12))
      },
      swingOut: (dir) => {
        held.current = true
        slow.current = false
        swingUntil.current = performance.now() + 1400
        goal.current.yaw = -dir * YAW_MAX
        goal.current.zoom = Math.min(maxZoom(), Math.max(goal.current.zoom, 1) * 1.25)
      },
      snapshot: () => {
        try {
          gl.render(scene, camera) // the buffer is only readable in the same task as a render
          const src = gl.domElement
          const k = Math.min(1, 1600 / src.width)
          const c = document.createElement('canvas')
          c.width = Math.round(src.width * k)
          c.height = Math.round(src.height * k)
          c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
          return c.toDataURL('image/jpeg', 0.85)
        } catch { return null }
      },
    }
    return () => { control.current = null }
  })

  // Click: cinematic push-in on the building, then hand over to the building view.
  const downAt = useRef({ x: 0, y: 0 })
  const enter = (id: string) => {
    if (!depth || entering.current) return
    const b = meta.buildings.find((x) => x.id === id)
    if (!b) return onEnter(id) // not visible from this angle: go straight in
    const pts = b.polygons[0]
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
    const w = toWorld(depth, cx, cy, AMP)
    entering.current = true
    goal.current = { yaw: 0, pitch: 0, zoom: maxZoom(), pan: new THREE.Vector2(w.x, w.y) }
    clampGoal()
    window.setTimeout(() => onEnter(id), 1100)
  }

  // Exposed so the side list can highlight / enter buildings too.
  useEffect(() => {
    const h = (e: Event) => enter((e as CustomEvent<string>).detail)
    window.addEventListener('society:enter', h)
    return () => window.removeEventListener('society:enter', h)
  })

  const label = useMemo(() => {
    if (!hovered || !depth) return null
    const b = meta.buildings.find((x) => x.id === hovered)
    if (!b) return null
    const top = b.polygons.flat().reduce((a, p) => (p[1] < a[1] ? p : a))
    const xs = b.polygons[0].map((p) => p[0])
    return toWorld(depth, (Math.min(...xs) + Math.max(...xs)) / 2, Math.max(0, top[1] - 1), AMP * 0.5)
  }, [hovered, depth, meta.buildings, AMP])
  const info = hovered ? summaries.get(hovered) : undefined

  if (!tex) return null
  return (
    <>
      <mesh
        ref={sheet}
        geometry={geometry}
        material={material}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          if (!interactive || entering.current) return
          const id = hit(e.uv)
          if (id !== hovered) setHovered(id)
          gl.domElement.style.cursor = id ? 'pointer' : 'grab'
        }}
        onPointerOut={() => {
          if (!entering.current) setHovered(null)
          gl.domElement.style.cursor = ''
        }}
        onPointerDown={(e) => (downAt.current = { x: e.clientX, y: e.clientY })}
        onClick={(e) => {
          if (Math.hypot(e.clientX - downAt.current.x, e.clientY - downAt.current.y) > 6) return // was a drag
          const id = hit(e.uv)
          if (id) enter(id)
        }}
      />
      {label && info && (
        <Html position={label} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="w-60 -translate-y-1/2 rounded-xl border border-gold/50 bg-black/80 p-4 text-left shadow-2xl backdrop-blur-md">
            <p className="text-[10px] font-semibold tracking-[0.25em] text-gold uppercase">
              {info.kind === 'villa' ? `${info.total_units} villa${info.total_units > 1 ? 's' : ''}` : `${info.floors} floors · ${info.total_units} residences`}
            </p>
            <p className="font-display mt-1 text-xl leading-tight text-white">{info.name}</p>
            <p className="mt-2 text-xs text-zinc-300">
              <span className="text-emerald-300">{info.available_units} available</span> · from {formatPKR(info.price_from)}
            </p>
            <p className="mt-2 text-[11px] text-gold">Click to step inside →</p>
          </div>
        </Html>
      )}
    </>
  )
}

export default function AerialScene({
  meta,
  buildings,
  hovered,
  setHovered,
  onEnter,
  interactive = true,
  allowWheel = true,
  idleSway = false,
  intro = true,
  enterFrom = 0,
  onReady,
  control,
  onEdge,
  onSwipe,
}: {
  enterFrom?: number
  onReady?: () => void
  control?: React.MutableRefObject<SceneControl | null>
  onEdge?: (dir: number) => void
  onSwipe?: (dir: number) => void
  intro?: boolean
  meta: SceneMeta
  buildings: BuildingSummary[]
  hovered: string | null
  setHovered: (id: string | null) => void
  onEnter: (id: string) => void
  interactive?: boolean
  allowWheel?: boolean
  idleSway?: boolean
}) {
  const summaries = useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings])
  return (
    <Canvas
      dpr={LIGHT ? [1, 1.25] : [1, 1.75]}
      flat
      camera={{ fov: FOV, near: 0.1, far: 200, position: [0, 0, 30] }}
      gl={{ antialias: !LIGHT, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Photo
        key={meta.id}
        intro={intro}
        enterFrom={enterFrom}
        onReady={onReady}
        meta={meta}
        summaries={summaries}
        hovered={hovered}
        setHovered={setHovered}
        onEnter={onEnter}
        interactive={interactive}
        allowWheel={allowWheel}
        idleSway={idleSway}
        control={control}
        onEdge={onEdge}
        onSwipe={onSwipe}
      />
    </Canvas>
  )
}
