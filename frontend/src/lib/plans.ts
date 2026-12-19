const API_BASE: string = import.meta.env.VITE_API_URL ?? ''

export type Opening = { type: 'door' | 'window' | 'opening'; at: number; w: number; sill: number; h: number; entrance?: boolean; room?: string }
export type Wall = { x1: number; y1: number; x2: number; y2: number; t: number; ext: boolean; openings: Opening[] }
/** Furniture footprint is axis-aligned in plan metres (w along x, d along y); rot is the way it faces. */
export type Item = {
  kind: string; x: number; y: number; w: number; d: number; h: number; rot: number; color: string
  base?: number; on?: boolean; top?: string; steps?: number; variant?: string; frame?: string; throw?: string; rail?: string
}
export type Room = {
  id: string; type: string; label: string; x: number; y: number; w: number; d: number; row?: string; tags: string[]
  area_m2: number; wall_color: string; floor: string; floor_color: string; furniture: Item[]; ceiling?: string
}
export type Level = { index: number; name: string; z: number; rooms: Room[]; walls: Wall[] }
export type Plan = {
  key: string; unit_id: string; building_id: string; bedrooms: number; area_sqft: number
  width: number; depth: number; ceiling: number; levels: Level[]; note: string
  style: Style
  outdoor: { balcony: number; garden: boolean; pool: boolean; exterior: string; view: string }
}
/** The look of one building's homes, taken from its own interior pictures. */
export type Style = {
  key: string; label: string; wall: string; wood: string; fabric: string; accent: string; cab: string; top: string
  ceiling: string; light: string; light_color: string; frame: string; arch: boolean; curtain: string; rug: string
  panel: string; panel_color: string; sofa: string; bed: string; art: string[]
}

const cache = new Map<string, Promise<Plan>>()
export function fetchPlan(uid: string): Promise<Plan> {
  if (!cache.has(uid)) {
    cache.set(uid, fetch(`${API_BASE}/api/plans/unit/${encodeURIComponent(uid)}`).then((r) => {
      if (!r.ok) { cache.delete(uid); throw new Error(`Could not load the floor plan (HTTP ${r.status})`) }
      return r.json()
    }))
  }
  return cache.get(uid)!
}

/** 4.27 → 14'0" */
export function feet(m: number) {
  const inches = Math.round(m / 0.0254)
  return `${Math.floor(inches / 12)}′${inches % 12}″`
}
