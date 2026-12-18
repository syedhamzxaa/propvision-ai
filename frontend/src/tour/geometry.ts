import type { FloorPlan, FurnitureItem, WallDef } from './floorplan'

/** Axis-aligned box in world space (centre + size). */
export interface Piece {
  pos: [number, number, number]
  size: [number, number, number]
}

/** 2D footprint used for collision (x/z plane). */
export interface AABB {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface WallBuild {
  solids: Piece[]
  glass: Piece[]
  skirting: Piece[]
  frames: Piece[]
  colliders: AABB[]
}

function piece(w: WallDef, s: number, e: number, y0: number, y1: number, t: number): Piece {
  const len = e - s
  const mid = (s + e) / 2
  const h = y1 - y0
  return w.axis === 'x'
    ? { pos: [mid, y0 + h / 2, w.fixed], size: [len, h, t] }
    : { pos: [w.fixed, y0 + h / 2, mid], size: [t, h, len] }
}

function footprint(w: WallDef, s: number, e: number, t: number): AABB {
  return w.axis === 'x'
    ? { minX: s, maxX: e, minZ: w.fixed - t / 2, maxZ: w.fixed + t / 2 }
    : { minX: w.fixed - t / 2, maxX: w.fixed + t / 2, minZ: s, maxZ: e }
}

/** Turns wall definitions into renderable boxes and collision footprints. */
export function buildWalls(plan: FloorPlan): WallBuild {
  const t = plan.wallThickness
  const H = plan.wallHeight
  const out: WallBuild = { solids: [], glass: [], skirting: [], frames: [], colliders: [] }

  for (const w of plan.walls) {
    // Extend by half thickness so corners close cleanly.
    const start = w.from - t / 2
    const end = w.to + t / 2
    const openings = [...(w.openings ?? [])].sort((a, b) => a.at - b.at)
    let cursor = start
    let blockStart = start // collider run (windows are solid for collision)

    const solid = (s: number, e: number) => {
      if (e - s < 1e-3) return
      out.solids.push(piece(w, s, e, 0, H, t))
      out.skirting.push(piece(w, s, e, 0, 0.1, t + 0.03))
    }

    for (const o of openings) {
      const o1 = o.at - o.width / 2
      const o2 = o.at + o.width / 2
      solid(cursor, o1)
      if (o.kind === 'window') {
        out.solids.push(piece(w, o1, o2, 0, plan.sillHeight, t))
        out.skirting.push(piece(w, o1, o2, 0, 0.1, t + 0.03))
        out.solids.push(piece(w, o1, o2, plan.windowTop, H, t))
        out.glass.push(piece(w, o1, o2, plan.sillHeight, plan.windowTop, 0.02))
        // Sill ledge + mullion
        out.frames.push(piece(w, o1 - 0.05, o2 + 0.05, plan.sillHeight - 0.03, plan.sillHeight + 0.01, t + 0.08))
        out.frames.push(piece(w, o.at - 0.025, o.at + 0.025, plan.sillHeight, plan.windowTop, 0.05))
      } else {
        const top = o.kind === 'arch' ? 2.35 : plan.doorHeight
        out.solids.push(piece(w, o1, o2, top, H, t))
        out.colliders.push(footprint(w, blockStart, o1, t))
        blockStart = o2
        if (o.kind === 'door') {
          // Door casing (two jambs + head)
          out.frames.push(piece(w, o1 - 0.06, o1, 0, top, t + 0.04))
          out.frames.push(piece(w, o2, o2 + 0.06, 0, top, t + 0.04))
          out.frames.push(piece(w, o1 - 0.06, o2 + 0.06, top, top + 0.06, t + 0.04))
        }
      }
      cursor = o2
    }
    solid(cursor, end)
    out.colliders.push(footprint(w, blockStart, end, t))
  }
  return out
}

/** Footprint (width along local x, depth along local z) for furniture that blocks walking. */
export const FOOTPRINTS: Partial<Record<FurnitureItem['type'], [number, number]>> = {
  sofa: [2.2, 0.9],
  armchair: [0.85, 0.85],
  coffeeTable: [1.1, 0.6],
  tvUnit: [1.8, 0.45],
  diningSet: [2.1, 1.5],
  plant: [0.45, 0.45],
  floorLamp: [0.35, 0.35],
  counter: [1, 0.62],
  fridge: [0.75, 0.7],
  island: [1.4, 1.2],
  bed: [1.8, 2.1],
  singleBed: [1.0, 2.0],
  nightstand: [0.5, 0.4],
  wardrobe: [1.6, 0.6],
  desk: [1.2, 0.9],
  toilet: [0.4, 0.65],
  vanity: [0.9, 0.5],
  shower: [1, 1],
}

export function furnitureCollider(item: FurnitureItem): AABB | null {
  const fp = FOOTPRINTS[item.type]
  if (!fp) return null
  let [w, d] = fp
  if (item.type === 'counter' && item.w) w = item.w
  if (item.rot === 90 || item.rot === 270) [w, d] = [d, w]
  return { minX: item.x - w / 2, maxX: item.x + w / 2, minZ: item.z - d / 2, maxZ: item.z + d / 2 }
}

export function allColliders(plan: FloorPlan, walls: WallBuild): AABB[] {
  return [
    ...walls.colliders,
    ...plan.furniture.map(furnitureCollider).filter((b): b is AABB => b !== null),
  ]
}

/**
 * Circle-vs-AABB resolution. Pushes the circle out of every box it overlaps along the
 * shortest direction, which naturally produces sliding along walls.
 */
export function resolveCollisions(x: number, z: number, r: number, boxes: AABB[]): [number, number] {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false
    for (const b of boxes) {
      if (x + r < b.minX || x - r > b.maxX || z + r < b.minZ || z - r > b.maxZ) continue
      const cx = Math.max(b.minX, Math.min(x, b.maxX))
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ))
      const dx = x - cx
      const dz = z - cz
      const d2 = dx * dx + dz * dz
      if (d2 >= r * r) continue
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2)
        const push = (r - d) / d
        x += dx * push
        z += dz * push
      } else {
        // Centre inside the box: exit through the nearest face.
        const exits = [x - b.minX + r, b.maxX - x + r, z - b.minZ + r, b.maxZ - z + r]
        const i = exits.indexOf(Math.min(...exits))
        if (i === 0) x = b.minX - r
        else if (i === 1) x = b.maxX + r
        else if (i === 2) z = b.minZ - r
        else z = b.maxZ + r
      }
      moved = true
    }
    if (!moved) break
  }
  return [x, z]
}
