import { useMemo } from 'react'
import * as THREE from 'three'
import type { FloorPlan } from './floorplan'
import Furniture from './Furniture'
import type { WallBuild } from './geometry'
import { getMaterials, TEX_METRES } from './materials'

function scaledPlane(w: number, d: number, metres: number) {
  const g = new THREE.PlaneGeometry(w, d)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / metres, (uv.getY(i) * d) / metres)
  return g
}

/** True if a wall piece borders a bathroom (gets tiled finish). */
function nearBath(plan: FloorPlan, pos: [number, number, number]) {
  return plan.rooms.some(
    (r) => r.floor === 'tile' && pos[0] >= r.x1 - 0.1 && pos[0] <= r.x2 + 0.1 && pos[2] >= r.z1 - 0.1 && pos[2] <= r.z2 + 0.1,
  )
}

/** Procedurally built apartment: floors, walls, windows, ceiling, lights and furniture. */
export default function Apartment({ plan, walls }: { plan: FloorPlan; walls: WallBuild }) {
  const M = getMaterials()

  const floors = useMemo(
    () =>
      plan.rooms.map((r) => ({
        room: r,
        geo: scaledPlane(r.x2 - r.x1, r.z2 - r.z1, TEX_METRES[r.floor]),
      })),
    [plan],
  )

  return (
    <group>
      {/* Floors (ensuite is drawn slightly higher so it wins over the master floor beneath it) */}
      {floors.map(({ room: r, geo }, i) => (
        <mesh
          key={r.id}
          geometry={geo}
          material={M.floor[r.floor]}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[(r.x1 + r.x2) / 2, i === 0 ? 0.002 : 0, (r.z1 + r.z2) / 2]}
        />
      ))}

      {/* Ceiling */}
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        position={[plan.width / 2, plan.wallHeight, plan.depth / 2]}
        material={M.ceiling}
      >
        <planeGeometry args={[plan.width + 0.4, plan.depth + 0.4]} />
      </mesh>

      {/* Walls */}
      {walls.solids.map((p, i) => (
        <mesh key={`w${i}`} position={p.pos} material={nearBath(plan, p.pos) ? M.bathWall : M.wall}>
          <boxGeometry args={p.size} />
        </mesh>
      ))}
      {walls.skirting.map((p, i) => (
        <mesh key={`s${i}`} position={p.pos} material={M.skirting}>
          <boxGeometry args={p.size} />
        </mesh>
      ))}
      {walls.frames.map((p, i) => (
        <mesh key={`f${i}`} position={p.pos} material={M.frame}>
          <boxGeometry args={p.size} />
        </mesh>
      ))}
      {walls.glass.map((p, i) => (
        <mesh key={`g${i}`} position={p.pos} material={M.glass} renderOrder={1}>
          <boxGeometry args={p.size} />
        </mesh>
      ))}

      {/* Ceiling fixtures + lights (no shadows: cheap on integrated GPUs) */}
      {plan.rooms
        .filter((r) => r.light)
        .map((r) => {
          const [x, z] = r.light!
          return (
            <group key={`l${r.id}`} position={[x, plan.wallHeight, z]}>
              <mesh position={[0, -0.02, 0]} material={M.ceilingLight}>
                <cylinderGeometry args={[0.22, 0.22, 0.03, 24]} />
              </mesh>
              <pointLight position={[0, -0.35, 0]} intensity={4.5} distance={7.5} decay={1.6} color="#ffe8c8" />
            </group>
          )
        })}

      {plan.furniture.map((f, i) => (
        <Furniture key={i} item={f} />
      ))}
    </group>
  )
}
