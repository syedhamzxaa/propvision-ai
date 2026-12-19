import { Fragment } from 'react'
import { feet, type Level, type Plan, type Room, type Wall } from '../lib/plans'

/** A measured architectural floor plan drawn from the plan data (metres). */
export default function FloorPlan({ plan, level, onRoom, active, showFurniture = true }: {
  plan: Plan; level: Level; onRoom?: (r: Room) => void; active?: string; showFurniture?: boolean
}) {
  const pad = 1.1
  const W = plan.width, D = plan.depth
  return (
    <svg viewBox={`${-pad} ${-pad} ${W + pad * 2} ${D + pad * 2}`} className="h-auto w-full select-none" role="img"
      aria-label={`${level.name} floor plan, ${W.toFixed(1)} by ${D.toFixed(1)} metres`}>
      <defs>
        <pattern id="fp-tile" width="0.6" height="0.6" patternUnits="userSpaceOnUse">
          <path d="M0 0H0.6V0.6" fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth="0.015" />
        </pattern>
        <pattern id="fp-wood" width="2" height="0.18" patternUnits="userSpaceOnUse">
          <path d="M0 0H2M0.7 0V0.18" fill="none" stroke="rgba(80,50,20,0.12)" strokeWidth="0.012" />
        </pattern>
      </defs>
      {/* rooms */}
      {level.rooms.map((r) => (
        <g key={r.id} onClick={() => onRoom?.(r)} className={onRoom ? 'cursor-pointer' : ''}>
          <rect x={r.x} y={r.y} width={r.w} height={r.d} fill={r.type === 'corridor' ? '#efebe4' : tint(r.floor_color)}
            stroke={active === r.id ? '#d9b26f' : 'none'} strokeWidth={0.08} />
          <rect x={r.x} y={r.y} width={r.w} height={r.d} fill={r.floor === 'wood' ? 'url(#fp-wood)' : 'url(#fp-tile)'} pointerEvents="none" />
        </g>
      ))}
      {/* furniture outlines */}
      {showFurniture && level.rooms.flatMap((r) => r.furniture).filter((f) => !['pendant', 'lamp', 'tv', 'mirror', 'hob', 'sink', 'upper_cabinets'].includes(f.kind)).map((f, i) => (
        <rect key={i} x={f.x - f.w / 2} y={f.y - f.d / 2} width={f.w} height={f.d} rx={f.kind === 'plant' ? 0.2 : 0.03}
          fill={f.kind === 'rug' ? 'rgba(120,100,80,0.10)' : 'rgba(255,255,255,0.55)'} stroke="rgba(40,40,40,0.45)" strokeWidth={0.02} pointerEvents="none" />
      ))}
      {/* walls with openings */}
      {level.walls.map((w, i) => <WallShape key={i} w={w} />)}
      {/* labels */}
      {level.rooms.filter((r) => r.type !== 'corridor' || r.w > 3).map((r) => {
        const small = r.w < 2.3 || r.d < 2.3
        const fs = small ? 0.2 : 0.27
        return (
          <g key={r.id} pointerEvents="none" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif">
            <text x={r.x + r.w / 2} y={r.y + r.d / 2 - (r.type === 'corridor' ? -0.08 : 0.08)} fontSize={fs} fontWeight={600} fill="#1d1d1d">{r.label}</text>
            {r.type !== 'corridor' && (
              <Fragment>
                <text x={r.x + r.w / 2} y={r.y + r.d / 2 + fs * 1.05} fontSize={fs * 0.8} fill="#444">{r.w.toFixed(2)} × {r.d.toFixed(2)} m</text>
                {!small && <text x={r.x + r.w / 2} y={r.y + r.d / 2 + fs * 1.95} fontSize={fs * 0.72} fill="#777">{feet(r.w)} × {feet(r.d)}</text>}
              </Fragment>
            )}
          </g>
        )
      })}
      {/* overall dimensions */}
      <Dim x1={0} y1={D + 0.55} x2={W} y2={D + 0.55} label={`${W.toFixed(2)} m (${feet(W)})`} />
      <Dim x1={W + 0.55} y1={0} x2={W + 0.55} y2={D} label={`${D.toFixed(2)} m`} vertical />
      <text x={W / 2} y={-0.45} fontSize={0.22} fill="#8a8a8a" textAnchor="middle">Back</text>
      <text x={-0.4} y={D + 0.62} fontSize={0.22} fill="#8a8a8a" textAnchor="start">Front (view side)</text>
    </svg>
  )
}

function tint(hex: string) {
  // floors drawn lighter than their real colour so labels stay readable
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * 0.6)
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`
}

function WallShape({ w }: { w: Wall }) {
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
  const ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L
  const nx = -uy, ny = ux
  const ops = [...w.openings].sort((a, b) => a.at - b.at)
  const solid: [number, number][] = []
  let s = 0
  for (const o of ops) { if (o.type !== 'window' && o.at > s) solid.push([s, o.at]); if (o.type !== 'window') s = o.at + o.w }
  if (s < L) solid.push([s, L])
  const P = (d: number, off = 0) => [w.x1 + ux * d + nx * off, w.y1 + uy * d + ny * off]
  const color = '#1f1f1f'
  return (
    <g pointerEvents="none">
      {solid.map(([a, b], i) => {
        const [x1, y1] = P(a), [x2, y2] = P(b)
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={w.t} strokeLinecap="square" />
      })}
      {ops.map((o, i) => {
        const [x1, y1] = P(o.at), [x2, y2] = P(o.at + o.w)
        if (o.type === 'window') return (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={w.t} />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#3aa0d8" strokeWidth={w.t * 0.35} />
          </g>
        )
        if (o.type === 'opening') return null
        // door leaf and swing arc, opening into the room on the normal side
        const side = o.entrance ? 1 : (w.ext ? -1 : 1)
        const [hx, hy] = P(o.at), [lx, ly] = P(o.at, o.w * side)
        const [ex, ey] = P(o.at + o.w)
        return (
          <g key={i} fill="none" stroke="#7a5a3a" strokeWidth={0.025}>
            <line x1={hx} y1={hy} x2={lx} y2={ly} strokeWidth={0.05} />
            <path d={`M ${lx} ${ly} A ${o.w} ${o.w} 0 0 ${side > 0 ? 0 : 1} ${ex} ${ey}`} strokeDasharray="0.06 0.05" />
          </g>
        )
      })}
    </g>
  )
}

function Dim({ x1, y1, x2, y2, label, vertical }: { x1: number; y1: number; x2: number; y2: number; label: string; vertical?: boolean }) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
  return (
    <g stroke="#9a9a9a" strokeWidth={0.02} fill="#9a9a9a" fontSize={0.24} fontFamily="Inter, system-ui, sans-serif">
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <line x1={x1 - (vertical ? 0.12 : 0)} y1={y1 - (vertical ? 0 : 0.12)} x2={x1 + (vertical ? 0.12 : 0)} y2={y1 + (vertical ? 0 : 0.12)} />
      <line x1={x2 - (vertical ? 0.12 : 0)} y1={y2 - (vertical ? 0 : 0.12)} x2={x2 + (vertical ? 0.12 : 0)} y2={y2 + (vertical ? 0 : 0.12)} />
      <text x={mx + (vertical ? 0.3 : 0)} y={my - (vertical ? 0 : 0.12)} stroke="none" textAnchor="middle"
        transform={vertical ? `rotate(90 ${mx + 0.3} ${my})` : undefined}>{label}</text>
    </g>
  )
}
