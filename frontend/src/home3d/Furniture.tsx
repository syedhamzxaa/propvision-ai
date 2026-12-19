import type { ReactNode } from 'react'
import type { Item } from '../lib/plans'

/** Simple modelled furniture. Built facing +z in a local frame: X = width, Z = depth. */
type P = { w: number; d: number; h: number; c: string; it: Item }

const B = ({ p, s, c, r = 0.7, m = 0, e }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: number; m?: number; e?: number }) => (
  <mesh position={p}>
    <boxGeometry args={s} />
    <meshStandardMaterial color={c} roughness={r} metalness={m} emissive={e ? c : '#000'} emissiveIntensity={e ?? 0} />
  </mesh>
)
const Cyl = ({ p, r, h, c, e, rough = 0.6 }: { p: [number, number, number]; r: number | [number, number]; h: number; c: string; e?: number; rough?: number }) => (
  <mesh position={p}>
    <cylinderGeometry args={Array.isArray(r) ? [r[0], r[1], h, 20] : [r, r, h, 20]} />
    <meshStandardMaterial color={c} roughness={rough} emissive={e ? c : '#000'} emissiveIntensity={e ?? 0} />
  </mesh>
)

function legs(w: number, d: number, h: number, c: string, inset = 0.05, t = 0.05) {
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
    <B key={i} p={[sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]} s={[t, h, t]} c={c} />
  ))
}

const MODELS: Record<string, (p: P) => ReactNode> = {
  bed: ({ w, d, c }) => (
    <>
      <B p={[0, 0.17, 0]} s={[w, 0.3, d]} c="#6b5848" />
      <B p={[0, 0.42, 0.04]} s={[w - 0.06, 0.22, d - 0.1]} c="#f4f1ea" r={0.9} />
      <B p={[0, 0.56, 0.35]} s={[w - 0.04, 0.06, d * 0.62]} c={c} r={0.95} />
      <B p={[0, 0.62, -d / 2 + 0.05]} s={[w, 1.15, 0.1]} c="#5b4636" />
      <B p={[-w / 4, 0.62, -d / 2 + 0.32]} s={[w / 2 - 0.12, 0.14, 0.4]} c="#ffffff" r={0.95} />
      <B p={[w / 4, 0.62, -d / 2 + 0.32]} s={[w / 2 - 0.12, 0.14, 0.4]} c="#ffffff" r={0.95} />
    </>
  ),
  nightstand: ({ w, d, h, c }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} /><B p={[0, h * 0.65, d / 2 + 0.005]} s={[w * 0.6, 0.02, 0.01]} c="#c9a35c" m={0.8} /></>,
  lamp: ({ c }) => <><Cyl p={[0, 0.12, 0]} r={0.05} h={0.24} c="#3a3a3a" /><Cyl p={[0, 0.34, 0]} r={[0.1, 0.15]} h={0.2} c={c} e={1.2} /></>,
  floor_lamp: ({ h }) => <><Cyl p={[0, 0.02, 0]} r={0.16} h={0.04} c="#2b2b2b" /><Cyl p={[0, h / 2, 0]} r={0.015} h={h} c="#2b2b2b" /><Cyl p={[0, h - 0.1, 0]} r={[0.12, 0.2]} h={0.28} c="#f3e3c3" e={1.1} /></>,
  rug: ({ w, d, c }) => <B p={[0, 0.006, 0]} s={[w, 0.012, d]} c={c} r={1} />,
  wardrobe: ({ w, d, h, c }) => (
    <>
      <B p={[0, h / 2, 0]} s={[w, h, d]} c={c} />
      <B p={[0, h / 2, d / 2 + 0.003]} s={[0.01, h - 0.08, 0.005]} c="#2a2018" />
      <B p={[-0.06, h / 2, d / 2 + 0.02]} s={[0.02, 0.4, 0.02]} c="#c9a35c" m={0.8} />
      <B p={[0.06, h / 2, d / 2 + 0.02]} s={[0.02, 0.4, 0.02]} c="#c9a35c" m={0.8} />
    </>
  ),
  desk: ({ w, d, h, c }) => <><B p={[0, h - 0.02, 0]} s={[w, 0.04, d]} c={c} />{legs(w, d, h - 0.04, '#2b2b2b')}<B p={[0, h + 0.12, -d / 4]} s={[0.5, 0.3, 0.02]} c="#1a1a1a" /></>,
  chair: ({ w, d, c }) => <><B p={[0, 0.46, 0]} s={[w, 0.06, d]} c={c} />{legs(w, d, 0.44, '#2b2b2b', 0.04, 0.035)}<B p={[0, 0.72, -d / 2 + 0.03]} s={[w, 0.5, 0.05]} c={c} /></>,
  plant: ({ h }) => <><Cyl p={[0, 0.17, 0]} r={[0.17, 0.13]} h={0.34} c="#d8d2c8" /><mesh position={[0, 0.34 + (h - 0.34) / 2, 0]}><sphereGeometry args={[Math.min(0.32, (h - 0.34) / 2 + 0.05), 14, 12]} /><meshStandardMaterial color="#4e7a4a" roughness={0.9} /></mesh></>,
  sofa: ({ w, d, c }) => (
    <>
      <B p={[0, 0.22, 0.05]} s={[w, 0.3, d - 0.1]} c={c} r={0.95} />
      <B p={[0, 0.44, 0.08]} s={[w - 0.32, 0.14, d - 0.3]} c={c} r={0.95} />
      <B p={[0, 0.55, -d / 2 + 0.12]} s={[w, 0.65, 0.22]} c={c} r={0.95} />
      <B p={[-w / 2 + 0.09, 0.38, 0.05]} s={[0.18, 0.5, d - 0.1]} c={c} r={0.95} />
      <B p={[w / 2 - 0.09, 0.38, 0.05]} s={[0.18, 0.5, d - 0.1]} c={c} r={0.95} />
      <B p={[-w / 4, 0.62, -d / 2 + 0.32]} s={[0.4, 0.35, 0.12]} c="#e9e2d4" r={1} />
      <B p={[w / 4, 0.62, -d / 2 + 0.32]} s={[0.4, 0.35, 0.12]} c="#b9a17d" r={1} />
    </>
  ),
  armchair: ({ w, d, c }) => <><B p={[0, 0.22, 0.04]} s={[w, 0.3, d - 0.08]} c={c} r={0.95} /><B p={[0, 0.55, -d / 2 + 0.1]} s={[w, 0.5, 0.18]} c={c} r={0.95} /><B p={[-w / 2 + 0.07, 0.4, 0]} s={[0.14, 0.4, d]} c={c} r={0.95} /><B p={[w / 2 - 0.07, 0.4, 0]} s={[0.14, 0.4, d]} c={c} r={0.95} /></>,
  ottoman: ({ w, h, c }) => <Cyl p={[0, h / 2, 0]} r={w / 2} h={h} c={c} rough={0.95} />,
  coffee_table: ({ w, d, h, c }) => <><B p={[0, h - 0.03, 0]} s={[w, 0.05, d]} c={c} r={0.25} />{legs(w, d, h - 0.05, '#b8955a', 0.06, 0.03)}<B p={[0.05, h + 0.04, 0.1]} s={[0.25, 0.04, 0.3]} c="#c9a35c" m={0.7} r={0.3} /></>,
  tv_unit: ({ w, d, h, c }) => <B p={[0, h / 2, 0]} s={[w, h, d]} c={c} />,
  tv: ({ w, h }) => <><B p={[0, h / 2, 0]} s={[w, h, 0.05]} c="#0d0d0d" r={0.2} /><B p={[0, h / 2, 0.026]} s={[w - 0.04, h - 0.04, 0.002]} c="#1d2a3a" r={0.1} e={0.25} /></>,
  dining_table: ({ w, d, h, c }) => <><B p={[0, h - 0.025, 0]} s={[w, 0.05, d]} c={c} r={0.4} />{legs(w, d, h - 0.05, c, 0.12, 0.07)}<Cyl p={[0, h + 0.08, 0]} r={0.12} h={0.12} c="#e8e0d0" /></>,
  sideboard: ({ w, d, h, c }) => <><B p={[0, h / 2 + 0.08, 0]} s={[w, h - 0.16, d]} c={c} />{legs(w, d, 0.16, '#2b2b2b')}</>,
  pendant: ({ w }) => <><Cyl p={[0, 0.45, 0]} r={0.006} h={0.9} c="#222" /><Cyl p={[0, 0, 0]} r={[w * 0.25, w / 2]} h={0.25} c="#c9a35c" e={0.9} /></>,
  counter: ({ w, d, h, c, it }) => <><B p={[0, (h - 0.04) / 2, 0]} s={[w, h - 0.04, d]} c={c} r={0.5} /><B p={[0, h - 0.02, 0]} s={[w + 0.02, 0.04, d + 0.02]} c={it.top ?? '#333'} r={0.2} m={0.1} /></>,
  island: ({ w, d, h, c, it }) => <><B p={[0, (h - 0.04) / 2, 0]} s={[w, h - 0.04, d]} c={c} /><B p={[0, h - 0.02, 0]} s={[w + 0.1, 0.04, d + 0.1]} c={it.top ?? '#eee'} r={0.2} /></>,
  upper_cabinets: ({ w, d, h, c }) => <B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.5} />,
  fridge: ({ w, d, h, c }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.25} m={0.5} /><B p={[w / 2 - 0.08, h * 0.6, d / 2 + 0.02]} s={[0.03, 0.5, 0.03]} c="#888" m={0.8} /></>,
  hob: ({ w, d }) => <B p={[0, 0.01, 0]} s={[w, 0.02, d]} c="#111" r={0.1} />,
  sink: ({ w, d }) => <><B p={[0, 0.01, 0]} s={[w, 0.02, d]} c="#9ea4a8" m={0.8} r={0.25} /><Cyl p={[0, 0.15, -d / 2 + 0.05]} r={0.015} h={0.3} c="#cfd3d6" /></>,
  vanity: ({ w, d, h, c, it }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} /><B p={[0, h + 0.01, 0]} s={[w, 0.03, d]} c={it.top ?? '#ddd'} r={0.2} /><Cyl p={[0, h + 0.07, 0.03]} r={[0.16, 0.12]} h={0.1} c="#ffffff" rough={0.15} /></>,
  mirror: ({ w, h }) => <B p={[0, h / 2, 0]} s={[w, h, 0.02]} c="#dfe8ec" m={0.9} r={0.05} />,
  wc: ({ w, d }) => <><B p={[0, 0.2, 0.08]} s={[w * 0.9, 0.4, d * 0.7]} c="#ffffff" r={0.15} /><B p={[0, 0.45, -d / 2 + 0.1]} s={[w, 0.4, 0.18]} c="#ffffff" r={0.15} /></>,
  shower: ({ w, d, h }) => (
    <>
      <B p={[0, 0.03, 0]} s={[w, 0.06, d]} c="#e9edef" r={0.2} />
      <mesh position={[0, h / 2, d / 2]}><boxGeometry args={[w, h, 0.01]} /><meshStandardMaterial color="#bcd6df" transparent opacity={0.25} roughness={0.05} /></mesh>
      <Cyl p={[w / 2 - 0.2, h - 0.1, -d / 2 + 0.2]} r={0.1} h={0.02} c="#cfd3d6" />
    </>
  ),
  bookshelf: ({ w, d, h, c }) => (
    <>
      <B p={[0, h / 2, -d / 2 + 0.02]} s={[w, h, 0.04]} c={c} />
      {[0.05, 0.45, 0.85, 1.25, 1.65, 2.05].filter((y) => y < h).map((y, i) => (
        <group key={i}>
          <B p={[0, y, 0]} s={[w, 0.03, d]} c={c} />
          {y + 0.3 < h && Array.from({ length: Math.max(3, Math.floor(w / 0.09)) }).map((_, k) => (
            <B key={k} p={[-w / 2 + 0.06 + k * 0.085, y + 0.15, 0.02]} s={[0.06, 0.24 + ((k * 7) % 5) * 0.012, d - 0.12]}
              c={['#7b2d26', '#2c3e5c', '#c9a35c', '#3e5c4c', '#d8cfc0'][(k + i) % 5]} r={0.8} />
          ))}
        </group>
      ))}
    </>
  ),
  shelf: ({ w, d, h, c }) => <>{[0.1, 0.6, 1.1, 1.6].filter((y) => y < h).map((y, i) => <B key={i} p={[0, y, 0]} s={[w, 0.03, d]} c={c} />)}{legs(w, d, h, '#9a9a9a', 0.02, 0.03)}</>,
  washer: ({ w, d, h, c }) => <><B p={[0, h / 2, 0]} s={[w, h, d]} c={c} r={0.3} /><Cyl p={[0, h / 2, d / 2]} r={0.2} h={0.02} c="#5c6a70" /></>,
  console: ({ w, d, h, c }) => <><B p={[0, h - 0.03, 0]} s={[w, 0.05, d]} c={c} />{legs(w, d, h - 0.05, '#b8955a', 0.05, 0.03)}</>,
}

/** Stairs climbing along the room's longer side. */
function Stairs({ it }: { it: Item }) {
  const n = it.steps ?? 17
  const along = it.d >= it.w ? 'z' : 'x'
  const run = (along === 'z' ? it.d : it.w) / n, rise = it.h / n
  const width = along === 'z' ? it.w : it.d
  return (
    <group>
      {Array.from({ length: n }).map((_, i) => {
        const pos = -((along === 'z' ? it.d : it.w) / 2) + run * (i + 0.5)
        const y = rise * (i + 0.5)
        return along === 'z'
          ? <B key={i} p={[0, y, pos]} s={[width, rise, run]} c={i % 2 ? '#e2dcd2' : '#ebe6de'} r={0.35} />
          : <B key={i} p={[pos, y, 0]} s={[run, rise, width]} c={i % 2 ? '#e2dcd2' : '#ebe6de'} r={0.35} />
      })}
    </group>
  )
}

export function FurnitureItem({ it, levelY }: { it: Item; levelY: number }) {
  if (it.kind === 'stairs') {
    return <group position={[it.x, levelY, it.y]}><Stairs it={it} /></group>
  }
  const make = MODELS[it.kind]
  if (!make) return null
  // footprint is axis-aligned in the plan; the local model is built facing +z with width along x
  const sideways = it.rot === 90 || it.rot === 270
  const w = sideways ? it.d : it.w, d = sideways ? it.w : it.d
  return (
    <group position={[it.x, levelY + (it.base ?? 0), it.y]} rotation={[0, (it.rot * Math.PI) / 180, 0]}>
      {make({ w, d, h: it.h, c: it.color, it })}
    </group>
  )
}
