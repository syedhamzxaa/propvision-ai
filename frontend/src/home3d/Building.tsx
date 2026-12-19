import { useMemo } from 'react'
import * as THREE from 'three'
import type { Level, Plan, Room, Wall } from '../lib/plans'
import { FurnitureItem } from './Furniture'

/** Solid pieces of a wall between `from` and `to` (metres along it): full-height parts, lintels and window sills. */
export function wallPieces(w: Wall, H: number, from = 0, to = Infinity) {
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
  const end = Math.min(to, L)
  const out: { a: number; b: number; y0: number; y1: number }[] = []
  const ops = [...w.openings].sort((p, q) => p.at - q.at)
  let s = from
  const push = (a: number, b: number, y0: number, y1: number) => {
    const A = Math.max(a, from), Bb = Math.min(b, end)
    if (Bb - A > 0.005 && y1 - y0 > 0.005) out.push({ a: A, b: Bb, y0, y1 })
  }
  for (const o of ops) {
    push(s, o.at, 0, H)
    push(o.at, o.at + o.w, o.sill + o.h, H)            // lintel
    if (o.sill > 0) push(o.at, o.at + o.w, 0, o.sill)   // window sill wall
    s = Math.max(s, o.at + o.w)
  }
  push(s, end, 0, H)
  return out
}

const texCache = new Map<string, THREE.Texture>()
function floorTexture(kind: string, color: string) {
  const key = kind + color
  if (texCache.has(key)) return texCache.get(key)!
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, 256, 256)
  if (kind === 'wood') {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `rgba(0,0,0,${0.04 + ((i * 37) % 5) * 0.015})`
      g.fillRect(0, i * 32, 256, 32)
      g.fillStyle = 'rgba(0,0,0,0.25)'
      g.fillRect(0, i * 32, 256, 1)
      g.fillRect(((i * 97) % 256), i * 32, 1, 32)
      for (let k = 0; k < 6; k++) {
        g.fillStyle = 'rgba(60,30,10,0.06)'
        g.fillRect(0, i * 32 + 4 + k * 4, 256, 1)
      }
    }
  } else if (kind === 'tile') {
    g.strokeStyle = 'rgba(0,0,0,0.18)'
    g.lineWidth = 2
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke() }
  } else {
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(120,110,100,${0.05 + (i % 4) * 0.02})`
      g.lineWidth = 1 + (i % 3)
      g.beginPath()
      const y = (i * 53) % 256
      g.moveTo(0, y)
      g.bezierCurveTo(80, y + 30, 160, y - 30, 256, y + 10)
      g.stroke()
    }
    g.strokeStyle = 'rgba(0,0,0,0.12)'
    g.strokeRect(0, 0, 256, 256)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  texCache.set(key, t)
  return t
}

function RoomFloor({ r, y }: { r: Room; y: number }) {
  const tex = useMemo(() => {
    const t = floorTexture(r.floor, r.floor_color).clone()
    const size = r.floor === 'wood' ? 1.6 : r.floor === 'tile' ? 1.2 : 1.8
    t.repeat.set(r.w / size, r.d / size)
    t.needsUpdate = true
    return t
  }, [r])
  return (
    <mesh position={[r.x + r.w / 2, y + 0.001, r.y + r.d / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[r.w, r.d]} />
      <meshStandardMaterial map={tex} roughness={r.floor === 'marble' ? 0.25 : r.floor === 'tile' ? 0.4 : 0.6} metalness={r.floor === 'marble' ? 0.05 : 0} />
    </mesh>
  )
}

/** Paint on each room's own wall faces, cut around the same doors and windows. */
function RoomPaint({ r, level, H, y }: { r: Room; level: Level; H: number; y: number }) {
  const meshes: React.ReactNode[] = []
  const eps = 0.004
  const sides = [
    { horiz: true, at: r.y, from: r.x, to: r.x + r.w, inward: 1 },
    { horiz: true, at: r.y + r.d, from: r.x, to: r.x + r.w, inward: -1 },
    { horiz: false, at: r.x, from: r.y, to: r.y + r.d, inward: 1 },
    { horiz: false, at: r.x + r.w, from: r.y, to: r.y + r.d, inward: -1 },
  ]
  level.walls.forEach((w, wi) => {
    const horiz = Math.abs(w.y1 - w.y2) < 1e-3
    sides.forEach((s, si) => {
      if (s.horiz !== horiz) return
      const coord = horiz ? w.y1 : w.x1
      if (Math.abs(coord - s.at) > 1e-3) return
      const w0 = horiz ? w.x1 : w.y1
      const a = s.from - w0, b = s.to - w0
      const pieces = wallPieces(w, H, Math.max(0, a), b)
      for (const p of pieces) {
        const len = p.b - p.a, mid = w0 + (p.a + p.b) / 2, hh = p.y1 - p.y0
        const off = s.at + s.inward * (w.t / 2 + eps)
        const pos: [number, number, number] = horiz ? [mid, y + p.y0 + hh / 2, off] : [off, y + p.y0 + hh / 2, mid]
        const rotY = horiz ? (s.inward > 0 ? 0 : Math.PI) : (s.inward > 0 ? Math.PI / 2 : -Math.PI / 2)
        meshes.push(
          <mesh key={`${wi}-${si}-${p.a}-${p.y0}`} position={pos} rotation={[0, rotY, 0]}>
            <planeGeometry args={[len, hh]} />
            <meshStandardMaterial color={r.wall_color} roughness={0.92} />
          </mesh>,
        )
      }
    })
  })
  // skirting board
  return <>{meshes}</>
}

function WallMeshes({ level, H, y }: { level: Level; H: number; y: number }) {
  return (
    <>
      {level.walls.map((w, wi) => {
        const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
        const ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L
        const ang = Math.atan2(uy, ux)
        return (
          <group key={wi}>
            {wallPieces(w, H).map((p, i) => {
              const m = (p.a + p.b) / 2
              return (
                <mesh key={i} position={[w.x1 + ux * m, y + (p.y0 + p.y1) / 2, w.y1 + uy * m]} rotation={[0, -ang, 0]}>
                  <boxGeometry args={[p.b - p.a + (i === 0 || p.y0 > 0 ? 0 : 0), p.y1 - p.y0, w.t]} />
                  <meshStandardMaterial color={w.ext ? '#d9d2c6' : '#ece8e1'} roughness={0.95} />
                </mesh>
              )
            })}
            {w.openings.map((o, i) => {
              const m = o.at + o.w / 2
              const cx = w.x1 + ux * m, cz = w.y1 + uy * m
              if (o.type === 'window') return (
                <group key={`o${i}`} position={[cx, y + o.sill + o.h / 2, cz]} rotation={[0, -ang, 0]}>
                  <mesh><boxGeometry args={[o.w, o.h, 0.02]} /><meshStandardMaterial color="#cfe6f2" transparent opacity={0.18} roughness={0.02} metalness={0.1} /></mesh>
                  <mesh position={[0, o.h / 2 - 0.025, 0]}><boxGeometry args={[o.w, 0.05, w.t]} /><meshStandardMaterial color="#3a3a3a" /></mesh>
                  <mesh position={[0, -o.h / 2 + 0.025, 0]}><boxGeometry args={[o.w, 0.05, w.t + 0.04]} /><meshStandardMaterial color="#3a3a3a" /></mesh>
                  {o.w > 1.4 && <mesh><boxGeometry args={[0.04, o.h, w.t]} /><meshStandardMaterial color="#3a3a3a" /></mesh>}
                </group>
              )
              if (o.type === 'door') {
                // an open door leaf, hinged at the start of the opening
                const open = o.entrance ? 0.25 : 1.25
                return (
                  <group key={`o${i}`} position={[w.x1 + ux * o.at, y, w.y1 + uy * o.at]} rotation={[0, -ang, 0]}>
                    <group rotation={[0, open, 0]}>
                      <mesh position={[o.w / 2, o.h / 2, 0]}><boxGeometry args={[o.w - 0.02, o.h - 0.01, 0.045]} /><meshStandardMaterial color={o.entrance ? '#5c3b24' : '#8b6a4c'} roughness={0.6} /></mesh>
                      <mesh position={[o.w - 0.1, 1.0, 0.04]}><boxGeometry args={[0.12, 0.02, 0.02]} /><meshStandardMaterial color="#c9a35c" metalness={0.8} roughness={0.3} /></mesh>
                    </group>
                  </group>
                )
              }
              return null
            })}
          </group>
        )
      })}
    </>
  )
}

export function LevelModel({ plan, level, showCeiling, lights = true }: { plan: Plan; level: Level; showCeiling: boolean; lights?: boolean }) {
  const H = plan.ceiling
  const y = level.z
  return (
    <group>
      {/* slab under the level */}
      <mesh position={[plan.width / 2, y - 0.13, plan.depth / 2]}>
        <boxGeometry args={[plan.width + 0.3, 0.25, plan.depth + 0.3]} />
        <meshStandardMaterial color="#bdb6aa" />
      </mesh>
      {level.rooms.map((r) => <RoomFloor key={r.id} r={r} y={y} />)}
      {level.rooms.map((r) => <RoomPaint key={`p${r.id}`} r={r} level={level} H={H} y={y} />)}
      <WallMeshes level={level} H={H} y={y} />
      {level.rooms.flatMap((r) => r.furniture.map((it, i) => <FurnitureItem key={`${r.id}-${i}`} it={it} levelY={y} />))}
      {level.rooms.map((r) => (
        <group key={`c${r.id}`}>
          {showCeiling && r.type !== 'stairs' && (
            <mesh position={[r.x + r.w / 2, y + H - 0.001, r.y + r.d / 2]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[r.w, r.d]} />
              <meshStandardMaterial color="#f7f5f1" roughness={1} />
            </mesh>
          )}
          {/* recessed ceiling light: a glowing disc and, in larger rooms, a real light */}
          {r.type !== 'stairs' && (
            <mesh position={[r.x + r.w / 2, y + H - 0.01, r.y + r.d / 2]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[r.w * r.d > 6 ? 0.28 : 0.16, 24]} />
              <meshStandardMaterial color="#fff6e0" emissive="#fff1cc" emissiveIntensity={2.2} side={THREE.DoubleSide} />
            </mesh>
          )}
          {lights && r.type !== 'stairs' && (
            <pointLight position={[r.x + r.w / 2, y + H - 0.35, r.y + r.d / 2]} color="#ffe7c4"
              intensity={r.type === 'corridor' ? 3 : Math.min(14, 2.2 * Math.sqrt(r.w * r.d))} distance={Math.max(r.w, r.d) * 1.4 + 1} decay={1.6} />
          )}
        </group>
      ))}
    </group>
  )
}
