import { useMemo } from 'react'
import * as THREE from 'three'
import type { Level, Opening, Plan, Room, Style, Wall } from '../lib/plans'
import { FurnitureItem, shade } from './Furniture'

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

/* ------------------------------------------------------------------ floor materials */
const texCache = new Map<string, THREE.Texture>()
function rnd(i: number) { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x) }
function floorTexture(kind: string, color: string) {
  const key = kind + color
  if (texCache.has(key)) return texCache.get(key)!
  const N = 512
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, N, N)
  const grain = (x: number, y: number, w: number, h: number, seed: number) => {
    g.fillStyle = `rgba(${rnd(seed) > 0.5 ? '255,240,220' : '0,0,0'},${0.04 + rnd(seed + 1) * 0.08})`
    g.fillRect(x, y, w, h)
    for (let k = 0; k < 7; k++) {
      g.fillStyle = `rgba(60,30,10,${0.03 + rnd(seed + k) * 0.05})`
      if (w > h) g.fillRect(x, y + rnd(seed * 3 + k) * h, w, 1)
      else g.fillRect(x + rnd(seed * 3 + k) * w, y, 1, h)
    }
  }
  if (kind === 'wood') {
    const plank = 64
    for (let i = 0; i < N / plank; i++) {
      const off = rnd(i) * N
      grain(-off, i * plank, N, plank, i * 11)
      grain(N - off, i * plank, N, plank, i * 11 + 3)
      g.fillStyle = 'rgba(0,0,0,0.28)'
      g.fillRect(0, i * plank, N, 1.5)
      g.fillRect(N - off, i * plank, 1.5, plank)
    }
  } else if (kind === 'herringbone') {
    // columns of short planks laid at 45°, alternating direction column to column
    const cw = 64, sp = 32
    for (let col = 0; col < N / cw; col++) {
      const dir = col % 2 ? 1 : -1
      for (let y = -cw - sp; y < N + cw; y += sp) {
        const x0 = col * cw
        const k = col * 97 + Math.round(y)
        g.fillStyle = `rgba(${rnd(k) > 0.5 ? '255,236,210' : '40,20,5'},${0.05 + rnd(k + 1) * 0.12})`
        g.beginPath()
        g.moveTo(x0, y); g.lineTo(x0 + cw, y + dir * cw); g.lineTo(x0 + cw, y + dir * cw + sp); g.lineTo(x0, y + sp); g.closePath()
        g.fill()
        g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.2; g.stroke()
        for (let q = 0; q < 4; q++) {
          g.strokeStyle = `rgba(60,30,10,${0.04 + rnd(k + q) * 0.05})`; g.lineWidth = 1
          const yy = y + 4 + rnd(k * 3 + q) * (sp - 8)
          g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + cw, yy + dir * cw); g.stroke()
        }
      }
    }
  } else if (kind === 'tile' || kind === 'terracotta') {
    const n = 4
    const s = N / n
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = `rgba(${rnd(i * 9 + j) > 0.5 ? '255,255,255' : '0,0,0'},${kind === 'terracotta' ? 0.04 + rnd(i * 5 + j) * 0.1 : 0.02 + rnd(i + j * 7) * 0.04})`
      g.fillRect(i * s, j * s, s, s)
    }
    g.strokeStyle = kind === 'terracotta' ? 'rgba(240,225,200,0.75)' : 'rgba(0,0,0,0.16)'
    g.lineWidth = kind === 'terracotta' ? 5 : 2
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, N); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(N, i * s); g.stroke() }
  } else {
    // marble: big slabs with soft veins; travertine: pores and horizontal bands
    const trav = kind === 'travertine'
    for (let i = 0; i < (trav ? 90 : 45); i++) {
      g.strokeStyle = trav ? `rgba(150,120,90,${0.04 + rnd(i) * 0.06})` : `rgba(110,100,95,${0.05 + rnd(i) * 0.08})`
      g.lineWidth = trav ? 1 + rnd(i + 3) * 3 : 0.6 + rnd(i + 2) * 1.6
      g.beginPath()
      const y = rnd(i * 5) * N
      g.moveTo(0, y)
      if (trav) g.lineTo(N, y + (rnd(i + 9) - 0.5) * 20)
      else g.bezierCurveTo(N * 0.3, y + (rnd(i + 1) - 0.5) * 160, N * 0.6, y + (rnd(i + 2) - 0.5) * 160, N, y + (rnd(i + 3) - 0.5) * 60)
      g.stroke()
    }
    if (trav) for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(120,95,70,${0.08 + rnd(i) * 0.1})`; g.fillRect(rnd(i * 3) * N, rnd(i * 7) * N, 2 + rnd(i) * 5, 1 + rnd(i * 2) * 2) }
    g.strokeStyle = 'rgba(0,0,0,0.12)'
    g.lineWidth = 2
    g.strokeRect(0, 0, N, N)
    if (trav) { g.beginPath(); g.moveTo(N / 2, 0); g.lineTo(N / 2, N); g.stroke() }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  texCache.set(key, t)
  return t
}
const FLOOR_SIZE: Record<string, number> = { wood: 2.4, herringbone: 1.4, tile: 2.4, terracotta: 1.6, marble: 2.4, travertine: 1.8 }
const FLOOR_ROUGH: Record<string, number> = { wood: 0.5, herringbone: 0.45, tile: 0.3, terracotta: 0.75, marble: 0.15, travertine: 0.5 }

function RoomFloor({ r, y }: { r: Room; y: number }) {
  const tex = useMemo(() => {
    const t = floorTexture(r.floor, r.floor_color).clone()
    const size = FLOOR_SIZE[r.floor] ?? 2
    t.repeat.set(r.w / size, r.d / size)
    t.needsUpdate = true
    return t
  }, [r])
  return (
    <mesh position={[r.x + r.w / 2, y + 0.001, r.y + r.d / 2]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[r.w, r.d]} />
      <meshStandardMaterial map={tex} roughness={FLOOR_ROUGH[r.floor] ?? 0.6} metalness={0.02} />
    </mesh>
  )
}

/** Paint on each room's own wall faces, cut around the same doors and windows, with a skirting board. */
function RoomPaint({ r, level, H, y, skirt }: { r: Room; level: Level; H: number; y: number; skirt: string }) {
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
        if (p.y0 === 0 && r.type !== 'stairs') {
          const so = s.at + s.inward * (w.t / 2 + 0.008)
          const sp: [number, number, number] = horiz ? [mid, y + 0.05, so] : [so, y + 0.05, mid]
          meshes.push(
            <mesh key={`s${wi}-${si}-${p.a}`} position={sp} rotation={[0, rotY, 0]}>
              <boxGeometry args={[len, 0.1, 0.016]} />
              <meshStandardMaterial color={skirt} roughness={0.5} />
            </mesh>,
          )
        }
      }
    })
  })
  return <>{meshes}</>
}

/* ------------------------------------------------------------------ ceilings */
function Ceiling({ r, y, H, st }: { r: Room; y: number; H: number; st: Style }) {
  const cx = r.x + r.w / 2, cz = r.y + r.d / 2
  const kind = r.ceiling ?? 'flat'
  const beamC = st.key === 'terracotta' ? '#5E3A22' : st.ceiling === 'coffered' ? st.wood : shade(st.wood, 1.15)
  const parts: React.ReactNode[] = []
  if (kind === 'beams') {
    const alongX = r.w < r.d
    const span = alongX ? r.d : r.w, across = alongX ? r.w : r.d
    const n = Math.max(1, Math.floor(span / 0.95))
    for (let i = 1; i <= n; i++) {
      const t = -span / 2 + (span / (n + 1)) * i
      parts.push(<mesh key={`b${i}`} position={alongX ? [cx, y + H - 0.1, cz + t] : [cx + t, y + H - 0.1, cz]}>
        <boxGeometry args={alongX ? [across, 0.2, 0.16] : [0.16, 0.2, across]} /><meshStandardMaterial color={beamC} roughness={0.75} />
      </mesh>)
    }
  } else if (kind === 'coffered') {
    const nx = Math.max(1, Math.round(r.w / 1.2)), nz = Math.max(1, Math.round(r.d / 1.2))
    for (let i = 1; i < nx; i++) parts.push(<mesh key={`x${i}`} position={[r.x + (r.w / nx) * i, y + H - 0.09, cz]}><boxGeometry args={[0.14, 0.18, r.d]} /><meshStandardMaterial color={beamC} roughness={0.6} /></mesh>)
    for (let j = 1; j < nz; j++) parts.push(<mesh key={`z${j}`} position={[cx, y + H - 0.09, r.y + (r.d / nz) * j]}><boxGeometry args={[r.w, 0.18, 0.14]} /><meshStandardMaterial color={beamC} roughness={0.6} /></mesh>)
  } else if (kind === 'cove' && r.w > 1.6 && r.d > 1.6) {
    // a lowered border with a warm hidden light strip along its inner edge
    const b = Math.min(0.45, r.w * 0.15, r.d * 0.15), drop = 0.14
    const strips: [number, number, number, number][] = [
      [cx, r.y + b / 2, r.w, b], [cx, r.y + r.d - b / 2, r.w, b], [r.x + b / 2, cz, b, r.d - 2 * b], [r.x + r.w - b / 2, cz, b, r.d - 2 * b],
    ]
    strips.forEach(([x, z, w, d], i) => parts.push(
      <mesh key={`c${i}`} position={[x, y + H - drop / 2, z]}><boxGeometry args={[w, drop, d]} /><meshStandardMaterial color="#F6F4F0" roughness={1} /></mesh>,
    ))
    const glow: [number, number, number, number][] = [
      [cx, r.y + b + 0.01, r.w - 2 * b, 0.02], [cx, r.y + r.d - b - 0.01, r.w - 2 * b, 0.02], [r.x + b + 0.01, cz, 0.02, r.d - 2 * b], [r.x + r.w - b - 0.01, cz, 0.02, r.d - 2 * b],
    ]
    glow.forEach(([x, z, w, d], i) => parts.push(
      <mesh key={`g${i}`} position={[x, y + H - drop - 0.005, z]}><boxGeometry args={[w, 0.01, d]} /><meshStandardMaterial color={st.light_color} emissive={st.light_color} emissiveIntensity={2.5} /></mesh>,
    ))
  } else if (kind === 'moulding') {
    const m = 0.1
    const runs: [number, number, number, number][] = [[cx, r.y + m / 2, r.w, m], [cx, r.y + r.d - m / 2, r.w, m], [r.x + m / 2, cz, m, r.d], [r.x + r.w - m / 2, cz, m, r.d]]
    runs.forEach(([x, z, w, d], i) => parts.push(<mesh key={`m${i}`} position={[x, y + H - 0.06, z]}><boxGeometry args={[w, 0.12, d]} /><meshStandardMaterial color="#FBF9F5" roughness={0.6} /></mesh>))
    parts.push(<mesh key="med" position={[cx, y + H - 0.01, cz]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.45, 0.03, 8, 36]} /><meshStandardMaterial color="#FBF9F5" roughness={0.6} /></mesh>)
    if (r.w > 2.5 && r.d > 2.5) {
      const inset = 0.5
      const inner: [number, number, number, number][] = [[cx, r.y + inset, r.w - 2 * inset, 0.04], [cx, r.y + r.d - inset, r.w - 2 * inset, 0.04], [r.x + inset, cz, 0.04, r.d - 2 * inset], [r.x + r.w - inset, cz, 0.04, r.d - 2 * inset]]
      inner.forEach(([x, z, w, d], i) => parts.push(<mesh key={`i${i}`} position={[x, y + H - 0.015, z]}><boxGeometry args={[w, 0.03, d]} /><meshStandardMaterial color="#FBF9F5" /></mesh>))
    }
  }
  return (
    <group>
      <mesh position={[cx, y + H - 0.001, cz]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[r.w, r.d]} />
        <meshStandardMaterial color={kind === 'beams' || kind === 'coffered' ? '#F3EFE8' : '#F7F5F1'} roughness={1} />
      </mesh>
      {parts}
    </group>
  )
}

/* ------------------------------------------------------------------ walls, windows, curtains, doors */
const archCache = new Map<string, THREE.ExtrudeGeometry>()
function archGeometry(w: number, rise: number, depth: number) {
  const key = `${w.toFixed(2)}-${rise.toFixed(2)}-${depth.toFixed(3)}`
  if (archCache.has(key)) return archCache.get(key)!
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0)
  s.lineTo(-w / 2, rise)
  s.lineTo(w / 2, rise)
  s.lineTo(w / 2, 0)
  s.absellipse(0, 0, w / 2, rise - 0.025, 0, Math.PI, false, 0)
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 })
  geo.translate(0, 0, -depth / 2)
  archCache.set(key, geo)
  return geo
}

function Curtains({ o, H, st }: { o: Opening; H: number; st: Style }) {
  // two gathered panels either side of the window, hung from a rod near the ceiling
  const top = Math.min(H - 0.08, o.sill + o.h + 0.35)
  const h = top - 0.02
  const panel = (sx: number) => (
    <group key={sx} position={[sx * (o.w / 2 + 0.16), 0, 0]}>
      {Array.from({ length: 5 }).map((_, i) => (
        <mesh key={i} position={[-0.12 + i * 0.06, 0.02 + h / 2, (i % 2) * 0.025]}>
          <cylinderGeometry args={[0.035, 0.04, h, 10]} />
          <meshStandardMaterial color={st.curtain} roughness={1} />
        </mesh>
      ))}
    </group>
  )
  return (
    <group>
      <mesh position={[0, top + 0.02, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.012, 0.012, o.w + 0.8, 8]} /><meshStandardMaterial color="#3a3a3a" metalness={0.6} roughness={0.4} /></mesh>
      {panel(-1)}{panel(1)}
    </group>
  )
}

function WallMeshes({ plan, level, H, y }: { plan: Plan; level: Level; H: number; y: number }) {
  const st = plan.style
  const ext = plan.outdoor?.exterior ?? '#d9d2c6'
  const cx = plan.width / 2, cz = plan.depth / 2
  const doorC = st.key === 'manor' || st.key === 'lavender' ? '#F4F1EA' : shade(st.wood, 1.1)
  return (
    <>
      {level.walls.map((w, wi) => {
        const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
        const ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L
        const ang = Math.atan2(uy, ux)
        // which side of the wall (local +z or -z) faces into the home
        const mx = w.x1 + ux * L / 2, mz = w.y1 + uy * L / 2
        const inward = (-uy * (cx - mx) + ux * (cz - mz)) >= 0 ? 1 : -1
        return (
          <group key={wi}>
            {wallPieces(w, H).map((p, i) => {
              const m = (p.a + p.b) / 2
              return (
                <mesh key={i} position={[w.x1 + ux * m, y + (p.y0 + p.y1) / 2, w.y1 + uy * m]} rotation={[0, -ang, 0]}>
                  <boxGeometry args={[p.b - p.a, p.y1 - p.y0, w.t]} />
                  <meshStandardMaterial color={w.ext ? ext : '#ece8e1'} roughness={0.95} />
                </mesh>
              )
            })}
            {w.openings.map((o, i) => {
              const m = o.at + o.w / 2
              const ox = w.x1 + ux * m, oz = w.y1 + uy * m
              const arch = st.arch && o.type !== 'door' && o.w > 0.8
              const rise = Math.min(o.w / 2, 0.55)
              const archMesh = arch && (
                <mesh geometry={archGeometry(o.w, rise, w.t + 0.012)} position={[0, o.sill + o.h - rise, 0]}>
                  <meshStandardMaterial color={w.ext ? ext : st.wall} roughness={0.95} />
                </mesh>
              )
              if (o.type === 'window') return (
                <group key={`o${i}`} position={[ox, y, oz]} rotation={[0, -ang, 0]}>
                  <group position={[0, o.sill + o.h / 2, 0]}>
                    <mesh><boxGeometry args={[o.w, o.h, 0.015]} /><meshStandardMaterial color="#cfe6f2" transparent opacity={0.14} roughness={0.02} metalness={0.3} /></mesh>
                    <mesh position={[0, o.h / 2 - 0.025, 0]}><boxGeometry args={[o.w, 0.05, w.t * 0.5]} /><meshStandardMaterial color={st.frame} roughness={0.4} /></mesh>
                    <mesh position={[0, -o.h / 2 + 0.025, 0]}><boxGeometry args={[o.w, 0.05, w.t + (o.sill > 0.2 ? 0.08 : 0)]} /><meshStandardMaterial color={o.sill > 0.2 ? '#E9E4DA' : st.frame} roughness={0.4} /></mesh>
                    <mesh position={[-o.w / 2 + 0.025, 0, 0]}><boxGeometry args={[0.05, o.h, w.t * 0.5]} /><meshStandardMaterial color={st.frame} roughness={0.4} /></mesh>
                    <mesh position={[o.w / 2 - 0.025, 0, 0]}><boxGeometry args={[0.05, o.h, w.t * 0.5]} /><meshStandardMaterial color={st.frame} roughness={0.4} /></mesh>
                    {Array.from({ length: Math.max(0, Math.round(o.w / 1.0) - 1) }).map((_, k, a) => (
                      <mesh key={k} position={[-o.w / 2 + (o.w / (a.length + 1)) * (k + 1), 0, 0]}><boxGeometry args={[0.035, o.h, w.t * 0.4]} /><meshStandardMaterial color={st.frame} roughness={0.4} /></mesh>
                    ))}
                  </group>
                  {archMesh}
                  {w.ext && o.h >= 1.2 && (
                    <group position={[0, 0, inward * (w.t / 2 + 0.1)]}><Curtains o={o} H={H} st={st} /></group>
                  )}
                </group>
              )
              if (o.type === 'door') {
                // an open door leaf hinged at the start of the opening, with a frame
                const open = o.entrance ? 0.25 : 1.25
                return (
                  <group key={`o${i}`} position={[w.x1 + ux * o.at, y, w.y1 + uy * o.at]} rotation={[0, -ang, 0]}>
                    <mesh position={[0.02, o.h / 2, 0]}><boxGeometry args={[0.04, o.h, w.t + 0.03]} /><meshStandardMaterial color={doorC} roughness={0.5} /></mesh>
                    <mesh position={[o.w - 0.02, o.h / 2, 0]}><boxGeometry args={[0.04, o.h, w.t + 0.03]} /><meshStandardMaterial color={doorC} roughness={0.5} /></mesh>
                    <mesh position={[o.w / 2, o.h + 0.02, 0]}><boxGeometry args={[o.w, 0.04, w.t + 0.03]} /><meshStandardMaterial color={doorC} roughness={0.5} /></mesh>
                    <group rotation={[0, open, 0]}>
                      <mesh position={[o.w / 2, o.h / 2, 0]}><boxGeometry args={[o.w - 0.04, o.h - 0.02, 0.045]} /><meshStandardMaterial color={o.entrance ? '#4a3020' : doorC} roughness={0.5} /></mesh>
                      <mesh position={[o.w - 0.12, 1.0, 0.04]}><boxGeometry args={[0.14, 0.02, 0.02]} /><meshStandardMaterial color="#c9a35c" metalness={0.8} roughness={0.3} /></mesh>
                      <mesh position={[o.w - 0.12, 1.0, -0.04]}><boxGeometry args={[0.14, 0.02, 0.02]} /><meshStandardMaterial color="#c9a35c" metalness={0.8} roughness={0.3} /></mesh>
                    </group>
                  </group>
                )
              }
              return arch ? <group key={`o${i}`} position={[ox, y, oz]} rotation={[0, -ang, 0]}>{archMesh}</group> : null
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
  const st = plan.style
  const skirt = st.key === 'terracotta' || st.key === 'pinewood' ? st.wood : '#F4F1EC'
  return (
    <group>
      {/* slab under the level */}
      <mesh position={[plan.width / 2, y - 0.13, plan.depth / 2]}>
        <boxGeometry args={[plan.width + 0.3, 0.25, plan.depth + 0.3]} />
        <meshStandardMaterial color={shade(plan.outdoor?.exterior ?? '#bdb6aa', 0.82)} />
      </mesh>
      {level.rooms.map((r) => <RoomFloor key={r.id} r={r} y={y} />)}
      {level.rooms.map((r) => <RoomPaint key={`p${r.id}`} r={r} level={level} H={H} y={y} skirt={skirt} />)}
      <WallMeshes plan={plan} level={level} H={H} y={y} />
      {level.rooms.flatMap((r) => r.furniture.map((it, i) => <FurnitureItem key={`${r.id}-${i}`} it={it} levelY={y} ceiling={H} />))}
      {level.rooms.map((r) => {
        const spots = r.ceiling === 'cove' && r.w * r.d > 8
        const low = r.ceiling === 'beams' || r.ceiling === 'coffered' ? 0.2 : 0.006
        return (
          <group key={`c${r.id}`}>
            {showCeiling && r.type !== 'stairs' && <Ceiling r={r} y={y} H={H} st={st} />}
            {/* recessed downlights; real lights only on the floor being looked at */}
            {r.type !== 'stairs' && (spots
              ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b], i) => (
                <mesh key={i} position={[r.x + r.w / 2 + a * r.w * 0.22, y + H - 0.006, r.y + r.d / 2 + b * r.d * 0.22]} rotation={[Math.PI / 2, 0, 0]}>
                  <circleGeometry args={[0.06, 16]} />
                  <meshStandardMaterial color="#fff6e0" emissive={st.light_color} emissiveIntensity={2.5} side={THREE.DoubleSide} />
                </mesh>
              ))
              : <mesh position={[r.x + r.w / 2, y + H - low, r.y + r.d / 2]} rotation={[Math.PI / 2, 0, 0]}>
                <circleGeometry args={[r.w * r.d > 6 ? 0.2 : 0.13, 24]} />
                <meshStandardMaterial color="#fff6e0" emissive={st.light_color} emissiveIntensity={2.2} side={THREE.DoubleSide} />
              </mesh>)}
            {lights && r.type !== 'stairs' && (
              <pointLight position={[r.x + r.w / 2, y + H - 0.45, r.y + r.d / 2]} color={st.light_color}
                intensity={r.type === 'corridor' ? 3 : Math.min(15, 2.4 * Math.sqrt(r.w * r.d))} distance={Math.max(r.w, r.d) * 1.4 + 1} decay={1.6} />
            )}
          </group>
        )
      })}
    </group>
  )
}
