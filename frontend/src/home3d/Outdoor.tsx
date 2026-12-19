import { useMemo } from 'react'
import { Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'
import type { Plan } from '../lib/plans'

/** What each home looks out on, and the light it gets: hills, pines, city at dusk or a garden. */
export const SKY: Record<string, { sky: string; horizon: string; sun: string; sunI: number; hemi: [string, string, number] }> = {
  hills: { sky: '#bcd7ea', horizon: '#eef2ea', sun: '#fff1d8', sunI: 1.6, hemi: ['#fff8ee', '#8a8072', 0.9] },
  pines: { sky: '#c4d6e4', horizon: '#f3e7d2', sun: '#ffe2b8', sunI: 1.5, hemi: ['#fff3e2', '#857a6c', 0.85] },
  city: { sky: '#5d74a6', horizon: '#c9a8b8', sun: '#ffd2a8', sunI: 0.8, hemi: ['#b9c4e6', '#3a3f55', 0.55] },
  garden: { sky: '#c7e0f0', horizon: '#f2f1e6', sun: '#fff4dc', sunI: 1.7, hemi: ['#fffaf0', '#8c8274', 0.95] },
}

/** A painted, wrap-around horizon: sky gradient with layered hills, pine ridges or a lit city skyline. */
function horizonTexture(view: string) {
  const s = SKY[view] ?? SKY.hills
  const W = 2048, H = 512
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, s.sky); grad.addColorStop(0.62, s.horizon); grad.addColorStop(1, s.horizon)
  g.fillStyle = grad; g.fillRect(0, 0, W, H)
  const ridge = (base: number, amp: number, col: string, f: number, seed: number) => {
    g.fillStyle = col
    g.beginPath(); g.moveTo(0, H)
    for (let x = 0; x <= W; x += 8) {
      const t = (x / W) * Math.PI * 2
      g.lineTo(x, base - amp * (0.55 * Math.sin(t * f + seed) + 0.3 * Math.sin(t * f * 2.7 + seed * 2) + 0.15 * Math.sin(t * f * 6.1 + seed)))
    }
    g.lineTo(W, H); g.fill()
  }
  if (view === 'city') {
    ridge(300, 40, '#4b5a7a', 2, 1)
    for (let x = 0; x < W;) {
      const bw = 20 + Math.random() * 50, bh = 30 + Math.random() * 120
      g.fillStyle = `rgb(${38 + Math.random() * 20},${44 + Math.random() * 20},${66 + Math.random() * 20})`
      g.fillRect(x, 360 - bh, bw, bh + 160)
      for (let wy = 360 - bh + 6; wy < 355; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 7) {
        if (Math.random() < 0.38) { g.fillStyle = `rgba(255,${200 + Math.random() * 40},${130 + Math.random() * 60},${0.6 + Math.random() * 0.4})`; g.fillRect(wx, wy, 3, 4) }
      }
      x += bw + 2
    }
    g.fillStyle = '#2b3146'; g.fillRect(0, 360, W, H)
  } else {
    ridge(250, 70, view === 'pines' ? '#9fb1b4' : '#a9bcc4', 3, 0.4)
    ridge(300, 55, view === 'pines' ? '#6f8a78' : '#8aa08a', 4, 1.7)
    ridge(345, 35, view === 'pines' ? '#476650' : '#6f8a5f', 6, 3.1)
    if (view === 'pines') for (let x = 0; x < W; x += 9) {
      const h = 16 + Math.random() * 22, y = 352 + Math.random() * 10
      g.fillStyle = '#304a38'; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x - 6, y); g.lineTo(x + 6, y); g.fill()
    }
    g.fillStyle = view === 'garden' ? '#6f8a52' : '#5e7a4c'; g.fillRect(0, 362, W, H)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  return t
}

const Box = ({ p, s, c, r = 0.8, m = 0, o }: { p: [number, number, number]; s: [number, number, number]; c: string; r?: number; m?: number; o?: number }) => (
  <mesh position={p}><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={r} metalness={m} transparent={o !== undefined} opacity={o ?? 1} /></mesh>
)
function Tree({ p, s = 1, pine = false }: { p: [number, number, number]; s?: number; pine?: boolean }) {
  return (
    <group position={p} scale={s}>
      <mesh position={[0, 1.1, 0]}><cylinderGeometry args={[0.1, 0.16, 2.2, 8]} /><meshStandardMaterial color="#5a4632" /></mesh>
      {pine
        ? [0, 1, 2].map((i) => <mesh key={i} position={[0, 2.2 + i * 1.1, 0]}><coneGeometry args={[1.3 - i * 0.35, 1.8, 10]} /><meshStandardMaterial color="#35553d" roughness={0.9} /></mesh>)
        : [[0, 3, 0, 1.3], [0.7, 2.6, 0.3, 0.9], [-0.6, 2.7, -0.2, 1.0], [0.1, 3.6, -0.4, 0.8]].map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]}><sphereGeometry args={[r, 14, 10]} /><meshStandardMaterial color={i % 2 ? '#5f8a4e' : '#4e7a44'} roughness={0.9} /></mesh>
        ))}
    </group>
  )
}
function Lounger({ p, rot = 0 }: { p: [number, number, number]; rot?: number }) {
  return (
    <group position={p} rotation={[0, rot, 0]}>
      <Box p={[0, 0.25, 0]} s={[0.7, 0.1, 1.9]} c="#F1ECE2" r={0.95} />
      <mesh position={[0, 0.45, -0.75]} rotation={[0.9, 0, 0]}><boxGeometry args={[0.7, 0.08, 0.6]} /><meshStandardMaterial color="#F1ECE2" roughness={0.95} /></mesh>
      <Box p={[0, 0.1, 0]} s={[0.6, 0.2, 1.7]} c="#6b5848" />
    </group>
  )
}

export function Surroundings({ plan, apartment }: { plan: Plan; apartment: boolean }) {
  const o = plan.outdoor ?? { balcony: 0, garden: false, pool: false, exterior: '#ddd', view: 'hills' }
  const sky = SKY[o.view] ?? SKY.hills
  const tex = useMemo(() => horizonTexture(o.view), [o.view])
  const W = plan.width, D = plan.depth
  const cx = W / 2, cz = D / 2
  // apartments sit high up in their tower; villas sit on their own plot
  const ground = apartment ? -24 : -0.27
  const bal = o.balcony
  return (
    <>
      <color attach="background" args={[sky.sky]} />
      <fog attach="fog" args={[sky.horizon, 45, 140]} />
      <hemisphereLight args={sky.hemi} />
      <directionalLight position={[cx + W * 0.4, 25, D + 18]} intensity={sky.sunI} color={sky.sun} />
      <ambientLight intensity={0.22} />
      {/* soft studio reflections for marble, glass and metal (rendered locally, no downloads) */}
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={1.6} color={sky.horizon} position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
        <Lightformer form="rect" intensity={0.8} color={sky.sky} position={[0, 2, 8]} scale={[14, 4, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#fff1dc" position={[-8, 2, 0]} rotation={[0, Math.PI / 2, 0]} scale={[10, 4, 1]} />
      </Environment>
      {/* wrap-around horizon */}
      <mesh position={[cx, ground + 18, cz]}>
        <cylinderGeometry args={[110, 110, 70, 48, 1, true]} />
        <meshBasicMaterial map={tex} side={THREE.BackSide} fog={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, ground, cz]}>
        <circleGeometry args={[112, 48]} />
        <meshStandardMaterial color={o.view === 'city' ? '#2f3442' : '#7f9a5f'} roughness={1} />
      </mesh>

      {apartment ? (
        <>
          {/* the floor slab of the tower around this flat, and the building's facade below */}
          <Box p={[cx, -0.14, cz]} s={[W + 1.2, 0.28, D + 1.2]} c="#cfc9bf" />
          <Box p={[cx, (ground - 0.28) / 2 - 0.14, cz]} s={[W + 0.6, -ground - 0.28, D + 0.6]} c={o.exterior} r={0.9} />
          {Array.from({ length: 6 }).map((_, i) => <Box key={i} p={[cx, -1.6 - i * 3.3, D + 0.31]} s={[W + 0.6, 1.6, 0.02]} c="#7d93a6" r={0.1} m={0.4} />)}
          {bal > 0 && (
            <group>
              <Box p={[cx, -0.1, D + bal / 2 + 0.1]} s={[W - 0.4, 0.2, bal]} c="#D9D3C8" r={0.7} />
              <mesh position={[cx, 0.55, D + bal + 0.08]}><boxGeometry args={[W - 0.4, 1.1, 0.02]} /><meshStandardMaterial color="#d4e6ec" transparent opacity={0.22} roughness={0.05} metalness={0.3} /></mesh>
              <Box p={[cx, 1.11, D + bal + 0.08]} s={[W - 0.4, 0.04, 0.06]} c="#2e2e2e" m={0.5} />
              {[-1, 1].map((sx) => (
                <mesh key={sx} position={[cx + sx * (W / 2 - 0.22), 0.55, D + bal / 2 + 0.1]}><boxGeometry args={[0.02, 1.1, bal]} /><meshStandardMaterial color="#d4e6ec" transparent opacity={0.22} roughness={0.05} /></mesh>
              ))}
              {/* a small seating corner and planters */}
              <Lounger p={[W * 0.72, 0, D + bal / 2 + 0.1]} rot={Math.PI / 2} />
              <mesh position={[W * 0.72 - 1.2, 0.25, D + bal / 2 + 0.1]}><cylinderGeometry args={[0.28, 0.28, 0.5, 18]} /><meshStandardMaterial color="#3a3a3a" /></mesh>
              {[0.12, 0.4, 0.9].map((f, i) => (
                <group key={i} position={[W * f, 0, D + bal - 0.35]}>
                  <Box p={[0, 0.25, 0]} s={[0.6, 0.5, 0.4]} c="#cfc6b8" />
                  <mesh position={[0, 0.75, 0]}><sphereGeometry args={[0.38, 12, 10]} /><meshStandardMaterial color="#4e7a44" roughness={0.9} /></mesh>
                </group>
              ))}
            </group>
          )}
        </>
      ) : (
        <>
          {/* paved surround, garden plot, boundary hedge and trees */}
          <Box p={[cx, -0.26, cz]} s={[W + 4, 0.02, D + 4]} c="#cbc3b5" r={0.9} />
          <Box p={[cx, -0.265, D + 6]} s={[W + 16, 0.01, 16]} c="#6f9a52" r={1} />
          {[[cx, D + 13.6, W + 16, 0.7], [cx, -5, W + 16, 0.7], [-8, cz + 4, 0.7, D + 18], [W + 8, cz + 4, 0.7, D + 18]].map(([x, z, w, d], i) => (
            <Box key={i} p={[x, 0.45, z]} s={[w, 1.4, d]} c="#3f6b3e" r={0.95} />
          ))}
          <Box p={[-4.5, -0.25, cz]} s={[5, 0.04, 3.2]} c="#a9a096" r={0.9} />
          <Tree p={[-5, -0.27, D + 9]} s={1.2} pine={o.view === 'pines'} />
          <Tree p={[W + 5, -0.27, D + 10]} s={1.4} />
          <Tree p={[W + 5.5, -0.27, -2.5]} s={1.1} />
          <Tree p={[-5.5, -0.27, -2]} s={1.3} />
          <Tree p={[W * 0.2, -0.27, D + 11.5]} s={0.9} />
          {/* front terrace */}
          <Box p={[cx, -0.2, D + 1.6]} s={[W - 1, 0.12, 3.2]} c="#E4DCCF" r={0.6} />
          {o.pool && (
            <group position={[cx + W * 0.15, 0, D + 7]}>
              <Box p={[0, -0.2, 0]} s={[Math.min(12, W * 0.55) + 1.2, 0.14, 5.2]} c="#EFE9DF" r={0.6} />
              <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[Math.min(12, W * 0.55), 4]} />
                <meshStandardMaterial color="#3fa6c8" emissive="#1f7fa8" emissiveIntensity={0.25} roughness={0.05} metalness={0.2} />
              </mesh>
              <Lounger p={[-Math.min(12, W * 0.55) / 2 + 0.8, -0.13, 3.4]} />
              <Lounger p={[-Math.min(12, W * 0.55) / 2 + 2.0, -0.13, 3.4]} />
              <Lounger p={[-Math.min(12, W * 0.55) / 2 + 3.2, -0.13, 3.4]} />
            </group>
          )}
          {/* outdoor seating on the terrace */}
          <group position={[W * 0.25, -0.14, D + 1.8]}>
            <Box p={[0, 0.22, 0]} s={[1.8, 0.3, 0.8]} c="#E8E1D4" r={0.95} />
            <Box p={[0, 0.5, -0.32]} s={[1.8, 0.4, 0.16]} c="#E8E1D4" r={0.95} />
            <mesh position={[0, 0.2, 1.0]}><cylinderGeometry args={[0.4, 0.4, 0.4, 20]} /><meshStandardMaterial color="#6b5848" /></mesh>
          </group>
        </>
      )}
    </>
  )
}
