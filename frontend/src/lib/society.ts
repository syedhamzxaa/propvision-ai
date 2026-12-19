import type { Property } from './api'
import { interiorSet } from './visuals'

/** Noor Vista Enclave: a FICTIONAL sample society (society -> buildings -> units). */

export type BuildingKind = 'tower' | 'block' | 'courtyard' | 'villa'
export type UnitStatus = 'available' | 'reserved' | 'sold'

export interface BuildingSummary {
  id: string
  name: string
  kind: BuildingKind
  listing_id?: string
  floors: number
  units_per_floor?: number
  villas?: number
  facilities: string[]
  image: string
  blurb: string
  total_units: number
  available_units: number
  price_from: number
  beds: number[]
}

export interface Unit extends Property {
  building_id: string
  floor: number | null
  floors?: number
  unit: string
  position: number
  status: UnitStatus
  view: string
  interior: string
  tour_id: string
  listing_id: string | null
  society: { id: string; name: string; building_id: string; building: string; location: string; amenities: string[]; nearby: string[] }
}

export interface Society {
  id: string
  name: string
  tagline: string
  city: string
  location: string
  description: string
  amenities: string[]
  nearby: string[]
  distances?: { place: string; km: number; drive_min: number }[]
  buildings: BuildingSummary[]
}

export interface BuildingDetail extends BuildingSummary {
  units: Unit[]
}

const API_BASE: string = import.meta.env.VITE_API_URL ?? ''

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`)
  if (!res.ok) throw new Error(`Could not load society data (HTTP ${res.status})`)
  return res.json()
}

let societyCache: Promise<Society> | null = null
export function fetchSociety(): Promise<Society> {
  societyCache ??= get<Society>('/api/society').catch((e) => {
    societyCache = null
    throw e
  })
  return societyCache
}

const buildingCache = new Map<string, Promise<BuildingDetail>>()
export function fetchBuilding(id: string): Promise<BuildingDetail> {
  let p = buildingCache.get(id)
  if (!p) {
    p = get<BuildingDetail>(`/api/society/buildings/${encodeURIComponent(id)}`)
    p.catch(() => buildingCache.delete(id))
    buildingCache.set(id, p)
  }
  return p
}

export const UNIT_FILTER_KEYS = ['building', 'type', 'bedrooms', 'min_price', 'max_price', 'status', 'sort'] as const

/** Every unit in the society, filtered by the given search params (the Listings page). */
export function fetchUnits(params?: URLSearchParams): Promise<(Unit & { building_name: string })[]> {
  const clean = new URLSearchParams()
  params?.forEach((v, k) => {
    if (v && (UNIT_FILTER_KEYS as readonly string[]).includes(k)) clean.set(k, v)
  })
  const qs = clean.toString()
  return get(`/api/society/units${qs ? `?${qs}` : ''}`)
}

export function fetchUnit(id: string): Promise<Unit & { building: BuildingSummary }> {
  return get(`/api/society/units/${encodeURIComponent(id)}`)
}

export const STATUS_STYLE: Record<UnitStatus, string> = {
  available: 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200 hover:bg-emerald-400/30',
  reserved: 'border-amber-400/50 bg-amber-400/10 text-amber-200 hover:bg-amber-400/25',
  sold: 'border-zinc-600 bg-zinc-800/60 text-zinc-500',
}

export function bedsLabel(beds: number) {
  return beds === 0 ? 'Studio' : `${beds} bed`
}

/** AI-generated interior sets (public/generated/interiors/<set>/<room>.jpg). */
export const INTERIOR_ROOMS = [
  ['living', 'Living room'],
  ['kitchen', 'Kitchen'],
  ['bedroom', 'Master bedroom'],
  ['bath', 'Bathroom'],
  ['lounge', 'Family lounge'],
] as const

export function interiorRooms(set: string) {
  return interiorSet(set)
}

export const SOCIETY_IMAGES = {
  aerial: '/generated/society/aerial.jpg',
  masterplan: '/generated/society/masterplan.jpg',
  night: '/generated/society/night-aerial.jpg',
  mosque: '/generated/society/faisal-mosque.jpg',
  gate: '/generated/society/entrance-gate.jpg',
  boulevard: '/generated/society/boulevard.jpg',
  roundabout: '/generated/society/roundabout.jpg',
  courtyard: '/generated/society/courtyard.jpg',
  poolVilla: '/generated/society/pool-villa.jpg',
  villaStreet: '/generated/society/villa-street.jpg',
}
