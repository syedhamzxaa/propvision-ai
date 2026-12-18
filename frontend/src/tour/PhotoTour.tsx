import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import type { PanoHotspot, PanoNode, PhotoTour as PhotoTourDef } from './config'

const DEG = Math.PI / 180
const FADE_MS = 650

/** Generated equirectangular test panorama ('dev:<label>'), used only for development. */
function devPanorama(label: string) {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 1024
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 1024)
  g.addColorStop(0, '#dfe8f0')
  g.addColorStop(0.5, '#c9b8a2')
  g.addColorStop(1, '#6d5a48')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 2048, 1024)
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  ctx.fillStyle = '#1b1b1b'
  ctx.font = 'bold 34px sans-serif'
  ctx.textAlign = 'center'
  for (let yaw = -180; yaw < 180; yaw += 30) {
    const x = ((yaw + 180) / 360) * 2048
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, 1024)
    ctx.stroke()
    ctx.fillText(`${yaw}°`, x + 40, 560)
  }
  ctx.font = 'bold 72px sans-serif'
  ctx.fillText(label, 1024, 470)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const cache = new Map<string, Promise<THREE.Texture>>()
function loadPano(url: string, gl: THREE.WebGLRenderer): Promise<THREE.Texture> {
  let p = cache.get(url)
  if (!p) {
    p = url.startsWith('dev:')
      ? Promise.resolve(devPanorama(url.slice(4)))
      : new THREE.TextureLoader().loadAsync(url).then((t) => {
          t.colorSpace = THREE.SRGBColorSpace
          t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
          t.minFilter = THREE.LinearFilter
          t.generateMipmaps = false
          return t
        })
    cache.set(url, p)
  }
  return p
}

/** Direction for (yaw, pitch) degrees where yaw 0 = panorama centre (-z), positive = right. */
function dir(yawDeg: number, pitchDeg: number, r: number) {
  const y = yawDeg * DEG
  const p = pitchDeg * DEG
  return new THREE.Vector3(Math.sin(y) * Math.cos(p) * r, Math.sin(p) * r, -Math.cos(y) * Math.cos(p) * r)
}

function angleDiff(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180)
}

interface View {
  yaw: number // degrees, positive = right
  pitch: number
  fov: number
}

export interface RoomDims {
  width: number
  depth: number
  height: number
  /** Camera height of the original 360° capture above the floor. */
  eye: number
  /** How far (m) the visitor may walk from the capture point before stretching gets bad. */
  walk: number
}

export function roomDims(node: PanoNode): RoomDims {
  const r = node.room ?? {}
  return { width: r.width ?? 6, depth: r.depth ?? 6, height: r.height ?? 2.8, eye: r.eye ?? 1.55, walk: r.walk ?? 1.3 }
}

const BOX_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

// Box projection: each point of the room-sized box samples the panorama in the direction it was
// seen from the capture point, so moving the camera inside the box gives real parallax.
const BOX_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uCenter;
uniform float uOpacity;
varying vec3 vWorld;
const float PI = 3.141592653589793;
void main() {
  vec3 d = normalize(vWorld - uCenter);
  float yaw = atan(d.x, -d.z);
  float pitch = asin(clamp(d.y, -1.0, 1.0));
  vec2 uv = vec2(0.5 + yaw / (2.0 * PI), 0.5 + pitch / PI);
  gl_FragColor = vec4(texture2D(uMap, uv).rgb, uOpacity);
  #include <colorspace_fragment>
}`

function PanoBox({ texture, dims, offset, opacity, order }: { texture: THREE.Texture; dims: RoomDims; offset: THREE.Vector3; opacity: number; order: number }) {
  const geo = useMemo(() => new THREE.BoxGeometry(dims.width, dims.height, dims.depth), [dims.width, dims.height, dims.depth])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: texture }, uCenter: { value: new THREE.Vector3() }, uOpacity: { value: 1 } },
        vertexShader: BOX_VERT,
        fragmentShader: BOX_FRAG,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      }),
    [texture],
  )
  mat.uniforms.uCenter.value.copy(offset)
  mat.uniforms.uOpacity.value = opacity
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  return <mesh geometry={geo} material={mat} position={[offset.x, offset.y + dims.height / 2 - dims.eye, offset.z]} renderOrder={order} />
}

function Hotspot({ h, name, dims, onGo, dragged }: { h: PanoHotspot; name: string; dims: RoomDims; onGo: (to: string) => void; dragged: () => boolean }) {
  const pos = useMemo(() => {
    const d = Math.min(dims.walk + 0.5, Math.min(dims.width, dims.depth) / 2 - 0.3)
    return dir(h.yaw, 0, d).setY(-dims.eye + 0.02)
  }, [h, dims])
  const [hover, setHover] = useState(false)
  return (
    <group position={pos}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={10}
        onClick={(e) => {
          e.stopPropagation()
          if (!dragged()) onGo(h.to)
        }}
        onPointerOver={() => { setHover(true); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = '' }}
      >
        {/* Invisible disc: a generous click target (the ring itself has a hole in the middle) */}
        <circleGeometry args={[0.75, 32]} />
        <meshBasicMaterial visible={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={10} raycast={() => null}>
        <ringGeometry args={[0.32, 0.46, 40]} />
        <meshBasicMaterial color={hover ? '#d9b26f' : '#ffffff'} transparent opacity={hover ? 0.95 : 0.75} side={THREE.DoubleSide} depthTest={false} />
      </mesh>
      <Html center position={[0, 0.45, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
        <span className="rounded-full bg-black/60 px-2.5 py-1 text-xs whitespace-nowrap text-white backdrop-blur">{name}</span>
      </Html>
    </group>
  )
}

function Scene({ tour, nodeId, view, pos, onGo, dragged, onLoaded, onError }: {
  tour: PhotoTourDef
  nodeId: string
  view: RefObject<View>
  pos: RefObject<THREE.Vector3>
  onGo: (to: string) => void
  dragged: () => boolean
  onLoaded: () => void
  onError: (m: string) => void
}) {
  const { camera, gl, scene, raycaster } = useThree()
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __panoScene: { camera, scene, raycaster, gl } })
  }, [camera, scene, raycaster, gl])
  const byId = useMemo(() => new Map(tour.nodes.map((n) => [n.id, n])), [tour])
  const [current, setCurrent] = useState<{ node: PanoNode; tex: THREE.Texture } | null>(null)
  const [previous, setPrevious] = useState<{ node: PanoNode; tex: THREE.Texture } | null>(null)
  const [fade, setFade] = useState(1)
  const fadeStart = useRef(0)
  const first = useRef(true)
  const currentRef = useRef<{ node: PanoNode; tex: THREE.Texture } | null>(null)
  // Where the previous room is drawn during the crossfade, so the old view does not jump.
  const prevOffset = useRef(new THREE.Vector3())
  const zero = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const node = byId.get(nodeId)
    if (!node) return
    let alive = true
    loadPano(node.image, gl)
      .then((tex) => {
        if (!alive) return
        const next = { node, tex }
        prevOffset.current.copy(pos.current).multiplyScalar(-1)
        pos.current.set(0, 0, 0)
        setPrevious(currentRef.current)
        currentRef.current = next
        setCurrent(next)
        fadeStart.current = performance.now()
        setFade(0)
        if (first.current) {
          first.current = false
          onLoaded()
        }
        // Preload neighbours for instant moves.
        node.hotspots.forEach((h) => {
          const n = byId.get(h.to)
          if (n) void loadPano(n.image, gl).catch(() => {})
        })
      })
      .catch(() => alive && onError(`Could not load the panorama for "${node.name}".`))
    return () => {
      alive = false
    }
  }, [nodeId, byId, gl, pos, onLoaded, onError])

  useFrame(() => {
    const v = view.current
    const cam = camera as THREE.PerspectiveCamera
    if (cam.fov !== v.fov) {
      cam.fov = v.fov
      cam.updateProjectionMatrix()
    }
    cam.rotation.set(v.pitch * DEG, -v.yaw * DEG, 0, 'YXZ')
    cam.position.copy(pos.current)
    if (fade < 1) setFade(Math.min(1, (performance.now() - fadeStart.current) / FADE_MS))
  })

  if (!current) return null
  return (
    <>
      {previous && fade < 1 && <PanoBox texture={previous.tex} dims={roomDims(previous.node)} offset={prevOffset.current} opacity={1} order={0} />}
      <PanoBox texture={current.tex} dims={roomDims(current.node)} offset={zero} opacity={previous ? fade : 1} order={1} />
      {fade >= 1 &&
        current.node.hotspots.map((h) => (
          <Hotspot key={h.to + h.yaw} h={h} name={byId.get(h.to)?.name ?? h.to} dims={roomDims(current.node)} onGo={onGo} dragged={dragged} />
        ))}
    </>
  )
}

/**
 * Real 360° photo tour you can walk in: each room's photo is projected onto a room-sized box, so
 * W A S D moves you around inside it with parallax. Walking into a doorway (floor ring) or clicking
 * a ring enters the next room; Backspace goes back. Drag (or arrow keys) to look around.
 */
export default function PhotoTour({ tour, active, onNode, onLoaded, onError }: {
  tour: PhotoTourDef
  active: boolean
  onNode: (node: PanoNode) => void
  onLoaded: () => void
  onError: (message: string) => void
}) {
  const byId = useMemo(() => new Map(tour.nodes.map((n) => [n.id, n])), [tour])
  const [nodeId, setNodeId] = useState(tour.start)
  const historyRef = useRef<string[]>([])
  const view = useRef<View>({ yaw: byId.get(tour.start)?.yaw ?? 0, pitch: -5, fov: 75 })
  const drag = useRef({ down: false, x: 0, y: 0, moved: 0 })
  const keys = useRef(new Set<string>())
  const pos = useRef(new THREE.Vector3())
  const activeRef = useRef(active)
  activeRef.current = active

  const go = useCallback((to: string) => {
    const target = byId.get(to)
    if (!target) return
    setNodeId((cur) => {
      if (cur !== to) historyRef.current.push(cur)
      return to
    })
    // Keep facing roughly the same way unless the node defines an arrival direction.
    if (target.yaw !== undefined) view.current.yaw = target.yaw
  }, [byId])

  useEffect(() => {
    const n = byId.get(nodeId)
    if (n) onNode(n)
  }, [nodeId, byId, onNode])

  useEffect(() => {
    const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']
    const down = (e: KeyboardEvent) => {
      if (!activeRef.current) return
      if (MOVE.includes(e.code)) {
        e.preventDefault()
        keys.current.add(e.code)
      } else if (e.code === 'Backspace') {
        e.preventDefault()
        const prev = historyRef.current.pop()
        if (prev) setNodeId(prev)
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const blur = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    let raf = 0
    let last = performance.now()
    let entering = false
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const k = keys.current
      const node = byId.get(nodeIdRef.current)
      if (activeRef.current && node) {
        view.current.yaw += (Number(k.has('ArrowRight')) - Number(k.has('ArrowLeft'))) * 80 * dt
        const fwd = Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown'))
        const side = Number(k.has('KeyD')) - Number(k.has('KeyA'))
        if (fwd || side) {
          const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 2.4 : 1.3) * dt
          const y = view.current.yaw * DEG
          const p = pos.current
          const len = Math.hypot(fwd, side)
          p.x += ((Math.sin(y) * fwd + Math.cos(y) * side) / len) * speed
          p.z += ((-Math.cos(y) * fwd + Math.sin(y) * side) / len) * speed
          const dims = roomDims(node)
          // Stay inside the room and close enough to the capture point that the photo holds up.
          p.x = THREE.MathUtils.clamp(p.x, -dims.width / 2 + 0.4, dims.width / 2 - 0.4)
          p.z = THREE.MathUtils.clamp(p.z, -dims.depth / 2 + 0.4, dims.depth / 2 - 0.4)
          const r = Math.hypot(p.x, p.z)
          if (r > dims.walk) p.multiplyScalar(dims.walk / r)
          // Walking to the edge towards a doorway takes you through it.
          if (!entering && r >= dims.walk * 0.95) {
            const bearing = Math.atan2(p.x, -p.z) / DEG
            const door = node.hotspots.find((h) => angleDiff(h.yaw, bearing) < 28)
            if (door) {
              entering = true
              go(door.to)
              setTimeout(() => { entering = false }, 800)
            }
          }
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      cancelAnimationFrame(raf)
    }
  }, [byId, go])

  const nodeIdRef = useRef(nodeId)
  nodeIdRef.current = nodeId

  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __pano: { view: view.current, pos: pos.current, keys: keys.current, go } })
  }, [go])

  return (
    <div
      className="absolute inset-0 isolate cursor-grab active:cursor-grabbing"
      onPointerDown={(e) => {
        drag.current = { down: true, x: e.clientX, y: e.clientY, moved: 0 }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d.down || !activeRef.current) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        d.x = e.clientX
        d.y = e.clientY
        d.moved += Math.abs(dx) + Math.abs(dy)
        const k = view.current.fov / 900
        view.current.yaw -= dx * k * 1.6
        view.current.pitch = THREE.MathUtils.clamp(view.current.pitch + dy * k * 1.6, -85, 85)
      }}
      onPointerUp={() => { drag.current.down = false }}
      onPointerLeave={() => { drag.current.down = false }}
      onWheel={(e) => {
        view.current.fov = THREE.MathUtils.clamp(view.current.fov + e.deltaY * 0.03, 40, 90)
      }}
    >
      <Canvas dpr={[1, 1.5]} camera={{ fov: 75, near: 0.05, far: 50, position: [0, 0, 0] }} gl={{ antialias: false }}>
        <Scene
          tour={tour}
          nodeId={nodeId}
          view={view}
          pos={pos}
          onGo={go}
          dragged={() => drag.current.moved > 6}
          onLoaded={onLoaded}
          onError={onError}
        />
      </Canvas>
    </div>
  )
}
