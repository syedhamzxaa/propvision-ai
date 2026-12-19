/**
 * How each building's interior rooms connect, for the "Explore inside" tour (src/pages/Walk.tsx).
 *
 * plan: the room's box on a small schematic floor plan, in grid units [x, y, w, h].
 * doors: where, in that room's photo, the way to a neighbouring room is (percent of the photo's
 * width and height). Placed by eye on a door, opening, glass door or corridor; a door at
 * y ≥ 80 is "behind you" (drawn as a back arrow at the bottom).
 * Room ids match the interior sets in visuals.ts (BUILDING_INTERIORS / setRooms).
 */
export type Door = [x: number, y: number]
export interface PlanRoom { plan: [number, number, number, number]; doors: Record<string, Door> }
export type HousePlan = Record<string, PlanRoom>

const BACK: Door = [50, 86]

/** The four earlier sets (city, hills, lavender, garden) share one apartment layout. */
function flat(d: { living: Record<string, Door>; kitchen: Door; bedroom: Record<string, Door>; lounge: Door }): HousePlan {
  return {
    living: { plan: [0, 0, 2, 1], doors: d.living },
    kitchen: { plan: [2, 0, 1, 1], doors: { living: d.kitchen } },
    lounge: { plan: [0, 1, 1, 1], doors: { living: d.lounge } },
    bedroom: { plan: [1, 1, 1, 1], doors: d.bedroom },
    bath: { plan: [2, 1, 1, 1], doors: { bedroom: BACK } },
  }
}

export const HOUSE_PLANS: Record<string, HousePlan> = {
  crest: {
    bedroom: { plan: [0, 0, 2, 1], doors: { living: [12, 52], bath: [88, 45] } },
    bath: { plan: [2, 0, 1, 1], doors: { bedroom: BACK } },
    terrace: { plan: [3, 0, 1, 2], doors: { living: [20, 55], pool: [75, 62] } },
    study: { plan: [0, 1, 1, 1], doors: { living: [86, 50] } },
    living: { plan: [1, 1, 2, 1], doors: { kitchen: [12, 55], study: [30, 58], terrace: [62, 48], bedroom: [88, 52], lobby: BACK } },
    kitchen: { plan: [0, 2, 2, 1], doors: { living: [12, 50] } },
    lobby: { plan: [2, 2, 2, 1], doors: { gym: [15, 55], pool: [40, 50], living: [76, 45] } },
    gym: { plan: [0, 3, 2, 1], doors: { pool: [15, 50], lobby: [82, 50] } },
    pool: { plan: [2, 3, 2, 1], doors: { lobby: [30, 45], gym: [15, 62], terrace: [78, 40] } },
  },
  pinewood: {
    terrace: { plan: [0, 0, 4, 1], doors: { living: [30, 60], kitchen: [80, 60] } },
    living: { plan: [0, 1, 2, 1], doors: { study: [12, 55], terrace: [35, 45], lounge: [86, 50], cinema: BACK } },
    lounge: { plan: [2, 1, 1, 1], doors: { living: [12, 50], terrace: [50, 45], kitchen: [88, 50], bedroom: BACK } },
    kitchen: { plan: [3, 1, 1, 1], doors: { lounge: [12, 50], terrace: [88, 50] } },
    study: { plan: [0, 2, 1, 1], doors: { living: BACK } },
    cinema: { plan: [1, 2, 1, 1], doors: { living: [12, 50] } },
    bedroom: { plan: [2, 2, 1, 1], doors: { lounge: BACK, closet: [88, 45] } },
    closet: { plan: [3, 2, 1, 1], doors: { bedroom: [12, 50], bath: [72, 45] } },
    bath: { plan: [3, 3, 1, 1], doors: { closet: BACK } },
  },
  hillview: {
    lobby: { plan: [0, 0, 1, 2], doors: { living: [86, 55] } },
    living: { plan: [1, 0, 2, 1], doors: { lobby: [12, 50], kitchen: [22, 45], lounge: [88, 50], study: BACK } },
    lounge: { plan: [3, 0, 1, 1], doors: { living: [12, 50], bedroom: [88, 50] } },
    kitchen: { plan: [1, 1, 1, 1], doors: { living: [12, 50] } },
    study: { plan: [2, 1, 1, 1], doors: { living: BACK } },
    bedroom: { plan: [3, 1, 1, 1], doors: { lounge: [10, 55], bath: [88, 50] } },
    bath: { plan: [3, 2, 1, 1], doors: { bedroom: BACK } },
  },
  manor: {
    dining: { plan: [0, 0, 2, 1], doors: { library: [12, 55], bedroom: [88, 55] } },
    library: { plan: [2, 0, 1, 1], doors: { dining: [86, 55] } },
    bedroom: { plan: [0, 1, 2, 1], doors: { dining: [12, 55], bath: [88, 50] } },
    bath: { plan: [2, 1, 1, 1], doors: { bedroom: BACK } },
  },
  terracotta: {
    living: { plan: [0, 0, 2, 1], doors: { kitchen: [12, 52], bedroom: [88, 52], study: BACK } },
    kitchen: { plan: [2, 0, 1, 1], doors: { living: BACK } },
    study: { plan: [0, 1, 1, 1], doors: { living: BACK } },
    bedroom: { plan: [1, 1, 1, 1], doors: { living: [12, 55], bath: [80, 45] } },
    bath: { plan: [2, 1, 1, 1], doors: { bedroom: BACK } },
  },
  'garden-east': {
    pool: { plan: [0, 0, 3, 1], doors: { living: [30, 55], kitchen: [60, 55] } },
    living: { plan: [0, 1, 1, 1], doors: { pool: [30, 55], kitchen: [82, 50], hall: BACK } },
    kitchen: { plan: [1, 1, 1, 1], doors: { living: [12, 50], pool: [75, 50], majlis: BACK } },
    majlis: { plan: [2, 1, 1, 1], doors: { kitchen: [12, 55], hall: BACK } },
    hall: { plan: [0, 2, 2, 1], doors: { living: [15, 55], majlis: [35, 50], bedroom: [88, 55] } },
    bedroom: { plan: [2, 2, 1, 1], doors: { hall: [88, 50] } },
  },
  city: flat({ living: { lounge: [12, 50], kitchen: [86, 50], bedroom: BACK }, kitchen: [12, 50], bedroom: { living: BACK, bath: [90, 45] }, lounge: [86, 50] }),
  hills: flat({ living: { lounge: [12, 55], kitchen: [75, 50], bedroom: BACK }, kitchen: [12, 55], bedroom: { living: BACK, bath: [88, 50] }, lounge: [86, 50] }),
  lavender: flat({ living: { lounge: [15, 55], kitchen: [75, 50], bedroom: BACK }, kitchen: [30, 50], bedroom: { living: [12, 55], bath: [88, 50] }, lounge: [86, 55] }),
  garden: flat({ living: { lounge: [14, 55], kitchen: [85, 50], bedroom: BACK }, kitchen: [40, 50], bedroom: { living: BACK, bath: [88, 50] }, lounge: [12, 55] }),
}

/** Shortest chain of rooms from one to another through the doors (both ends included). */
export function roomPath(plan: HousePlan, from: string, to: string): string[] {
  const prev = new Map<string, string>([[from, '']])
  const queue = [from]
  while (queue.length) {
    const r = queue.shift()!
    if (r === to) break
    for (const n of Object.keys(plan[r]?.doors ?? {})) {
      if (!prev.has(n) && plan[n]) { prev.set(n, r); queue.push(n) }
    }
  }
  if (!prev.has(to)) return [from, to]
  const path = [to]
  while (path[0] !== from) path.unshift(prev.get(path[0])!)
  return path
}
