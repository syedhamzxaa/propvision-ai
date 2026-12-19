import type { ReactNode } from 'react'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { Item } from '../lib/plans'

/** Modelled furniture. Each model is built facing +z in a local frame: X = width, Z = depth, Y up from the floor. */
type P = { w: number; d: number; h: number; c: string; it: Item; drop: number }
type V3 = [number, number, number]

const B = ({ p, s, c, r = 0.7, m = 0, e, o }: { p: V3; s: V3; c: string; r?: number; m?: number; e?: number; o?: number }) => (
  <mesh position={p}>
    <boxGeometry args={s} />
    <meshStandardMaterial color={c} roughness={r} metalness={m} emissive={e ? c : '#000'} emissiveIntensity={e ?? 0}
      transparent={o !== undefined} opacity={o ?? 1} />
  </mesh>
)
/** Soft, rounded box for cushions, mattresses and upholstery. */
const S = ({ p, s, c, rad = 0.06, r = 0.95, rot }: { p: V3; s: V3; c: string; rad?: number; r?: number; rot?: V3 }) => (
  <RoundedBox args={s} radius={Math.max(0.002, Math.min(rad, Math.min(...s) / 2 - 0.001))} smoothness={3} position={p} rotation={rot}>
    <meshStandardMaterial color={c} roughness={r} />
  </RoundedBox>
)
const Cyl = ({ p, r, h, c, e, rough = 0.6, m = 0, rot, seg = 20 }: { p: V3; r: number | [number, number]; h: number; c: string; e?: number; rough?: number; m?: number; rot?: V3; seg?: number }) => (
  <mesh position={p} rotation={rot}>
    <cylinderGeometry args={Array.isArray(r) ? [r[0], r[1], h, seg] : [r, r, h, seg]} />
    <meshStandardMaterial color={c} roughness={rough} metalness={m} emissive={e ? c : '#000'} emissiveIntensity={e ?? 0} />
  </mesh>
)
const Ball = ({ p, r, c, e, rough = 0.85, s }: { p: V3; r: number; c: string; e?: number; rough?: number; s?: V3 }) => (
  <mesh position={p} scale={s}>
    <sphereGeometry args={[r, 16, 12]} />
    <meshStandardMaterial color={c} roughness={rough} emissive={e ? c : '#000'} emissiveIntensity={e ?? 0} />
  </mesh>
)

const GOLD = '#C9A35C', BLACK = '#232323', WHITE = '#F7F5F1'

function legs(w: number, d: number, h: number, c: string, inset = 0.05, t = 0.04, round = false) {
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => round
    ? <Cyl key={i} p={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} r={[t / 2, t / 3]} h={h} c={c} m={c === GOLD ? 0.8 : 0} rough={c === GOLD ? 0.3 : 0.6} />
    : <B key={i} p={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} s={[t, h, t]} c={c} />)
}
export const shade = (hex: string, k: number) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString()

/* ------------------------------------------------------------------ paintings */
const artCache = new Map<string, THREE.Texture>()
function artTexture(a: string, b: string, seed: number) {
  const key = a + b + seed
  if (artCache.has(key)) return artCache.get(key)!
  const c = document.createElement('canvas')
  c.width = 256; c.height = 192
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 192)
  grad.addColorStop(0, '#f1ece2'); grad.addColorStop(1, shade(a, 1.25))
  g.fillStyle = grad; g.fillRect(0, 0, 256, 192)
  // soft abstract landscape: layered hills and a sun, in the building's own colours
  const cols = [shade(b, 1.1), a, shade(a, 0.7), shade(b, 0.6)]
  cols.forEach((col, i) => {
    g.fillStyle = col; g.globalAlpha = 0.55 + i * 0.12
    g.beginPath(); g.moveTo(0, 192)
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, 70 + i * 28 + Math.sin(x / (30 + i * 9) + seed + i) * (18 - i * 3))
    g.lineTo(256, 192); g.fill()
  })
  g.globalAlpha = 0.7; g.fillStyle = '#e9c98f'
  g.beginPath(); g.arc(70 + (seed * 37) % 120, 55, 18, 0, Math.PI * 2); g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  artCache.set(key, t)
  return t
}

/* ------------------------------------------------------------------ soft contact shadow under furniture */
let shadowMat: THREE.MeshBasicMaterial | null = null
function contactShadow() {
  if (shadowMat) return shadowMat
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32)
  grad.addColorStop(0, 'rgba(0,0,0,0.5)'); grad.addColorStop(0.6, 'rgba(0,0,0,0.25)'); grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64)
  shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })
  return shadowMat
}
const NO_SHADOW = new Set(['rug', 'art', 'mirror', 'wall_panel', 'backsplash', 'hood', 'upper_cabinets', 'ceiling_light', 'pendant',
  'towel', 'tv', 'lamp', 'hob', 'sink', 'stairs'])

/* ------------------------------------------------------------------ models */
function Bed({ w, d, c, it }: P) {
  const v = it.variant ?? 'upholstered'
  const frame = it.frame ?? '#6b5848', thr = it.throw ?? '#b9a17d'
  const headH = v === 'tufted' ? 1.35 : v === 'wood' ? 1.15 : v === 'simple' ? 0.8 : 1.2
  const headC = v === 'wood' || v === 'simple' ? frame : v === 'tufted' ? '#EEE8DD' : '#DDD3C4'
  return (
    <>
      {v === 'wood' || v === 'simple'
        ? <><B p={[0, 0.2, 0.02]} s={[w, 0.22, d - 0.04]} c={frame} r={0.55} />{legs(w, d, 0.12, frame, 0.06, 0.07)}</>
        : <S p={[0, 0.17, 0.02]} s={[w, 0.3, d - 0.04]} c="#D6CCBC" rad={0.04} />}
      <S p={[0, 0.42, 0.06]} s={[w - 0.06, 0.24, d - 0.16]} c={WHITE} rad={0.07} />
      {/* duvet over the lower two-thirds, and a throw across the foot */}
      <S p={[0, 0.55, 0.3]} s={[w - 0.02, 0.07, d * 0.66]} c={c} rad={0.03} />
      <S p={[0, 0.6, d / 2 - 0.32]} s={[w + 0.04, 0.04, 0.5]} c={thr} rad={0.02} />
      {v === 'tufted' || v === 'upholstered'
        ? <S p={[0, headH / 2 + 0.05, -d / 2 + 0.06]} s={[w + 0.18, headH, 0.12]} c={headC} rad={0.05} />
        : <B p={[0, headH / 2, -d / 2 + 0.04]} s={[w + 0.04, headH, 0.07]} c={headC} r={0.5} />}
      {v === 'tufted' && Array.from({ length: 12 }).map((_, i) => (
        <Ball key={i} p={[-w / 2 + 0.2 + (i % 6) * ((w - 0.4) / 5), 0.75 + Math.floor(i / 6) * 0.35, -d / 2 + 0.13]} r={0.018} c="#cfc6b8" />
      ))}
      {v === 'wood' && <><B p={[-w / 2 - 0.02, 0.75, -d / 2 + 0.04]} s={[0.08, 1.5, 0.08]} c={frame} /><B p={[w / 2 + 0.02, 0.75, -d / 2 + 0.04]} s={[0.08, 1.5, 0.08]} c={frame} /></>}
      <S p={[-w / 4, 0.64, -d / 2 + 0.33]} s={[w / 2 - 0.1, 0.17, 0.42]} c="#ffffff" rad={0.07} rot={[-0.35, 0, 0]} />
      <S p={[w / 4, 0.64, -d / 2 + 0.33]} s={[w / 2 - 0.1, 0.17, 0.42]} c="#ffffff" rad={0.07} rot={[-0.35, 0, 0]} />
      {w > 1.3 && <>
        <S p={[-w / 6, 0.66, -d / 2 + 0.6]} s={[0.42, 0.32, 0.12]} c={thr} rad={0.05} rot={[-0.3, 0, 0]} />
        <S p={[w / 6, 0.66, -d / 2 + 0.6]} s={[0.42, 0.32, 0.12]} c={shade(thr, 1.25)} rad={0.05} rot={[-0.3, 0, 0]} />
      </>}
    </>
  )
}

function Sofa({ w, d, c, it }: P) {
  const v = it.variant ?? 'modern'
  const seats = Math.max(2, Math.round(w / 0.85))
  const armW = v === 'chesterfield' ? 0.2 : v === 'curved' ? 0.22 : 0.15
  const sw = (w - 2 * armW) / seats
  const rough = v === 'velvet' ? 0.62 : 0.95
  const backH = v === 'chesterfield' ? 0.42 : 0.5
  return (
    <>
      {v === 'rustic'
        ? <><B p={[0, 0.2, 0]} s={[w, 0.2, d]} c={shade(c, 0.45)} r={0.6} />{legs(w, d, 0.1, '#3a2a1e', 0.05, 0.06)}</>
        : <S p={[0, 0.22, 0.02]} s={[w, 0.28, d - 0.04]} c={c} rad={v === 'curved' ? 0.12 : 0.05} r={rough} />}
      {Array.from({ length: seats }).map((_, i) => (
        <S key={i} p={[-w / 2 + armW + sw * (i + 0.5), 0.43, 0.08]} s={[sw - 0.02, 0.15, d - 0.3]} c={c} rad={0.06} r={rough} />
      ))}
      <S p={[0, 0.3 + backH / 2, -d / 2 + 0.13]} s={[w - (v === 'curved' ? 0.1 : 0), backH + 0.25, 0.24]} c={c} rad={v === 'curved' ? 0.12 : 0.07} r={rough} />
      {v === 'chesterfield'
        ? [-1, 1].map((sx) => <group key={sx}>
            <S p={[sx * (w / 2 - 0.1), 0.42, 0.02]} s={[0.2, 0.46, d - 0.04]} c={c} rad={0.05} r={rough} />
            <Cyl p={[sx * (w / 2 - 0.08), 0.66, 0.02]} r={0.11} h={d - 0.04} c={c} rough={rough} rot={[Math.PI / 2, 0, 0]} />
          </group>)
        : [-1, 1].map((sx) => <S key={sx} p={[sx * (w / 2 - armW / 2), 0.4, 0.02]} s={[armW, v === 'curved' ? 0.42 : 0.5, d - 0.04]} c={c} rad={v === 'curved' ? 0.1 : 0.05} r={rough} />)}
      {v === 'chesterfield' && Array.from({ length: seats * 3 }).map((_, i) => (
        <Ball key={i} p={[-w / 2 + 0.3 + i * ((w - 0.6) / Math.max(1, seats * 3 - 1)), 0.68, -d / 2 + 0.255]} r={0.015} c={shade(c, 0.8)} />
      ))}
      {v === 'velvet' && legs(w, d, 0.08, GOLD, 0.1, 0.035, true)}
      {/* scatter cushions */}
      <S p={[-w / 2 + armW + 0.25, 0.64, -d / 2 + 0.34]} s={[0.42, 0.38, 0.13]} c="#EEE8DC" rad={0.06} rot={[-0.25, 0.15, 0]} />
      <S p={[w / 2 - armW - 0.25, 0.64, -d / 2 + 0.34]} s={[0.42, 0.38, 0.13]} c={shade(c, v === 'velvet' ? 1.6 : 0.75)} rad={0.06} rot={[-0.25, -0.15, 0]} />
      {w > 2.2 && <S p={[0, 0.62, -d / 2 + 0.34]} s={[0.36, 0.32, 0.12]} c="#B9A17D" rad={0.05} rot={[-0.25, 0, 0]} />}
    </>
  )
}

function Armchair({ w, d, c }: P) {
  return (
    <>
      <S p={[0, 0.22, 0.02]} s={[w, 0.3, d - 0.04]} c={c} rad={0.08} />
      <S p={[0, 0.42, 0.08]} s={[w - 0.26, 0.14, d - 0.24]} c={c} rad={0.06} />
      <S p={[0, 0.58, -d / 2 + 0.11]} s={[w, 0.6, 0.2]} c={c} rad={0.08} />
      <S p={[-w / 2 + 0.07, 0.42, 0.02]} s={[0.14, 0.42, d - 0.06]} c={c} rad={0.06} />
      <S p={[w / 2 - 0.07, 0.42, 0.02]} s={[0.14, 0.42, d - 0.06]} c={c} rad={0.06} />
      {legs(w, d, 0.07, '#3a2a1e', 0.08, 0.04, true)}
    </>
  )
}

function Chair({ w, d, c, it }: P) {
  if (it.variant === 'office') return (
    <>
      <Cyl p={[0, 0.03, 0]} r={0.27} h={0.04} c={BLACK} seg={5} />
      <Cyl p={[0, 0.25, 0]} r={0.025} h={0.42} c="#777" m={0.7} />
      <S p={[0, 0.5, 0]} s={[w, 0.09, d]} c={c} rad={0.04} />
      <S p={[0, 0.85, -d / 2 + 0.05]} s={[w - 0.04, 0.6, 0.08]} c={c} rad={0.04} />
    </>
  )
  return (
    <>
      <S p={[0, 0.47, 0.01]} s={[w, 0.08, d]} c={c} rad={0.03} />
      {legs(w, d, 0.44, '#3a2a1e', 0.04, 0.035, true)}
      <S p={[0, 0.76, -d / 2 + 0.04]} s={[w - 0.02, 0.55, 0.06]} c={c} rad={0.03} rot={[-0.08, 0, 0]} />
    </>
  )
}

function Painting({ w, h, c, it }: P) {
  // a framed picture on the wall, painted in this building's own colours
  const seed = Math.round(Math.abs(it.x * 7 + it.y * 13)) % 5
  return (
    <>
      <B p={[0, h / 2, 0]} s={[w + 0.06, h + 0.06, 0.035]} c={seed % 2 ? '#2a2420' : GOLD} r={0.4} m={seed % 2 ? 0 : 0.6} />
      <mesh position={[0, h / 2, 0.019]}>
        <planeGeometry args={[w - 0.04, h - 0.04]} />
        <meshStandardMaterial map={artTexture(c, '#7F9172', seed)} roughness={0.85} />
      </mesh>
    </>
  )
}

function WallPanel({ w, h, c, it }: P) {
  const v = it.variant
  if (v === 'slats') return <><B p={[0, h / 2, -0.015]} s={[w, h, 0.01]} c={shade(c, 0.5)} />{Array.from({ length: Math.floor(w / 0.06) }).map((_, i) => <B key={i} p={[-w / 2 + 0.03 + i * 0.06, h / 2, 0]} s={[0.038, h, 0.03]} c={c} r={0.55} />)}</>
  if (v === 'jaali') return (
    <>
      <B p={[0, h / 2, -0.015]} s={[w, h, 0.01]} c={shade(c, 0.6)} />
      {Array.from({ length: Math.floor(w / 0.16) + 1 }).map((_, i) => <B key={`v${i}`} p={[-w / 2 + i * 0.16, h / 2, 0.005]} s={[0.025, h, 0.03]} c={c} />)}
      {Array.from({ length: Math.floor(h / 0.16) + 1 }).map((_, i) => <B key={`h${i}`} p={[0, 0.05 + i * 0.16, 0.005]} s={[w, 0.025, 0.03]} c={c} />)}
    </>
  )
  if (v === 'moulding') return (
    <>{[0.25, 0.75].map((f) => [0.3, 1.45].map((y0, k) => {
      const ph = k ? h - 1.6 : 0.9, pw = w / 2 - 0.2, x = -w / 2 + w * f, col = shade(c, 1.03)
      return <group key={`${f}${k}`} position={[x, y0 + ph / 2, 0]}>
        <B p={[0, ph / 2, 0]} s={[pw, 0.03, 0.025]} c={col} /><B p={[0, -ph / 2, 0]} s={[pw, 0.03, 0.025]} c={col} />
        <B p={[-pw / 2, 0, 0]} s={[0.03, ph, 0.025]} c={col} /><B p={[pw / 2, 0, 0]} s={[0.03, ph, 0.025]} c={col} />
      </group>
    }))}</>
  )
  // walnut / plaster: a full-height panel, with grooves for wood
  return <><B p={[0, h / 2, 0]} s={[w, h, 0.03]} c={c} r={v === 'plaster' ? 0.95 : 0.5} />{v !== 'plaster' && Array.from({ length: Math.floor(w / 0.6) }).map((_, i) => <B key={i} p={[-w / 2 + 0.6 * (i + 1), h / 2, 0.016]} s={[0.008, h, 0.004]} c={shade(c, 0.6)} />)}</>
}

function CeilingLight({ w, c, it, drop }: P) {
  const v = it.variant ?? 'pendant'
  const cord = <Cyl p={[0, drop / 2 + 0.1, 0]} r={0.006} h={drop} c={BLACK} />
  if (v === 'crystal') return (
    <>
      {cord}
      <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[w * 0.42, 0.015, 8, 32]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} /></mesh>
      <mesh position={[0, 0.32, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[w * 0.26, 0.012, 8, 28]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} /></mesh>
      {Array.from({ length: 14 }).map((_, i) => {
        const a = (i / 14) * Math.PI * 2, rr = i % 2 ? w * 0.26 : w * 0.42, y = i % 2 ? 0.22 : 0.02
        return <Cyl key={i} p={[Math.cos(a) * rr, y, Math.sin(a) * rr]} r={[0.012, 0.03]} h={0.16} c="#FFF4DE" e={1.6} rough={0.1} />
      })}
      {Array.from({ length: 8 }).map((_, i) => {
        const a = (i / 8) * Math.PI * 2
        return <Cyl key={`c${i}`} p={[Math.cos(a) * w * 0.42, 0.2, Math.sin(a) * w * 0.42]} r={0.018} h={0.12} c="#FFE7B8" e={2.4} />
      })}
      <Ball p={[0, 0.0, 0]} r={0.07} c="#FFF6E6" e={1.4} rough={0.1} />
    </>
  )
  if (v === 'iron') return (
    <>
      {cord}
      <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[w * 0.42, 0.02, 8, 32]} /><meshStandardMaterial color={BLACK} roughness={0.5} metalness={0.5} /></mesh>
      {Array.from({ length: 6 }).map((_, i) => {
        const a = (i / 6) * Math.PI * 2
        return <group key={i} position={[Math.cos(a) * w * 0.42, 0.05, Math.sin(a) * w * 0.42]}>
          <Cyl p={[0, 0.08, 0]} r={0.02} h={0.14} c="#F1E8D6" /><Ball p={[0, 0.18, 0]} r={0.025} c="#FFC979" e={3} s={[1, 1.6, 1]} />
        </group>
      })}
      {Array.from({ length: 3 }).map((_, i) => { const a = (i / 3) * Math.PI * 2; return <B key={`s${i}`} p={[Math.cos(a) * w * 0.21, 0.3, Math.sin(a) * w * 0.21]} s={[0.015, 0.55, 0.015]} c={BLACK} /> })}
    </>
  )
  if (v === 'ring') return (
    <>{cord}
      <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[w * 0.45, 0.022, 10, 40]} /><meshStandardMaterial color="#FFE2B0" emissive="#FFD48A" emissiveIntensity={2.2} /></mesh>
      <mesh position={[0, 0.22, 0]} rotation={[Math.PI / 2.3, 0, 0]}><torusGeometry args={[w * 0.32, 0.018, 10, 40]} /><meshStandardMaterial color="#FFE2B0" emissive="#FFD48A" emissiveIntensity={2.2} /></mesh>
    </>
  )
  if (v === 'cluster') return (
    <>{Array.from({ length: 7 }).map((_, i) => {
      const a = (i / 7) * Math.PI * 2, rr = i ? w * 0.32 : 0, y = (i * 0.37) % 0.45
      const len = drop + 0.1 - y
      return <group key={i}><Cyl p={[Math.cos(a) * rr, y + len / 2, Math.sin(a) * rr]} r={0.004} h={len} c={BLACK} />
        <Ball p={[Math.cos(a) * rr, y, Math.sin(a) * rr]} r={0.08} c="#FFE4B8" e={1.5} rough={0.15} /></group>
    })}</>
  )
  return <>{cord}<Cyl p={[0, 0.12, 0]} r={[w * 0.15, w * 0.45]} h={0.25} c={c} e={0.4} m={0.5} rough={0.35} /><Ball p={[0, 0.02, 0]} r={0.06} c="#FFF1D6" e={2.5} /></>
}

const MODELS: Record<string, (p: P) => ReactNode> = {
  bed: Bed,
  sofa: Sofa,
  armchair: Armchair,
  chair: Chair,
  art: Painting,
  wall_panel: WallPanel,
  ceiling_light: CeilingLight,
  nightstand: ({ w, d, h, c }) => <><B p={[0, h / 2 + 0.04, 0]} s={[w, h - 0.08, d]} c={c} r={0.5} />{legs(w, d, 0.08, c, 0.04, 0.03)}<B p={[0, h * 0.62, d / 2 + 0.005]} s={[w * 0.5, 0.015, 0.012]} c={GOLD} m={0.8} /><B p={[0, h * 0.3, d / 2 + 0.003]} s={[w - 0.04, 0.005, 0.004]} c={shade(c, 0.6)} /></>,
  lamp: ({ c }) => <><Cyl p={[0, 0.1, 0]} r={[0.04, 0.07]} h={0.2} c="#CDBBA0" rough={0.3} /><Cyl p={[0, 0.3, 0]} r={[0.1, 0.15]} h={0.2} c={c} e={1.3} /></>,
  floor_lamp: ({ h }) => <><Cyl p={[0, 0.02, 0]} r={0.16} h={0.04} c={BLACK} /><Cyl p={[0, h / 2, 0]} r={0.012} h={h} c={BLACK} m={0.5} /><Cyl p={[0, h - 0.1, 0]} r={[0.13, 0.21]} h={0.3} c="#f3e3c3" e={1.2} /></>,
  rug: ({ w, d, c }) => <><B p={[0, 0.006, 0]} s={[w, 0.012, d]} c={c} r={1} /><B p={[0, 0.007, 0]} s={[w - 0.16, 0.012, d - 0.16]} c={shade(c, 1.08)} r={1} /></>,
  bench: ({ w, d, h, c }) => <><S p={[0, h - 0.07, 0]} s={[w, 0.14, d]} c={c} rad={0.05} />{legs(w, d, h - 0.14, '#3a2a1e', 0.05, 0.035, true)}</>,
  wardrobe: ({ w, d, h, c, it }) => it.variant === 'open'
    ? (
      <>
        <B p={[0, h / 2, -d / 2 + 0.02]} s={[w, h, 0.03]} c={c} />
        <B p={[-w / 2 + 0.015, h / 2, 0]} s={[0.03, h, d]} c={c} /><B p={[w / 2 - 0.015, h / 2, 0]} s={[0.03, h, d]} c={c} />
        {[0.45, 1.15, h - 0.05].map((y) => <B key={y} p={[0, y, 0]} s={[w, 0.03, d]} c={c} />)}
        <Cyl p={[0, 1.95, 0]} r={0.012} h={w - 0.06} c={GOLD} m={0.8} rot={[0, 0, Math.PI / 2]} />
        {Array.from({ length: Math.floor((w - 0.15) / 0.085) }).map((_, i) => <B key={i} p={[-w / 2 + 0.1 + i * 0.085, 1.55, 0]} s={[0.03, 0.75, d * 0.75]} c={['#E9E2D6', '#3E4A5A', '#B9A17D', '#F3EFE8', '#7B5A44'][i % 5]} r={1} />)}
        {Array.from({ length: Math.floor((w - 0.1) / 0.3) }).map((_, i) => <B key={`s${i}`} p={[-w / 2 + 0.2 + i * 0.3, 0.52, 0.05]} s={[0.22, 0.1, 0.3]} c={['#2a2a2a', '#b08a5a', '#e9e2d6'][i % 3]} r={0.5} />)}
      </>
    ) : (
      <>
        <B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.45} />
        {Array.from({ length: Math.max(2, Math.round(w / 0.5)) - 1 }).map((_, i, a) => <B key={i} p={[-w / 2 + (w / (a.length + 1)) * (i + 1), h / 2, d / 2 + 0.002]} s={[0.006, h - 0.04, 0.004]} c={shade(c, 0.55)} />)}
        {Array.from({ length: Math.max(2, Math.round(w / 0.5)) }).map((_, i, a) => <B key={`h${i}`} p={[-w / 2 + (w / a.length) * (i + 0.5) + (i % 2 ? -1 : 1) * (w / a.length / 2 - 0.05), h * 0.5, d / 2 + 0.015]} s={[0.015, 0.35, 0.02]} c={GOLD} m={0.8} r={0.3} />)}
      </>
    ),
  desk: ({ w, d, h, c }) => <><B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={c} r={0.45} />{legs(w, d, h - 0.04, BLACK, 0.05, 0.035)}<B p={[0, h + 0.17, -d / 4]} s={[0.55, 0.33, 0.02]} c="#151515" r={0.2} /><B p={[0, h + 0.01, d / 6]} s={[0.4, 0.015, 0.14]} c="#d9d9d9" /></>,
  plant: ({ h }) => (
    <>
      <Cyl p={[0, 0.19, 0]} r={[0.17, 0.12]} h={0.38} c="#D8D2C8" rough={0.5} />
      <Cyl p={[0, 0.38 + (h - 0.38) * 0.3, 0]} r={0.015} h={(h - 0.38) * 0.6} c="#5a4632" />
      {[[0, 0.75, 0, 0.26], [0.13, 0.55, 0.05, 0.19], [-0.12, 0.6, -0.06, 0.2], [0.04, 0.95, -0.08, 0.17], [-0.06, 0.45, 0.1, 0.16]].map(([x, f, z, r], i) => (
        <Ball key={i} p={[x, 0.38 + (h - 0.38) * f, z]} r={Math.min(r, (h - 0.2) / 3)} c={i % 2 ? '#4E7A4A' : '#3F6B3E'} s={[1, 0.8, 1]} />
      ))}
    </>
  ),
  ottoman: ({ w, h, c }) => <Cyl p={[0, h / 2, 0]} r={w / 2} h={h} c={c} rough={0.95} seg={28} />,
  coffee_table: ({ w, d, h, c }) => <><S p={[0, h - 0.03, 0]} s={[w, 0.06, d]} c={c} rad={0.025} r={0.25} /><B p={[0, 0.06, 0]} s={[w - 0.1, 0.1, d - 0.1]} c={shade(c, 0.85)} r={0.5} /><Cyl p={[0, h / 2, 0]} r={0.1} h={h - 0.1} c={shade(c, 0.85)} /><B p={[0.05, h + 0.02, 0.15]} s={[0.24, 0.04, 0.3]} c="#3E4A5A" r={0.8} /><Cyl p={[-0.1, h + 0.08, -0.2]} r={[0.05, 0.07]} h={0.16} c={GOLD} m={0.7} rough={0.3} /></>,
  tv_unit: ({ w, d, h, c }) => <><B p={[0, h / 2 + 0.08, 0]} s={[w, h - 0.08, d]} c={c} r={0.45} />{legs(w, d, 0.08, BLACK, 0.06, 0.03)}<B p={[0, h / 2 + 0.08, d / 2 + 0.002]} s={[0.006, h - 0.12, 0.004]} c={shade(c, 0.55)} /></>,
  tv: ({ w, h }) => <><B p={[0, h / 2, 0]} s={[w, h, 0.04]} c="#0d0d0d" r={0.2} /><B p={[0, h / 2, 0.021]} s={[w - 0.03, h - 0.03, 0.002]} c="#16202c" r={0.08} m={0.4} /></>,
  dining_table: ({ w, d, h, c }) => (
    <>
      <B p={[0, h - 0.03, 0]} s={[w, 0.06, d]} c={c} r={0.35} />
      {legs(w, d, h - 0.06, c, 0.14, 0.08)}
      <B p={[0, h + 0.001, 0]} s={[w * 0.6, 0.004, 0.32]} c="#E9E2D4" r={1} />
      <Cyl p={[0, h + 0.12, 0]} r={[0.06, 0.09]} h={0.22} c="#EFEAE0" rough={0.3} />
      <Ball p={[0, h + 0.3, 0]} r={0.12} c="#6E8A5E" s={[1.2, 0.8, 1.2]} />
    </>
  ),
  sideboard: ({ w, d, h, c }) => <><B p={[0, h / 2 + 0.08, 0]} s={[w, h - 0.16, d]} c={c} r={0.45} />{legs(w, d, 0.16, BLACK, 0.06, 0.03)}{Array.from({ length: 3 }).map((_, i) => <B key={i} p={[-w / 3 + (w / 3) * i, h / 2 + 0.1, d / 2 + 0.01]} s={[0.12, 0.015, 0.015]} c={GOLD} m={0.8} />)}<Cyl p={[w / 2 - 0.25, h + 0.13, 0]} r={[0.05, 0.1]} h={0.26} c="#EFEAE0" rough={0.3} /></>,
  pendant: ({ w, c, drop }) => <><Cyl p={[0, drop / 2 + 0.1, 0]} r={0.005} h={drop} c={BLACK} /><Cyl p={[0, 0.1, 0]} r={[w * 0.12, w * 0.5]} h={0.22} c={c} m={0.6} rough={0.3} /><Ball p={[0, 0.0, 0]} r={0.05} c="#FFF1D6" e={2.5} /></>,
  counter: ({ w, d, h, c, it }) => (
    <>
      <B p={[0, 0.05, 0.03]} s={[w, 0.1, d - 0.06]} c={shade(c, 0.5)} />
      <B p={[0, (h - 0.04) / 2 + 0.05, 0]} s={[w, h - 0.14, d]} c={c} r={0.4} />
      <B p={[0, h - 0.02, 0.01]} s={[w + 0.02, 0.04, d + 0.02]} c={it.top ?? '#333'} r={0.18} m={0.05} />
      {Array.from({ length: Math.max(1, Math.round(w / 0.6)) }).map((_, i, a) => (
        <group key={i}><B p={[-w / 2 + (w / a.length) * (i + 0.5), h - 0.12, d / 2 + 0.012]} s={[0.25, 0.012, 0.015]} c="#9a9a9a" m={0.8} />
          {i > 0 && <B p={[-w / 2 + (w / a.length) * i, h / 2, d / 2 + 0.002]} s={[0.005, h - 0.2, 0.003]} c={shade(c, 0.6)} />}</group>
      ))}
    </>
  ),
  island: ({ w, d, h, c, it }) => <><B p={[0, (h - 0.04) / 2, 0]} s={[w, h - 0.04, d]} c={c} r={0.4} /><B p={[0, h - 0.02, 0.08]} s={[w + 0.12, 0.05, d + 0.25]} c={it.top ?? '#eee'} r={0.15} /><Cyl p={[-w / 4, h + 0.06, -0.15]} r={0.14} h={0.08} c="#EFEAE0" rough={0.3} /></>,
  stool: ({ w, h, c }) => <><S p={[0, h - 0.04, 0]} s={[w, 0.08, w]} c={c} rad={0.03} />{legs(w * 0.8, w * 0.8, h - 0.08, '#3a2a1e', 0.03, 0.03, true)}<B p={[0, 0.3, 0]} s={[w * 0.7, 0.02, 0.02]} c="#3a2a1e" /></>,
  upper_cabinets: ({ w, d, h, c }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.4} />{Array.from({ length: Math.max(1, Math.round(w / 0.6)) - 1 }).map((_, i, a) => <B key={i} p={[-w / 2 + (w / (a.length + 1)) * (i + 1), h / 2, d / 2 + 0.002]} s={[0.005, h - 0.02, 0.003]} c={shade(c, 0.6)} />)}<B p={[0, 0.01, d / 2 - 0.05]} s={[w - 0.05, 0.015, 0.03]} c="#FFF1D6" e={1.5} /></>,
  backsplash: ({ w, h, c }) => <B p={[0, h / 2, 0]} s={[w, h, 0.015]} c={c} r={0.15} />,
  hood: ({ w, d, h, c, drop }) => <><B p={[0, h * 0.18, 0]} s={[w, h * 0.35, d]} c={c} r={0.3} m={0.4} /><B p={[0, h * 0.35 + (drop - h * 0.35) / 2, -d / 4]} s={[w * 0.4, Math.max(0.05, drop - h * 0.35 + 0.2), d / 2.2]} c={c} r={0.3} m={0.4} /></>,
  fridge: ({ w, d, h, c }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.25} m={c === '#BFC3C6' ? 0.5 : 0} /><B p={[0, h * 0.62, d / 2 + 0.002]} s={[w - 0.02, 0.006, 0.003]} c="#555" /><B p={[w / 2 - 0.08, h * 0.75, d / 2 + 0.02]} s={[0.025, 0.45, 0.025]} c="#888" m={0.8} /><B p={[w / 2 - 0.08, h * 0.35, d / 2 + 0.02]} s={[0.025, 0.35, 0.025]} c="#888" m={0.8} /></>,
  hob: ({ w, d }) => <><B p={[0, 0.01, 0]} s={[w, 0.02, d]} c="#0c0c0c" r={0.05} m={0.3} />{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b], i) => <mesh key={i} position={[a * w / 4, 0.022, b * d / 4]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.05, 0.065, 24]} /><meshStandardMaterial color="#444" /></mesh>)}</>,
  sink: ({ w, d }) => <><B p={[0, 0.0, 0]} s={[w, 0.02, d]} c="#9ea4a8" m={0.8} r={0.25} /><Cyl p={[0, 0.17, -d / 2 + 0.05]} r={0.014} h={0.34} c="#cfd3d6" m={0.9} rough={0.2} /><Cyl p={[0, 0.33, -d / 2 + 0.14]} r={0.012} h={0.2} c="#cfd3d6" m={0.9} rough={0.2} rot={[Math.PI / 2, 0, 0]} /></>,
  vanity: ({ w, d, h, c, it }) => (
    <>
      <B p={[0, h / 2 + 0.1, 0]} s={[w, h - 0.2, d]} c={c} r={0.4} />
      <B p={[0, h + 0.015, 0]} s={[w + 0.02, 0.04, d + 0.02]} c={it.top ?? '#ddd'} r={0.15} />
      <Cyl p={[0, h + 0.08, 0.04]} r={[0.19, 0.15]} h={0.1} c="#ffffff" rough={0.12} seg={28} />
      <Cyl p={[0, h + 0.2, -d / 2 + 0.07]} r={0.012} h={0.3} c={GOLD} m={0.9} rough={0.2} />
      <B p={[0, h / 2 + 0.1, d / 2 + 0.003]} s={[0.006, h - 0.24, 0.004]} c={shade(c, 0.6)} />
    </>
  ),
  mirror: ({ w, h, it }) => it.variant === 'arch'
    ? <><B p={[0, (h - w / 2) / 2, 0]} s={[w, h - w / 2, 0.02]} c="#dfe8ec" m={0.95} r={0.04} /><Cyl p={[0, h - w / 2, 0]} r={w / 2} h={0.02} c="#dfe8ec" m={0.95} rough={0.04} rot={[Math.PI / 2, 0, 0]} seg={32} />
      <mesh position={[0, h - w / 2, 0.012]}><torusGeometry args={[w / 2, 0.02, 8, 32, Math.PI]} /><meshStandardMaterial color={GOLD} metalness={0.8} roughness={0.3} /></mesh></>
    : <><B p={[0, h / 2, 0]} s={[w, h, 0.02]} c="#dfe8ec" m={0.95} r={0.04} /><B p={[0, h / 2, -0.008]} s={[w + 0.05, h + 0.05, 0.01]} c="#FFF1D6" e={0.9} /></>,
  wc: ({ w, d }) => <><S p={[0, 0.2, 0.08]} s={[w * 0.85, 0.4, d * 0.7]} c="#ffffff" rad={0.12} r={0.12} /><S p={[0, 0.42, 0.1]} s={[w * 0.88, 0.04, d * 0.66]} c="#ffffff" rad={0.015} r={0.12} /><B p={[0, 0.65, -d / 2 + 0.08]} s={[w, 0.6, 0.12]} c="#F2F1EF" r={0.2} /></>,
  bathtub: ({ w, d, h, c }) => (
    <>
      <S p={[0, h / 2, 0]} s={[w, h, d]} c={c} rad={0.28} r={0.12} />
      <S p={[0, h - 0.04, 0]} s={[w - 0.12, 0.02, d - 0.14]} c="#DCEBF0" rad={0.008} r={0.05} />
      <Cyl p={[0, 0.55, -d / 2 - 0.12]} r={0.015} h={1.1} c={GOLD} m={0.9} rough={0.2} />
      <Cyl p={[0, 1.08, -d / 2 - 0.0]} r={0.012} h={0.26} c={GOLD} m={0.9} rough={0.2} rot={[Math.PI / 2, 0, 0]} />
    </>
  ),
  towel: ({ w, h, c }) => <><Cyl p={[0, h, 0]} r={0.01} h={w + 0.1} c={GOLD} m={0.8} rot={[0, 0, Math.PI / 2]} /><S p={[0, h / 2, 0.01]} s={[w, h, 0.03]} c={c} rad={0.012} /></>,
  shower: ({ w, d, h }) => (
    <>
      <B p={[0, 0.02, 0]} s={[w, 0.04, d]} c="#e9edef" r={0.2} />
      <mesh position={[0, h / 2, d / 2]}><boxGeometry args={[w, h, 0.01]} /><meshStandardMaterial color="#d4e6ec" transparent opacity={0.18} roughness={0.02} metalness={0.2} /></mesh>
      <B p={[0, h, d / 2]} s={[w, 0.02, 0.02]} c={GOLD} m={0.8} />
      <Cyl p={[0, h - 0.1, -d / 2 + 0.2]} r={0.12} h={0.015} c="#cfd3d6" m={0.9} rough={0.2} />
    </>
  ),
  fireplace: ({ w, d, h, c }) => (
    <>
      <B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.6} />
      <B p={[0, h + 0.03, 0.03]} s={[w + 0.2, 0.06, d + 0.12]} c={shade(c, 0.95)} r={0.4} />
      <B p={[0, 0.38, d / 2 + 0.001]} s={[w * 0.55, 0.62, 0.01]} c="#151210" r={0.9} />
      <Ball p={[0, 0.2, d / 2 + 0.01]} r={0.16} c="#FF9A3C" e={3} s={[1.4, 0.7, 0.3]} />
      <B p={[0, 0.03, d / 2 + 0.15]} s={[w + 0.25, 0.04, 0.3]} c={shade(c, 0.85)} r={0.3} />
      <Cyl p={[-w / 2 + 0.2, h + 0.16, 0]} r={[0.04, 0.06]} h={0.2} c={GOLD} m={0.7} />
      <Cyl p={[w / 2 - 0.2, h + 0.16, 0]} r={[0.04, 0.06]} h={0.2} c={GOLD} m={0.7} />
    </>
  ),
  bookshelf: ({ w, d, h, c }) => (
    <>
      <B p={[0, h / 2, -d / 2 + 0.02]} s={[w, h, 0.04]} c={c} />
      <B p={[-w / 2 + 0.02, h / 2, 0]} s={[0.04, h, d]} c={c} /><B p={[w / 2 - 0.02, h / 2, 0]} s={[0.04, h, d]} c={c} />
      {[0.05, 0.45, 0.85, 1.25, 1.65, 2.05, 2.45].filter((y) => y < h).map((y, i) => (
        <group key={i}>
          <B p={[0, y, 0]} s={[w, 0.03, d]} c={c} />
          {y + 0.3 < h && Array.from({ length: Math.max(3, Math.floor((w - 0.1) / 0.075)) }).map((_, k) => (k * 7 + i * 3) % 11 === 0 ? null : (
            <B key={k} p={[-w / 2 + 0.07 + k * 0.075, y + 0.13 + ((k * 7) % 5) * 0.006, 0.02]} s={[0.055, 0.22 + ((k * 7) % 5) * 0.012, d - 0.14]}
              c={['#7b2d26', '#2c3e5c', '#c9a35c', '#3e5c4c', '#d8cfc0', '#5c3b24'][(k + i) % 6]} r={0.8} />
          ))}
        </group>
      ))}
    </>
  ),
  shelf: ({ w, d, h, c }) => <>{[0.1, 0.6, 1.1, 1.6].filter((y) => y < h).map((y, i) => <B key={i} p={[0, y, 0]} s={[w, 0.03, d]} c={c} />)}{legs(w, d, h, '#9a9a9a', 0.02, 0.03)}</>,
  washer: ({ w, d, h, c }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.3} /><Cyl p={[0, h / 2 - 0.05, d / 2]} r={0.2} h={0.02} c="#5c6a70" rot={[Math.PI / 2, 0, 0]} m={0.5} rough={0.2} /></>,
  console: ({ w, d, h, c }) => <><B p={[0, h - 0.03, 0]} s={[w, 0.05, d]} c={c} r={0.4} />{legs(w, d, h - 0.05, GOLD, 0.05, 0.03, true)}<Cyl p={[-w / 3, h + 0.15, 0]} r={[0.05, 0.08]} h={0.28} c="#EFEAE0" rough={0.3} /><B p={[w / 4, h + 0.03, 0]} s={[0.3, 0.05, 0.22]} c="#3E4A5A" r={0.8} /></>,
}

/** Stairs climbing along the room's longer side, with a glass balustrade and a handrail. */
function Stairs({ it }: { it: Item }) {
  const n = it.steps ?? 17
  const along = it.d >= it.w ? 'z' : 'x'
  const len = along === 'z' ? it.d : it.w
  const run = len / n, rise = it.h / n
  const width = along === 'z' ? it.w : it.d
  const angle = Math.atan2(it.h, len)
  const rail = it.rail ?? '#6b4a33'
  return (
    <group>
      {Array.from({ length: n }).map((_, i) => {
        const pos = -len / 2 + run * (i + 0.5)
        const top = rise * (i + 1)
        return along === 'z'
          ? <group key={i}><B p={[0, top / 2, pos]} s={[width, top, run]} c="#ddd6ca" r={0.5} /><B p={[0, top - 0.012, pos + 0.01]} s={[width, 0.025, run + 0.02]} c={i % 2 ? '#e2dcd2' : '#ebe6de'} r={0.3} /></group>
          : <group key={i}><B p={[pos, top / 2, 0]} s={[run, top, width]} c="#ddd6ca" r={0.5} /><B p={[pos + 0.01, top - 0.012, 0]} s={[run + 0.02, 0.025, width]} c={i % 2 ? '#e2dcd2' : '#ebe6de'} r={0.3} /></group>
      })}
      {along === 'z' && (
        <group position={[width / 2 - 0.03, it.h / 2 + 0.45, 0]} rotation={[-angle, 0, 0]}>
          <mesh><boxGeometry args={[0.012, 0.9, Math.hypot(len, it.h)]} /><meshStandardMaterial color="#d4e6ec" transparent opacity={0.2} roughness={0.05} /></mesh>
          <B p={[0, 0.46, 0]} s={[0.05, 0.04, Math.hypot(len, it.h)]} c={rail} r={0.4} />
        </group>
      )}
    </group>
  )
}

export function FurnitureItem({ it, levelY, ceiling = 3.05 }: { it: Item; levelY: number; ceiling?: number }) {
  if (it.kind === 'stairs') {
    return <group position={[it.x, levelY, it.y]}><Stairs it={it} /></group>
  }
  const make = MODELS[it.kind]
  if (!make) return null
  // footprint is axis-aligned in the plan; the local model is built facing +z with width along x
  const sideways = it.rot === 90 || it.rot === 270
  const diag = it.rot % 90 !== 0
  const w = sideways ? it.d : it.w, d = sideways ? it.w : it.d
  const base = it.base ?? 0
  return (
    <group position={[it.x, levelY + base, it.y]} rotation={[0, (it.rot * Math.PI) / 180, 0]}>
      {make({ w: diag ? it.w : w, d: diag ? it.d : d, h: it.h, c: it.color, it, drop: Math.max(0.05, ceiling - base - 0.1) })}
      {!NO_SHADOW.has(it.kind) && base < 0.05 && (
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} material={contactShadow()}>
          <planeGeometry args={[(diag ? it.w : w) + 0.35, (diag ? it.d : d) + 0.35]} />
        </mesh>
      )}
    </group>
  )
}
