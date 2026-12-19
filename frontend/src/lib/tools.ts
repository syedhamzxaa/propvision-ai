import type { Property } from './api'

const API_BASE: string = import.meta.env.VITE_API_URL ?? ''

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const j = await res.json()
      if (typeof j.detail === 'string') detail = j.detail
      else if (Array.isArray(j.detail)) detail = j.detail.map((d: { msg: string }) => d.msg).join('; ')
    } catch { /* not JSON */ }
    throw new Error(detail)
  }
  return res.json()
}

export interface EstimateOptions {
  localities: string[]
  model: { training_rows: number; test_error_pct: number }
  prefill: Record<string, { locality: string | null; type: string; area_sqft: number; bedrooms: number; bathrooms: number; price_pkr: number; name: string }>
}
export interface EstimateInput {
  locality: string
  type: 'apartment' | 'house'
  area_sqft: number
  bedrooms: number
  bathrooms: number
  age_years: number
  parking: boolean
}
export interface EstimateResult {
  estimate_pkr: number
  low_pkr: number
  high_pkr: number
  per_sqft_pkr: number
  factors: { factor: string; effect_pct: number }[]
  explanation: string
  model: { type: string; training_rows: number; test_error_pct: number; note: string }
}
export const estimateOptions = () => call<EstimateOptions>('/api/tools/estimate/options')
export const estimatePrice = (b: EstimateInput) => call<EstimateResult>('/api/tools/estimate', b)

export interface SocietyEstimateOptions {
  buildings: { id: string; name: string; kind: string; floors: number | null; unit_types: { bedrooms: number; area_sqft: number }[] }[]
  model: { type: string; trained_on: string; train_rows: number; test_rows: number; test_error_pct: number; test_r2: number; features: string[]; note: string }
  ai: string
}
export interface SocietyEstimateInput { building: string; bedrooms: number; area_sqft: number; floor: number | null; view: string | null }
export interface SocietyEstimateResult {
  estimate_pkr: number
  low_pkr: number
  high_pkr: number
  per_sqft_pkr: number
  inputs: { building: string; bedrooms: number; area_sqft: number; floor: number | null; view: string }
  factors: { factor: string; effect_pct: number }[]
  comparables: { id: string; name: string; price_pkr: number; area_sqft: number; floor: number | null; status: string }[]
  model: SocietyEstimateOptions['model']
  explanation: string
  explained_by: 'gemini' | 'claude' | 'groq' | 'offline'
}
export const societyEstimateOptions = () => call<SocietyEstimateOptions>('/api/tools/estimate/society/options')
export const societyEstimate = (b: SocietyEstimateInput) => call<SocietyEstimateResult>('/api/tools/estimate/society', b)

export interface InvestInput {
  price: number
  monthly_rent: number
  down_payment_pct: number
  loan_rate_pct: number
  loan_years: number
  maintenance_pct: number
  vacancy_pct: number
  tax_and_fees_pct: number
  management_pct: number
  appreciation_pct: number
  hold_years: number
  closing_costs_pct: number
}
export interface InvestResult {
  gross_yield_pct: number
  net_yield_pct: number
  annual_rent_pkr: number
  effective_rent_pkr: number
  expenses_pkr: Record<string, number>
  total_expenses_pkr: number
  noi_pkr: number
  monthly_loan_payment_pkr: number
  annual_cash_flow_pkr: number
  cash_invested_pkr: number
  cash_on_cash_pct: number | null
  future_value_pkr: number
  loan_balance_end_pkr: number
  total_profit_pkr: number
  total_roi_pct: number | null
  annualised_roi_pct: number | null
  assumptions: string[]
}
export const investDefaults = (pid: string) => call<{ price: number; monthly_rent: number; name: string }>(`/api/tools/invest/defaults/${encodeURIComponent(pid)}`)
export const investCalc = (b: InvestInput) => call<InvestResult>('/api/tools/invest', b)

export interface RecommendResult {
  filters: Record<string, unknown>
  parser: 'claude' | 'gemini' | 'groq' | 'rules'
  results: { property: Property & { building_id?: string; floor?: number; view?: string; status?: string }; score: number; match_pct: number | null; reasons: string[]; trade_offs: string[] }[]
}
export const recommend = (query: string) => call<RecommendResult>('/api/tools/recommend', { query })

export interface DesignResult {
  style: string
  palette: string[]
  ideas: string[]
  source: 'claude' | 'gemini' | 'groq' | 'rules'
  seen: string | null
  keep: string[]
  used_photo: boolean
  budget_pkr: { low: number; high: number }
  image: string | null
  image_note: string
}
export const designIdeas = (b: { style: string; room: string; prompt: string; room_sqft: number; image_path?: string; image_data?: string }) => call<DesignResult>('/api/tools/design', b)

/** PKR in crore/lakh, also for negatives. */
export function pkr(v: number): string {
  const sign = v < 0 ? '−' : ''
  const a = Math.abs(v)
  if (a >= 10_000_000) return `${sign}PKR ${(a / 10_000_000).toFixed(2)} crore`
  if (a >= 100_000) return `${sign}PKR ${(a / 100_000).toFixed(1)} lakh`
  return `${sign}PKR ${Math.round(a).toLocaleString('en-PK')}`
}
