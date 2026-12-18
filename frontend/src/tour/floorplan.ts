/**
 * Data-driven floor plan for the SAMPLE 3-bedroom apartment.
 * Units are metres. Plan coordinates: x grows east, z grows south.
 * This layout is invented for demonstration — it is not a replica of any real property.
 */

export type FloorKind = 'wood' | 'tile' | 'stone'

export interface Room {
  id: string
  name: string
  x1: number
  z1: number
  x2: number
  z2: number
  floor: FloorKind
  /** Ceiling light position (x, z); omitted = no point light (saves GPU). */
  light?: [number, number]
}

export interface Opening {
  /** Centre of the opening along the wall. */
  at: number
  width: number
  kind: 'door' | 'arch' | 'window'
}

export interface WallDef {
  /** 'x' = wall runs along x at z = fixed; 'z' = runs along z at x = fixed. */
  axis: 'x' | 'z'
  fixed: number
  from: number
  to: number
  openings?: Opening[]
}

export type FurnitureType =
  | 'sofa' | 'armchair' | 'coffeeTable' | 'tvUnit' | 'rug' | 'diningSet' | 'plant' | 'floorLamp'
  | 'counter' | 'fridge' | 'island'
  | 'bed' | 'singleBed' | 'nightstand' | 'wardrobe' | 'desk'
  | 'toilet' | 'vanity' | 'shower'

export interface FurnitureItem {
  type: FurnitureType
  x: number
  z: number
  /** Degrees about the vertical axis; 0 = front faces +z (south). */
  rot?: 0 | 90 | 180 | 270
  /** Length override (counters). */
  w?: number
}

export interface FloorPlan {
  name: string
  width: number
  depth: number
  wallHeight: number
  wallThickness: number
  doorHeight: number
  sillHeight: number
  windowTop: number
  eyeHeight: number
  spawn: { x: number; z: number; yaw: number }
  /** Order matters: first match wins (put rooms nested inside others first). */
  rooms: Room[]
  walls: WallDef[]
  furniture: FurnitureItem[]
}

export const SAMPLE_3BED: FloorPlan = {
  name: 'Sample 3-Bedroom Apartment',
  width: 14,
  depth: 10,
  wallHeight: 2.7,
  wallThickness: 0.15,
  doorHeight: 2.1,
  sillHeight: 0.9,
  windowTop: 2.25,
  eyeHeight: 1.6,
  spawn: { x: 6, z: 6.3, yaw: 0 },
  rooms: [
    { id: 'ensuite', name: 'Ensuite Bathroom', x1: 12, z1: 3.2, x2: 14, z2: 5, floor: 'tile' },
    { id: 'living', name: 'Living & Dining', x1: 0, z1: 0, x2: 8, z2: 5, floor: 'wood', light: [4, 2.5] },
    { id: 'master', name: 'Master Bedroom', x1: 8, z1: 0, x2: 14, z2: 5, floor: 'wood', light: [10.5, 2.4] },
    { id: 'kitchen', name: 'Kitchen', x1: 0, z1: 5, x2: 4, z2: 10, floor: 'stone', light: [2, 7.5] },
    { id: 'hall', name: 'Hallway', x1: 4, z1: 5, x2: 14, z2: 7, floor: 'wood', light: [9, 6] },
    { id: 'bath', name: 'Bathroom', x1: 4, z1: 7, x2: 6.5, z2: 10, floor: 'tile' },
    { id: 'bed2', name: 'Bedroom 2', x1: 6.5, z1: 7, x2: 10, z2: 10, floor: 'wood', light: [8.25, 8.5] },
    { id: 'bed3', name: 'Bedroom 3', x1: 10, z1: 7, x2: 14, z2: 10, floor: 'wood', light: [12, 8.5] },
  ],
  walls: [
    // Exterior
    { axis: 'x', fixed: 0, from: 0, to: 14, openings: [
      { at: 2.5, width: 1.8, kind: 'window' }, { at: 5.5, width: 1.8, kind: 'window' },
    ] },
    { axis: 'x', fixed: 10, from: 0, to: 14, openings: [
      { at: 2.2, width: 1.4, kind: 'window' }, { at: 8.25, width: 1.5, kind: 'window' },
      { at: 12, width: 1.6, kind: 'window' },
    ] },
    { axis: 'z', fixed: 0, from: 0, to: 10, openings: [{ at: 2.5, width: 1.6, kind: 'window' }] },
    { axis: 'z', fixed: 14, from: 0, to: 10, openings: [{ at: 1.6, width: 1.6, kind: 'window' }] },
    // Living | master
    { axis: 'z', fixed: 8, from: 0, to: 5 },
    // Living/kitchen/master | hallway line
    { axis: 'x', fixed: 5, from: 0, to: 14, openings: [
      { at: 2, width: 1.4, kind: 'arch' }, { at: 6, width: 1.6, kind: 'arch' },
      { at: 9.5, width: 0.9, kind: 'door' },
    ] },
    // Kitchen | hall + bathroom
    { axis: 'z', fixed: 4, from: 5, to: 10, openings: [{ at: 6, width: 0.9, kind: 'door' }] },
    // Hallway south side
    { axis: 'x', fixed: 7, from: 4, to: 14, openings: [
      { at: 5.25, width: 0.85, kind: 'door' }, { at: 8.25, width: 0.9, kind: 'door' },
      { at: 12, width: 0.9, kind: 'door' },
    ] },
    { axis: 'z', fixed: 6.5, from: 7, to: 10 },
    { axis: 'z', fixed: 10, from: 7, to: 10 },
    // Ensuite
    { axis: 'x', fixed: 3.2, from: 12, to: 14 },
    { axis: 'z', fixed: 12, from: 3.2, to: 5, openings: [{ at: 4.1, width: 0.8, kind: 'door' }] },
  ],
  furniture: [
    // Living & dining
    { type: 'rug', x: 3, z: 2.4 },
    { type: 'tvUnit', x: 3, z: 0.33 },
    { type: 'sofa', x: 3, z: 3.9, rot: 180 },
    { type: 'coffeeTable', x: 3, z: 2.45 },
    { type: 'armchair', x: 0.75, z: 2.3, rot: 90 },
    { type: 'diningSet', x: 6.5, z: 2.2, rot: 90 },
    { type: 'plant', x: 7.6, z: 0.4 },
    { type: 'floorLamp', x: 0.4, z: 4.5 },
    // Kitchen
    { type: 'fridge', x: 0.42, z: 5.45, rot: 90 },
    { type: 'counter', x: 0.38, z: 7.7, rot: 90, w: 3.3 },
    { type: 'counter', x: 2.35, z: 9.62, rot: 180, w: 2.9 },
    { type: 'island', x: 2.4, z: 7.4, rot: 90 },
    // Master bedroom + ensuite
    { type: 'bed', x: 10.5, z: 1.15 },
    { type: 'nightstand', x: 9.3, z: 0.3 },
    { type: 'nightstand', x: 11.7, z: 0.3 },
    { type: 'wardrobe', x: 8.4, z: 3.2, rot: 90 },
    { type: 'armchair', x: 13.3, z: 2.4, rot: 270 },
    { type: 'vanity', x: 13, z: 3.48 },
    { type: 'toilet', x: 13.6, z: 4.5, rot: 270 },
    // Bathroom
    { type: 'shower', x: 5.9, z: 9.4 },
    { type: 'toilet', x: 4.42, z: 9.5, rot: 90 },
    { type: 'vanity', x: 4.33, z: 8, rot: 90 },
    // Bedroom 2
    { type: 'singleBed', x: 7.6, z: 9.35, rot: 90 },
    { type: 'desk', x: 9.6, z: 8.2, rot: 270 },
    { type: 'plant', x: 6.85, z: 7.4 },
    // Bedroom 3
    { type: 'bed', x: 12.85, z: 8.95, rot: 270 },
    { type: 'nightstand', x: 13.65, z: 7.7, rot: 270 },
    { type: 'wardrobe', x: 10.4, z: 8.5, rot: 90 },
  ],
}

export function roomAt(plan: FloorPlan, x: number, z: number): Room | undefined {
  return plan.rooms.find((r) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2)
}
