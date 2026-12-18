import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import type { PanoHotspot, PanoNode, PhotoTour as PhotoTourDef } from './config'

const DEG = Math.PI / 180
const RADIUS = 10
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

function PanoSphere({ texture, opacity, radius, order }: { texture: THREE.Texture; opacity: number; radius: number; order: number }) {
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(radius, 64, 40)
    g.scale(-1, 1, 1) // view from inside without mirroring
    return g
  }, [radius])
  return (
    <mesh geometry={geo} rotation={[0, -Math.PI / 2, 0]} renderOrder={order}>
      <meshBasicMaterial map={texture} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function Hotspot({ h, name, onGo, dragged }: { h: PanoHotspot; name: string; onGo: (to: string) => void; dragged: () => boolean }) {
  const pos = useMemo(() => dir(h.yaw, h.pitch ?? -25, RADIUS * 0.6), [h])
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
      <Html center position={[0, 0.55, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
        <span className="rounded-full bg-black/60 px-2.5 py-1 text-xs whitespace-nowrap text-white backdrop-blur">{name}</span>
      </Html>
    </group>
  )
}

function Scene({ tour, nodeId, view, onGo, dragged, onLoaded, onError }: {
  tour: PhotoTourDef
  nodeId: string
  view: RefObject<View>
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

  useEffect(() => {
    const node = byId.get(nodeId)
    if (!node) return
    let alive = true
    loadPano(node.image, gl)
      .then((tex) => {
        if (!alive) return
        const next = { node, tex }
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
  }, [nodeId, byId, gl, onLoaded, onError])

  useFrame(() => {
    const v = view.current
    const cam = camera as THREE.PerspectiveCamera
    if (cam.fov !== v.fov) {
      cam.fov = v.fov
      cam.updateProjectionMatrix()
    }
    cam.rotation.set(v.pitch * DEG, -v.yaw * DEG, 0, 'YXZ')
    if (fade < 1) setFade(Math.min(1, (performance.now() - fadeStart.current) / FADE_MS))
  })

  if (!current) return null
  return (
    <>
      {previous && fade < 1 && <PanoSphere texture={previous.tex} opacity={1} radius={RADIUS} order={0} />}
      <PanoSphere texture={current.tex} opacity={previous ? fade : 1} radius={RADIUS * 0.98} order={1} />
      {fade >= 1 &&
        current.node.hotspots.map((h) => (
          <Hotspot key={h.to + h.yaw} h={h} name={byId.get(h.to)?.name ?? h.to} onGo={onGo} dragged={dragged} />
        ))}
    </>
  )
}

/** Matterport-style 360° photo tour: drag/mouse to look, click floor rings or use W/↑ to move, S/↓ to go back. */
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
    const down = (e: KeyboardEvent) => {
      if (!activeRef.current) return
      const k = e.code
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(k)) e.preventDefault()
      if (k === 'KeyW' || k === 'ArrowUp') {
        const node = byId.get(nodeIdRef.current)
        if (!node?.hotspots.length) return
        const best = [...node.hotspots].sort((a, b) => angleDiff(a.yaw, view.current.yaw) - angleDiff(b.yaw, view.current.yaw))[0]
        if (angleDiff(best.yaw, view.current.yaw) <= 70) go(best.to)
      } else if (k === 'KeyS' || k === 'ArrowDown') {
        const prev = historyRef.current.pop()
        if (prev) setNodeId(prev)
      } else {
        keys.current.add(k)
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    let raf = 0
    let last = performance.now()
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      const k = keys.current
      const turn = (Number(k.has('ArrowRight') || k.has('KeyD')) - Number(k.has('ArrowLeft') || k.has('KeyA'))) * 70 * dt
      view.current.yaw += turn
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      cancelAnimationFrame(raf)
    }
  }, [byId, go])

  const nodeIdRef = useRef(nodeId)
  nodeIdRef.current = nodeId

  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(window, { __pano: { view: view.current, go } })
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
      <Canvas dpr={[1, 1.5]} camera={{ fov: 75, near: 0.1, far: 50, position: [0, 0, 0] }} gl={{ antialias: false }}>
        <Scene
          tour={tour}
          nodeId={nodeId}
          view={view}
          onGo={go}
          dragged={() => drag.current.moved > 6}
          onLoaded={onLoaded}
          onError={onError}
        />
      </Canvas>
    </div>
  )
}
