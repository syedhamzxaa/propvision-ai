const API_BASE: string = import.meta.env.VITE_API_URL ?? ''

export interface HomeCard {
  id: string
  name: string
  building_id: string
  building: string
  type: 'apartment' | 'house'
  bedrooms: number
  bathrooms: number
  area_sqft: number
  price_pkr: number
  price: string
  price_per_sqft: number
  floor: number | null
  view: string | null
  status: string
  est_monthly_rent_pkr?: number
  gross_yield_pct?: number
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export type AgentEvent =
  | { type: 'start'; mode: 'claude' | 'gemini' | 'groq' | 'offline'; model: string | null }
  | { type: 'thought'; text: string }
  | { type: 'notice'; text: string }
  | { type: 'tool_call'; id: string; name: string; label: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; summary: string; ms: number; data: any }
  | { type: 'answer'; text: string }
  | { type: 'usage'; input: number; output: number }
  | { type: 'error'; message: string }
  | { type: 'done'; mode: 'claude' | 'gemini' | 'groq' | 'offline'; seconds: number }

export interface ToolInfo { name: string; label: string; description: string }

export function sessionId(): string {
  let id = sessionStorage.getItem('pv-agent-session')
  if (!id) {
    id = Math.random().toString(36).slice(2, 12)
    sessionStorage.setItem('pv-agent-session', id)
  }
  return id
}

/** Runs the agent and calls onEvent for each step as it streams in (NDJSON). */
export async function runAgent(message: string, history: { role: 'user' | 'assistant'; content: string }[],
  onEvent: (e: AgentEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(`${API_BASE}/api/agent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history, session_id: sessionId() }),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(res.status === 422 ? 'Message is empty or too long.' : `The agent is offline (HTTP ${res.status}).`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line) onEvent(JSON.parse(line) as AgentEvent)
    }
  }
  if (buf.trim()) onEvent(JSON.parse(buf) as AgentEvent)
}

export async function agentTools(): Promise<{ tools: ToolInfo[]; mode: 'claude' | 'gemini' | 'groq' | 'offline'; model: string; chain?: string[] }> {
  const r = await fetch(`${API_BASE}/api/agent/tools`)
  if (!r.ok) throw new Error('offline')
  return r.json()
}

export async function confirmVisit(id: string, unitId = '', slot = ''): Promise<{ status: string; slot: string }> {
  const r = await fetch(`${API_BASE}/api/agent/visits/${encodeURIComponent(id)}/confirm`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ unit_id: unitId, slot }),
  })
  if (!r.ok) throw new Error('Could not confirm (the server may have restarted). Ask the agent again.')
  return r.json()
}

export async function getShortlist(): Promise<HomeCard[]> {
  const r = await fetch(`${API_BASE}/api/agent/shortlist?session_id=${encodeURIComponent(sessionId())}`)
  if (!r.ok) return []
  return (await r.json()).homes
}
