/**
 * AI-generated visualisations supplied by the project owner (see ASSET_CREDITS.md).
 * They are illustrations of the fictional sample listings, not photos of real buildings.
 */

export const AI_LABEL = 'AI-generated visualisation'

export interface Room {
  id: string
  name: string
  src: string
}

export interface Visuals {
  building: string
  /** Wider, more cinematic shot used for heroes where one exists. */
  hero?: string
  rooms: Room[]
}

const g = (f: string) => `/generated/${f}.jpg`

/** Full-size AI-generated interior sets (public/generated/interiors/<set>/<room>.jpg). */
function setRooms(set: string, names: Partial<Record<string, string>> = {}): Room[] {
  const base: [string, string][] = [
    ['living', 'Living room'],
    ['kitchen', 'Kitchen'],
    ['bedroom', 'Master bedroom'],
    ['bath', 'Bathroom'],
    ['lounge', 'Family lounge'],
  ]
  return base.map(([room, name]) => ({ id: room, name: names[room] ?? name, src: `/generated/interiors/${set}/${room}.jpg` }))
}

/**
 * Per-building interior sets from the owner's own images (closeups/interiors/<building>),
 * each with its own rooms. A few earlier rooms are kept where the new set had none.
 */
export const BUILDING_INTERIORS: Record<string, [string, string][]> = {
  crest: [
    ['living', 'Living room'], ['kitchen', 'Kitchen & dining'], ['bedroom', 'Master bedroom'], ['bath', 'Bathroom'],
    ['study', 'Study'], ['terrace', 'Sky terrace'], ['lobby', 'Lobby'], ['gym', "Residents' gym"], ['pool', 'Rooftop pool'],
  ],
  pinewood: [
    ['living', 'Living room'], ['lounge', 'Family lounge'], ['kitchen', 'Kitchen & dining'], ['bedroom', 'Master bedroom'],
    ['closet', 'Walk-in closet'], ['bath', 'Bathroom'], ['study', 'Study'], ['cinema', 'Home cinema'], ['terrace', 'Rooftop terrace'],
  ],
  hillview: [
    ['living', 'Living room'], ['lounge', 'TV lounge'], ['kitchen', 'Kitchen & dining'], ['bedroom', 'Master bedroom'],
    ['bath', 'Bathroom'], ['study', 'Study'], ['lobby', 'Lobby'],
  ],
  manor: [
    ['living', 'Drawing room'], ['dining', 'Dining & kitchen'], ['bedroom', 'Master bedroom'], ['bath', 'Bathroom'],
    ['library', 'Library'], ['lounge', 'Family lounge'],
  ],
  terracotta: [
    ['living', 'Living room'], ['kitchen', 'Dining & kitchen'], ['bedroom', 'Master bedroom'], ['bath', 'Bathroom'], ['study', 'Study'],
  ],
  'garden-east': [
    ['living', 'Living room'], ['majlis', 'Formal lounge'], ['kitchen', 'Kitchen & dining'], ['bedroom', 'Master bedroom'],
    ['bath', 'Bathroom'], ['hall', 'Entrance hall'], ['pool', 'Courtyard & pool'],
  ],
}

/** Rooms of an interior set: a building's own set, else the standard five rooms. */
export function interiorSet(set: string): Room[] {
  const own = BUILDING_INTERIORS[set]
  if (!own) return setRooms(set)
  return own.map(([room, name]) => ({ id: room, name, src: `/generated/interiors/${set}/${room}.jpg` }))
}

export const VISUALS: Record<string, Visuals> = {
  p1: {
    building: g('b1'),
    hero: g('p1-tower'),
    rooms: [
      { id: 'living', name: 'Living & dining', src: g('p1-living') },
      { id: 'view', name: 'Lounge · Margalla view', src: g('p1-living-hills') },
      { id: 'kitchen', name: 'Kitchen', src: g('p1-kitchen') },
      { id: 'bedroom', name: 'Master bedroom', src: g('p1-suite') },
      { id: 'bedroom2', name: 'Second bedroom', src: '/generated/interiors/hills/bedroom.jpg' },
      { id: 'bath', name: 'Ensuite bathroom', src: g('p1-bath') },
      { id: 'spa', name: 'Spa bathroom', src: g('p1-spa') },
      { id: 'lounge', name: 'Family lounge', src: '/generated/interiors/hills/lounge.jpg' },
    ],
  },
  p2: { building: g('b2'), rooms: setRooms('city', { lounge: 'TV lounge' }) },
  p3: { building: g('b3'), rooms: setRooms('garden') },
  p4: { building: g('b4'), rooms: setRooms('arches', { living: 'Drawing room' }) },
  p5: { building: g('b5'), rooms: interiorSet('pinewood') },
  p6: { building: g('b6'), rooms: setRooms('lavender', { bedroom: 'Studio bedroom' }) },
  p7: { building: g('b7'), rooms: setRooms('blush') },
  p8: { building: g('b8'), rooms: setRooms('navy') },
}

export function visualsFor(id: string): Visuals | undefined {
  return VISUALS[id]
}

/* ---------- Building hotspots (public/generated/hotspots/<id>.json) ---------- */

export interface UnitColumn {
  unit: string
  x: number
  w: number
  beds: number
  sqft: number
  priceFactor?: number
  room?: string
}

export interface HotspotFile {
  image: string
  mode: 'floors' | 'rooms'
  grid?: { top: number; bottom: number; floors: number; units: UnitColumn[] }
  featured?: { floor: number; unit: string }
  hotspots: RawHotspot[]
}

interface RawHotspot {
  id: string
  label: string
  sub?: string
  x: number
  y: number
  w: number
  h: number
  room?: string
  floor?: string | number
}

/** A clickable area on the building image. All coordinates are % of the image. */
export interface Hotspot extends RawHotspot {
  /** Floor band (for apartment towers) so the whole floor can glow on hover. */
  band?: { y: number; h: number }
  beds?: number
  sqft?: number
  priceFactor?: number
  featured?: boolean
}

export function fetchHotspots(id: string): Promise<HotspotFile | null> {
  return fetchHotspotFile(`/generated/hotspots/${encodeURIComponent(id)}.json`)
}

export async function fetchHotspotFile(url: string): Promise<HotspotFile | null> {
  const res = await fetch(url)
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null
  return res.json()
}

/** Expands a tower grid (floors × unit columns) into individual hotspots. */
export function expandHotspots(file: HotspotFile): Hotspot[] {
  const out: Hotspot[] = [...file.hotspots]
  const grid = file.grid
  if (!grid) return out
  const pitch = (grid.bottom - grid.top) / grid.floors
  for (let i = 0; i < grid.floors; i++) {
    const floor = grid.floors - i // floor 1 is the lowest residential floor
    const y = grid.top + i * pitch
    for (const u of grid.units) {
      const featured = file.featured?.floor === floor && file.featured.unit === u.unit
      // Higher floors carry a small premium; purely indicative for the sample.
      const premium = 1 + (floor - (file.featured?.floor ?? floor)) * 0.012
      out.push({
        id: `f${floor}-${u.unit}`,
        label: `Floor ${floor} · Unit ${floor}${u.unit}`,
        x: u.x,
        y: y + 0.3,
        w: u.w,
        h: pitch - 0.6,
        band: { y, h: pitch },
        floor,
        room: u.room ?? 'living',
        beds: u.beds,
        sqft: u.sqft,
        priceFactor: (u.priceFactor ?? 1) * premium,
        featured,
      })
    }
  }
  return out
}

/** Pre-blurred small copy of a generated photo (scripts/make_backdrops.py), for stage backdrops. */
export function backdrop(src: string): string | null {
  return src.startsWith('/generated/') && src.endsWith('.jpg') ? src.replace(/\.jpg$/, '-bg.jpg') : null
}
