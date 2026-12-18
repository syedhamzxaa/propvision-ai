import type { ReactNode } from 'react'
import type * as THREE from 'three'
import type { FurnitureItem } from './floorplan'
import { getMaterials } from './materials'

type V3 = [number, number, number]

/** Box helper: position is the box centre in local furniture space. */
function B({ p, s, m }: { p: V3; s: V3; m: THREE.Material }) {
  return (
    <mesh position={p} material={m}>
      <boxGeometry args={s} />
    </mesh>
  )
}

function Cyl({ p, r, h, m, rTop }: { p: V3; r: number; h: number; m: THREE.Material; rTop?: number }) {
  return (
    <mesh position={p} material={m}>
      <cylinderGeometry args={[rTop ?? r, r, h, 16]} />
    </mesh>
  )
}

function legs(w: number, d: number, h: number, m: THREE.Material, inset = 0.06, t = 0.05) {
  const x = w / 2 - inset
  const z = d / 2 - inset
  return ([[-x, -z], [x, -z], [-x, z], [x, z]] as const).map(([lx, lz], i) => (
    <B key={i} p={[lx, h / 2, lz]} s={[t, h, t]} m={m} />
  ))
}

function Chair({ p, rot }: { p: V3; rot: number }) {
  const M = getMaterials()
  return (
    <group position={p} rotation={[0, rot, 0]}>
      <B p={[0, 0.46, 0]} s={[0.45, 0.05, 0.45]} m={M.fabricWarm} />
      <B p={[0, 0.75, -0.2]} s={[0.45, 0.55, 0.05]} m={M.woodDark} />
      {legs(0.45, 0.45, 0.44, M.woodDark, 0.04, 0.04)}
    </group>
  )
}

function Plant() {
  const M = getMaterials()
  return (
    <>
      <Cyl p={[0, 0.2, 0]} r={0.16} rTop={0.2} h={0.4} m={M.pot} />
      {[[0, 0.75, 0, 0.28], [0.12, 0.95, 0.05, 0.2], [-0.1, 1.05, -0.06, 0.18], [0.02, 1.2, 0.08, 0.14]].map(
        ([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} material={M.leaf}>
            <icosahedronGeometry args={[r, 1]} />
          </mesh>
        ),
      )}
    </>
  )
}

function Bed({ w, duvet }: { w: number; duvet: THREE.Material }) {
  const M = getMaterials()
  const d = 2.1
  return (
    <>
      <B p={[0, 0.17, 0.03]} s={[w, 0.3, d - 0.06]} m={M.woodLight} />
      <B p={[0, 0.42, 0.05]} s={[w - 0.08, 0.22, d - 0.2]} m={M.linen} />
      <B p={[0, 0.55, 0.35]} s={[w - 0.02, 0.06, d - 0.7]} m={duvet} />
      <B p={[0, 0.65, -d / 2 + 0.03]} s={[w + 0.1, 1.0, 0.08]} m={M.fabricWarm} />
      {(w > 1.4 ? [-w / 4, w / 4] : [0]).map((x) => (
        <B key={x} p={[x, 0.6, -d / 2 + 0.32]} s={[Math.min(0.65, w - 0.3), 0.14, 0.38]} m={M.linen} />
      ))}
    </>
  )
}

function render(item: FurnitureItem): ReactNode {
  const M = getMaterials()
  switch (item.type) {
    case 'sofa':
      return (
        <>
          <B p={[0, 0.22, 0.05]} s={[2.2, 0.4, 0.8]} m={M.fabric} />
          <B p={[0, 0.62, -0.35]} s={[2.2, 0.5, 0.2]} m={M.fabric} />
          <B p={[-1.0, 0.33, 0.05]} s={[0.2, 0.62, 0.8]} m={M.fabric} />
          <B p={[1.0, 0.33, 0.05]} s={[0.2, 0.62, 0.8]} m={M.fabric} />
          <B p={[-0.45, 0.47, 0.08]} s={[0.88, 0.12, 0.66]} m={M.fabric} />
          <B p={[0.45, 0.47, 0.08]} s={[0.88, 0.12, 0.66]} m={M.fabric} />
          <B p={[-0.6, 0.66, -0.2]} s={[0.42, 0.36, 0.12]} m={M.cushion} />
          <B p={[0.6, 0.66, -0.2]} s={[0.42, 0.36, 0.12]} m={M.cushion} />
        </>
      )
    case 'armchair':
      return (
        <>
          <B p={[0, 0.22, 0.04]} s={[0.85, 0.4, 0.75]} m={M.fabricWarm} />
          <B p={[0, 0.6, -0.33]} s={[0.85, 0.5, 0.18]} m={M.fabricWarm} />
          <B p={[-0.36, 0.33, 0.04]} s={[0.13, 0.55, 0.75]} m={M.fabricWarm} />
          <B p={[0.36, 0.33, 0.04]} s={[0.13, 0.55, 0.75]} m={M.fabricWarm} />
        </>
      )
    case 'coffeeTable':
      return (
        <>
          <B p={[0, 0.4, 0]} s={[1.1, 0.05, 0.6]} m={M.woodDark} />
          <B p={[0, 0.12, 0]} s={[1.0, 0.03, 0.5]} m={M.woodDark} />
          {legs(1.1, 0.6, 0.38, M.black, 0.05, 0.04)}
        </>
      )
    case 'tvUnit':
      return (
        <>
          <B p={[0, 0.25, 0]} s={[1.8, 0.45, 0.42]} m={M.woodLight} />
          <B p={[0, 1.15, -0.12]} s={[1.45, 0.82, 0.05]} m={M.black} />
          <B p={[0, 1.15, -0.093]} s={[1.39, 0.76, 0.01]} m={M.screen} />
        </>
      )
    case 'rug':
      return (
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} material={M.rug}>
          <planeGeometry args={[2.6, 1.8]} />
        </mesh>
      )
    case 'diningSet':
      return (
        <>
          <B p={[0, 0.74, 0]} s={[1.6, 0.05, 0.9]} m={M.woodLight} />
          {legs(1.6, 0.9, 0.72, M.woodDark)}
          <Chair p={[-0.45, 0, 0.62]} rot={Math.PI} />
          <Chair p={[0.45, 0, 0.62]} rot={Math.PI} />
          <Chair p={[-0.45, 0, -0.62]} rot={0} />
          <Chair p={[0.45, 0, -0.62]} rot={0} />
          <mesh position={[0, 1.6, 0]} material={M.lampShade}>
            <cylinderGeometry args={[0.18, 0.3, 0.22, 20, 1, true]} />
          </mesh>
          <Cyl p={[0, 2.2, 0]} r={0.006} h={1.0} m={M.black} />
        </>
      )
    case 'plant':
      return <Plant />
    case 'floorLamp':
      return (
        <>
          <Cyl p={[0, 0.02, 0]} r={0.16} h={0.04} m={M.black} />
          <Cyl p={[0, 0.8, 0]} r={0.015} h={1.55} m={M.black} />
          <mesh position={[0, 1.55, 0]} material={M.lampShade}>
            <cylinderGeometry args={[0.15, 0.22, 0.3, 20, 1, true]} />
          </mesh>
        </>
      )
    case 'counter': {
      const w = item.w ?? 1
      return (
        <>
          <B p={[0, 0.06, 0.03]} s={[w, 0.1, 0.55]} m={M.black} />
          <B p={[0, 0.48, 0]} s={[w, 0.76, 0.6]} m={M.cabinetDark} />
          <B p={[0, 0.9, 0.01]} s={[w + 0.02, 0.04, 0.62]} m={M.countertop} />
          {/* Sink + tap */}
          <B p={[-w / 4, 0.915, 0.02]} s={[0.5, 0.012, 0.38]} m={M.metal} />
          <Cyl p={[-w / 4, 1.05, -0.2]} r={0.015} h={0.26} m={M.metal} />
          {/* Hob */}
          <B p={[w / 4, 0.925, 0.02]} s={[0.6, 0.012, 0.5]} m={M.black} />
          {/* Wall cabinets */}
          <B p={[0, 1.9, -0.12]} s={[w, 0.7, 0.35]} m={M.cabinet} />
        </>
      )
    }
    case 'fridge':
      return (
        <>
          <B p={[0, 0.95, 0]} s={[0.75, 1.9, 0.68]} m={M.metal} />
          <B p={[0.3, 1.2, 0.35]} s={[0.03, 0.5, 0.03]} m={M.black} />
        </>
      )
    case 'island':
      return (
        <>
          <B p={[0, 0.45, 0]} s={[1.4, 0.86, 0.7]} m={M.cabinet} />
          <B p={[0, 0.9, 0]} s={[1.5, 0.04, 0.8]} m={M.countertop} />
          {[-0.4, 0.4].map((x) => (
            <group key={x} position={[x, 0, 0.6]}>
              <Cyl p={[0, 0.65, 0]} r={0.17} h={0.05} m={M.fabricWarm} />
              <Cyl p={[0, 0.32, 0]} r={0.02} h={0.62} m={M.metal} />
              <Cyl p={[0, 0.01, 0]} r={0.16} h={0.02} m={M.metal} />
            </group>
          ))}
        </>
      )
    case 'bed':
      return <Bed w={1.8} duvet={M.duvet} />
    case 'singleBed':
      return <Bed w={1.0} duvet={M.duvetWarm} />
    case 'nightstand':
      return (
        <>
          <B p={[0, 0.25, 0]} s={[0.5, 0.5, 0.4]} m={M.woodLight} />
          <Cyl p={[0, 0.6, 0]} r={0.05} h={0.2} m={M.ceramic} />
          <mesh position={[0, 0.78, 0]} material={M.lampShade}>
            <cylinderGeometry args={[0.09, 0.13, 0.16, 16, 1, true]} />
          </mesh>
        </>
      )
    case 'wardrobe':
      return (
        <>
          <B p={[0, 1.05, 0]} s={[1.6, 2.1, 0.6]} m={M.woodLight} />
          <B p={[0, 1.05, 0.302]} s={[0.01, 2.0, 0.005]} m={M.woodDark} />
          <B p={[-0.06, 1.1, 0.31]} s={[0.02, 0.35, 0.02]} m={M.metal} />
          <B p={[0.06, 1.1, 0.31]} s={[0.02, 0.35, 0.02]} m={M.metal} />
        </>
      )
    case 'desk':
      return (
        <>
          <B p={[0, 0.74, -0.15]} s={[1.2, 0.04, 0.6]} m={M.woodLight} />
          {legs(1.2, 0.6, 0.72, M.black).map((l, i) => <group key={i} position={[0, 0, -0.15]}>{l}</group>)}
          <B p={[0.1, 1.0, -0.36]} s={[0.55, 0.35, 0.03]} m={M.black} />
          <B p={[0.1, 1.0, -0.344]} s={[0.51, 0.31, 0.005]} m={M.screen} />
          <Chair p={[0, 0, 0.3]} rot={Math.PI} />
        </>
      )
    case 'toilet':
      return (
        <>
          <B p={[0, 0.4, -0.25]} s={[0.38, 0.4, 0.16]} m={M.ceramic} />
          <Cyl p={[0, 0.2, 0.05]} r={0.17} rTop={0.19} h={0.4} m={M.ceramic} />
          <Cyl p={[0, 0.41, 0.05]} r={0.19} h={0.03} m={M.ceramic} />
        </>
      )
    case 'vanity':
      return (
        <>
          <B p={[0, 0.42, 0]} s={[0.9, 0.62, 0.48]} m={M.woodLight} />
          <B p={[0, 0.76, 0]} s={[0.92, 0.06, 0.5]} m={M.ceramic} />
          <Cyl p={[0, 0.9, -0.18]} r={0.015} h={0.22} m={M.metal} />
          <B p={[0, 1.55, -0.235]} s={[0.8, 0.8, 0.02]} m={M.mirror} />
        </>
      )
    case 'shower':
      return (
        <>
          <B p={[0, 0.03, 0]} s={[1, 0.06, 1]} m={M.ceramic} />
          <B p={[0, 1.05, -0.5]} s={[1, 2.0, 0.015]} m={M.glass} />
          <B p={[-0.5, 1.05, 0]} s={[0.015, 2.0, 1]} m={M.glass} />
          <Cyl p={[0.2, 2.0, 0.2]} r={0.1} h={0.02} m={M.metal} />
        </>
      )
  }
}

export default function Furniture({ item }: { item: FurnitureItem }) {
  return (
    <group position={[item.x, 0, item.z]} rotation={[0, ((item.rot ?? 0) * Math.PI) / 180, 0]}>
      {render(item)}
    </group>
  )
}
