import { useState, type FormEvent } from 'react'
import { Check, Minus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import PropertyVisual from '../../components/PropertyVisual'
import { imgSet } from '../../lib/img'
import { recommend, pkr, type RecommendResult } from '../../lib/tools'
import { Panel, SubmitButton, ToolError, ToolPage } from './shared'

const EXAMPLES = [
  '3 bed apartment with a lake view under 7 crore',
  'Villa with a garden under 15 crore',
  'Family of 5, high floor, available now',
  '2 bed in Orchid Square',
  'Sasta flat with Margalla view',
  'Rental investment flat',
]
const VIEW: Record<string, string> = { lake: 'lake view', hills: 'Margalla Hills view', garden: 'private garden' }
const BUILDING: Record<string, string> = {
  crest: 'Margalla Crest', pinewood: 'Pinewood Heights', hillview: 'Hillview', courtyard: 'Faisal Courtyard', orchid: 'Orchid Square',
  manor: 'The Manor', terracotta: 'Terracotta Villas', garden: 'Garden Villas West', 'garden-east': 'Garden Villas East',
}

function describe(f: Record<string, unknown>): string[] {
  const out: string[] = []
  if (f.city) out.push(String(f.city))
  if (f.area) out.push(`Area: ${String(f.area).toUpperCase().length <= 4 ? String(f.area).toUpperCase() : String(f.area)}`)
  if (f.building) out.push(BUILDING[String(f.building)] ?? String(f.building))
  if (f.type) out.push(f.type === 'house' ? 'villa' : String(f.type))
  if (f.min_bedrooms) out.push(`${f.min_bedrooms}+ beds`)
  if (f.max_bedrooms) out.push(`≤ ${f.max_bedrooms} beds`)
  if (f.min_price) out.push(`from ${pkr(Number(f.min_price))}`)
  if (f.max_price) out.push(`up to ${pkr(Number(f.max_price))}`)
  if (Array.isArray(f.facilities)) out.push(...f.facilities.map(String))
  if (f.view) out.push(VIEW[String(f.view)] ?? String(f.view))
  if (f.floor) out.push(`${f.floor} floor`)
  if (f.available) out.push('available now')
  if (f.goal) out.push(`goal: ${f.goal}`)
  return out
}

export default function Recommend() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [res, setRes] = useState<RecommendResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function run(query: string) {
    if (query.trim().length < 2) return
    setBusy(true); setErr(null); setParams({ q: query }, { replace: true })
    try { setRes(await recommend(query)) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run(q) }

  return (
    <ToolPage title="Smart search" sub="Say what you are looking for in your own words, in English or Roman Urdu. We turn it into filters, score every home in Noor Vista and explain each match."
      note="Searches all homes in Noor Vista Enclave (fictional sample units). With an AI key (Gemini by default) the AI reads your request; without one it runs in demo mode with a rule-based parser.">
      <Panel>
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row">
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="e.g. 3 bed apartment with a lake view under 7 crore"
            className="flex-1 rounded-xl border border-line bg-ink px-4 py-3 text-white outline-none focus:border-gold/60" />
          <SubmitButton busy={busy}>Find homes</SubmitButton>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" onClick={() => { setQ(ex); void run(ex) }}
              className="rounded-full border border-line px-3 py-1 text-xs text-zinc-400 transition hover:border-gold/50 hover:text-white">{ex}</button>
          ))}
        </div>
        <ToolError message={err} />
      </Panel>

      {res && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-zinc-400">Understood as:</span>
            {describe(res.filters).length === 0 && <span className="text-zinc-500">no specific filters — showing everything</span>}
            {describe(res.filters).map((t) => <span key={t} className="rounded-full bg-gold/10 px-2.5 py-0.5 text-gold">{t}</span>)}
            <span className="ml-auto text-xs text-zinc-500">{res.parser !== 'rules' ? `Read by ${res.parser === 'claude' ? 'Claude' : res.parser === 'groq' ? 'Groq' : 'Gemini'}` : 'Read by the offline parser (live AI unavailable)'}</span>
          </div>
          <div className="mt-5 space-y-4">
            {res.results.map(({ property: p, match_pct, reasons, trade_offs }, i) => (
              <Link key={p.id} to={p.building_id ? `/society/unit/${p.id}` : `/property/${p.id}`} className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-4 transition hover:border-gold/50 sm:flex-row">
                {p.building_id
                  ? <img {...imgSet(`/generated/society/closeups/${p.building_id}.jpg`, '224px')} alt="" loading="lazy" decoding="async" className="h-36 w-full shrink-0 rounded-xl object-cover sm:w-56" />
                  : <PropertyVisual property={p} className="h-36 w-full shrink-0 overflow-hidden rounded-xl sm:w-56" />}
                <div className="flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-zinc-500">#{i + 1}</p>
                      <h3 className="font-semibold text-white">{p.name}</h3>
                      <p className="text-sm text-zinc-400">{p.bedrooms} bed {p.type === 'house' ? 'villa' : p.type}{p.floor ? ` · floor ${p.floor}` : ''}{p.view ? ` · ${p.view}` : ''} · {pkr(p.price_pkr)}</p>
                      {p.status && <p className={`mt-0.5 text-xs capitalize ${p.status === 'available' ? 'text-emerald-400' : p.status === 'reserved' ? 'text-amber-300' : 'text-zinc-500'}`}>{p.status}</p>}
                    </div>
                    {match_pct !== null && (
                      <span className={`shrink-0 rounded-xl px-3 py-1 text-sm font-semibold ${match_pct >= 75 ? 'bg-emerald-400/15 text-emerald-300' : match_pct >= 50 ? 'bg-amber-400/15 text-amber-300' : 'bg-white/5 text-zinc-400'}`}>
                        {match_pct}% match
                      </span>
                    )}
                  </div>
                  <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                    {reasons.map((r) => <li key={r} className="flex items-center gap-1.5 text-emerald-200"><Check size={14} /> {r}</li>)}
                    {trade_offs.map((r) => <li key={r} className="flex items-center gap-1.5 text-zinc-400"><Minus size={14} /> {r[0].toUpperCase() + r.slice(1)}</li>)}
                  </ul>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </ToolPage>
  )
}
