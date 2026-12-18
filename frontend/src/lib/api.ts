export interface Property {
  id: string
  name: string
  city: string
  location: string
  type: string
  bedrooms: number
  bathrooms: number
  area_sqft: number
  price_pkr: number
  has_3d_tour: boolean
  facilities: string[]
  images: string[]
  description: string
  is_sample: boolean
  /** Set when this listing is a unit in the Noor Vista sample society. */
  society_unit?: { society_id: string; building_id: string; building: string; floor: number; unit: string; unit_id: string }
  /** Real photo of the surrounding area (not the property itself). */
  area_photo?: AreaPhoto
}

export interface AreaPhoto {
  src: string
  caption: string
  /** 'building' = a real, similar building elsewhere; 'area' = a landmark or street nearby. */
  kind?: 'building' | 'area'
  credit: { title: string; author: string; licence: string; licenceUrl?: string; sourceUrl: string }
}

// Empty in dev: Vite proxies /api to the FastAPI server on :8000.
const API_BASE: string = import.meta.env.VITE_API_URL ?? ''

export const FILTER_KEYS = [
  'q', 'city', 'type', 'bedrooms', 'min_price', 'max_price', 'min_area', 'max_area',
] as const

export async function fetchProperties(params?: URLSearchParams): Promise<Property[]> {
  const clean = new URLSearchParams()
  params?.forEach((value, key) => {
    if (value && (FILTER_KEYS as readonly string[]).includes(key)) clean.set(key, value)
  })
  const qs = clean.toString()
  const res = await fetch(`${API_BASE}/api/properties${qs ? `?${qs}` : ''}`)
  if (!res.ok) throw new Error(`Could not load listings (HTTP ${res.status})`)
  return res.json()
}

export async function fetchProperty(id: string): Promise<Property | null> {
  const res = await fetch(`${API_BASE}/api/properties/${encodeURIComponent(id)}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Could not load property (HTTP ${res.status})`)
  return res.json()
}

export function formatPKR(value: number): string {
  if (value >= 10_000_000) return `PKR ${+(value / 10_000_000).toFixed(2)} Crore`
  if (value >= 100_000) return `PKR ${+(value / 100_000).toFixed(1)} Lakh`
  return `PKR ${value.toLocaleString('en-PK')}`
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface AskResult {
  answer: string
  /** 'claude' = live AI answer; 'offline' = rule-based answer from the listing data. */
  source: 'claude' | 'offline'
}

export async function askAboutProperty(id: string, question: string, history: ChatTurn[]): Promise<AskResult> {
  const res = await fetch(`${API_BASE}/api/properties/${encodeURIComponent(id)}/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history: history.slice(-12) }),
  })
  if (!res.ok) throw new Error(`The assistant is unavailable (HTTP ${res.status})`)
  return res.json()
}
