import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUp, BadgeCheck, Bookmark, Bot, Brain, Building2, CalendarCheck, Calculator, Check, ChevronDown, CircleAlert,
  Cpu, Gauge, Home, Info, Landmark, Loader2, Map as MapIcon, Palette, Scale, Search, Square, TrendingUp, Wallet, Wrench, ListChecks,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { imgSet } from '../lib/img'
import { pkr } from '../lib/tools'
import { useTitle } from '../lib/useTitle'
import { agentTools, confirmVisit, getShortlist, runAgent, type AgentEvent, type HomeCard, type ToolInfo } from '../lib/agent'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Step = { id: string; name: string; label: string; input: Record<string, unknown>; status: 'running' | 'ok' | 'error'; summary?: string; ms?: number; data?: any }
type Item = { kind: 'thought' | 'notice'; text: string } | { kind: 'step'; step: Step }
type AgentTurn = { role: 'agent'; items: Item[]; answer?: string; error?: string; seconds?: number; mode?: string; model?: string | null; tokens?: number }
type Turn = { role: 'user'; text: string } | AgentTurn

const ICONS: Record<string, typeof Search> = {
  search_homes: Search, get_unit_details: Home, compare_units: Scale, fair_price_check: Gauge, investment_analysis: Calculator,
  affordability_check: Wallet, society_info: Building2, design_ideas: Palette, save_to_shortlist: Bookmark, request_visit: CalendarCheck,
  estimate_price: TrendingUp, mortgage_calculator: Landmark, check_availability: ListChecks, open_on_map: MapIcon,
}

const EXAMPLES = [
  { title: 'Plan from my income', text: 'I earn 12 lakh a month and have saved 3 crore. What 3 bed apartment can I afford with a lake view?' },
  { title: 'Is it a fair price?', text: 'Is Residence 5A in Margalla Crest fairly priced? Show me the investment numbers too.' },
  { title: 'Compare for me', text: 'Compare crest 5A, pinewood 3B and orchid 5A for renting out.' },
  { title: 'Villa and a visit', text: 'Find the best value villa and book a visit for this Saturday.' },
  { title: 'Shortlist', text: '2 bed flat under 3 crore on a high floor, save the best ones to my shortlist.' },
  { title: 'Roman Urdu', text: 'Mujhe 4 crore tak 2 bedroom flat chahiye Margalla view ke sath' },
]

export default function Agent() {
  useTitle('AI Property Agent')
  const [turns, setTurns] = useState<Turn[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [tools, setTools] = useState<ToolInfo[]>([])
  const [mode, setMode] = useState<{ mode: string; model: string } | null>(null)
  const [shortlist, setShortlist] = useState<HomeCard[]>([])
  const abort = useRef<AbortController | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    agentTools().then((t) => { setTools(t.tools); setMode({ mode: t.mode, model: t.model }) }).catch(() => setMode(null))
    getShortlist().then(setShortlist)
  }, [])
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [turns])

  const last = turns[turns.length - 1]
  const running = busy && last?.role === 'agent' ? last.items.filter((i): i is { kind: 'step'; step: Step } => i.kind === 'step' && i.step.status === 'running').map((i) => i.step.name) : []
  const usedTools = new Set(turns.flatMap((t) => t.role === 'agent' ? t.items.flatMap((i) => i.kind === 'step' ? [i.step.name] : []) : []))
  const totalSteps = turns.reduce((n, t) => n + (t.role === 'agent' ? t.items.filter((i) => i.kind === 'step').length : 0), 0)

  function patch(fn: (t: AgentTurn) => AgentTurn) {
    setTurns((ts) => {
      const copy = ts.slice()
      const t = copy[copy.length - 1]
      if (t?.role === 'agent') copy[copy.length - 1] = fn(t)
      return copy
    })
  }

  function onEvent(e: AgentEvent) {
    switch (e.type) {
      case 'start': patch((t) => ({ ...t, mode: e.mode, model: e.model })); break
      case 'thought': case 'notice': patch((t) => ({ ...t, items: [...t.items, { kind: e.type, text: e.text }] })); break
      case 'tool_call': patch((t) => ({ ...t, items: [...t.items, { kind: 'step', step: { id: e.id, name: e.name, label: e.label, input: e.input, status: 'running' } }] })); break
      case 'tool_result':
        patch((t) => ({ ...t, items: t.items.map((i) => i.kind === 'step' && i.step.id === e.id ? { kind: 'step', step: { ...i.step, status: e.ok ? 'ok' : 'error', summary: e.summary, ms: e.ms, data: e.data } } : i) }))
        if (e.name === 'save_to_shortlist' && e.ok) setShortlist(e.data.shortlist)
        break
      case 'answer': patch((t) => ({ ...t, answer: e.text })); break
      case 'usage': patch((t) => ({ ...t, tokens: e.input + e.output })); break
      case 'error': patch((t) => ({ ...t, error: e.message })); break
      case 'done': patch((t) => ({ ...t, seconds: e.seconds, mode: e.mode })); break
    }
  }

  async function send(text: string) {
    const msg = text.trim()
    if (!msg || busy) return
    const history = turns.flatMap((t): { role: 'user' | 'assistant'; content: string }[] => t.role === 'user' ? [{ role: 'user', content: t.text }] : t.answer ? [{ role: 'assistant', content: t.answer }] : [])
    setTurns((ts) => [...ts, { role: 'user', text: msg }, { role: 'agent', items: [] }])
    setInput('')
    setBusy(true)
    abort.current = new AbortController()
    try {
      await runAgent(msg, history, onEvent, abort.current.signal)
    } catch (err) {
      if ((err as Error).name === 'AbortError') patch((t) => ({ ...t, error: 'Stopped.' }))
      else patch((t) => ({ ...t, error: (err as Error).message || 'The agent could not be reached.' }))
    } finally {
      setBusy(false)
      abort.current = null
    }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void send(input) }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-10 pt-24 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold"><Bot size={14} /> Agentic AI</p>
          <h1 className="font-display mt-2 text-4xl text-white sm:text-5xl">AI Property Agent</h1>
          <p className="mt-2 max-w-2xl text-zinc-400">Give it a goal, not a filter. The agent plans its own steps, calls real tools on Noor Vista’s data, checks prices and does the maths, and shows you every step it took.</p>
        </div>
        <ModeBadge mode={mode} />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* conversation */}
        <section className="flex min-h-[60vh] min-w-0 flex-col rounded-2xl border border-line bg-panel">
          <div className="flex-1 space-y-6 p-4 sm:p-6" aria-live="polite">
            {turns.length === 0 && <Welcome onPick={(t) => void send(t)} />}
            {turns.map((t, i) => t.role === 'user'
              ? <div key={i} className="flex justify-end"><p className="max-w-[85%] rounded-2xl rounded-br-md bg-gold px-4 py-2.5 text-sm text-ink">{t.text}</p></div>
              : <AgentReply key={i} turn={t} live={busy && i === turns.length - 1} />)}
            <div ref={bottom} />
          </div>
          <form onSubmit={submit} className="sticky bottom-0 flex items-end gap-2 rounded-b-2xl border-t border-line bg-panel/95 p-3 backdrop-blur sm:p-4">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={800}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input) } }}
              placeholder="Describe your goal, e.g. a 3 bed under 7 crore, is it a good deal?"
              aria-label="Message the agent"
              className="max-h-40 min-h-[46px] flex-1 resize-none rounded-xl border border-line bg-ink px-4 py-3 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-gold/60" />
            {busy
              ? <button type="button" onClick={() => abort.current?.abort()} aria-label="Stop" className="grid h-[46px] w-[46px] place-items-center rounded-xl border border-line text-zinc-300 hover:text-white"><Square size={16} /></button>
              : <button aria-label="Send" disabled={!input.trim()} className="grid h-[46px] w-[46px] place-items-center rounded-xl bg-gold text-ink transition hover:bg-[#e6c487] disabled:opacity-40"><ArrowUp size={18} /></button>}
          </form>
        </section>

        {/* side panel */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Wrench size={15} className="text-gold" /> Agent toolbox</h2>
            <p className="mt-1 text-xs text-zinc-500">The agent decides which of these to call, in what order.</p>
            <ul className="mt-3 space-y-1">
              {tools.map((t) => {
                const Icon = ICONS[t.name] ?? Wrench
                const on = running.includes(t.name)
                return (
                  <li key={t.name} title={t.description} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs transition ${on ? 'bg-gold/15 text-gold' : usedTools.has(t.name) ? 'text-zinc-200' : 'text-zinc-500'}`}>
                    {on ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} />}
                    <span className="flex-1">{t.label}</span>
                    {usedTools.has(t.name) && !on && <Check size={12} className="text-emerald-400" />}
                  </li>
                )
              })}
            </ul>
            {totalSteps > 0 && <p className="mt-3 border-t border-line pt-3 text-[11px] text-zinc-500">{totalSteps} tool call{totalSteps === 1 ? '' : 's'} this session</p>}
          </div>

          <div className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Bookmark size={15} className="text-gold" /> Your shortlist</h2>
            {shortlist.length === 0
              ? <p className="mt-2 text-xs text-zinc-500">Ask the agent to “save” homes and they appear here.</p>
              : <ul className="mt-3 space-y-2">{shortlist.map((h) => (
                  <li key={h.id}><Link to={`/society/unit/${h.id}`} className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-white/5">
                    <img {...imgSet(`/generated/society/closeups/${h.building_id}.jpg`, '48px')} alt="" className="h-10 w-12 rounded-md object-cover" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-xs text-white">{h.name}</span><span className="text-[11px] text-gold">{h.price}</span></span>
                  </Link></li>))}</ul>}
          </div>

          <div className="rounded-2xl border border-line bg-panel p-5 text-xs leading-relaxed text-zinc-400">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Info size={15} className="text-gold" /> How it works</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>The AI model (Gemini, with function calling) reads your goal and plans the steps.</li>
              <li>It calls tools on the society’s data (152 homes) and reads the results.</li>
              <li>It keeps going (relaxing filters, comparing, checking prices) until it can answer.</li>
              <li>Actions like booking a visit wait for your confirmation.</li>
            </ol>
            <p className="mt-3 text-[11px] text-zinc-500">All homes are fictional sample units. Money figures are illustrations, not financial advice.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function ModeBadge({ mode }: { mode: { mode: string; model: string } | null }) {
  if (!mode) return <span className="rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs text-red-200">Agent server offline</span>
  return mode.mode !== 'offline'
    ? <span className="flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Live AI: {aiName(mode.mode)} ({mode.model})</span>
    : <span className="flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs text-amber-200" title="No AI model is connected on the server. A rule-based planner picks the tools; the tools and data are the same."><Cpu size={13} /> Demo mode (no AI key)</span>
}

function Welcome({ onPick }: { onPick: (t: string) => void }) {
  return (
    <div className="py-4">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-gold/10 text-gold"><Bot size={22} /></span>
        <div><p className="font-semibold text-white">What are you trying to do?</p><p className="text-sm text-zinc-400">Try one of these multi-step tasks:</p></div>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {EXAMPLES.map((ex) => (
          <button key={ex.title} type="button" onClick={() => onPick(ex.text)}
            className="group rounded-xl border border-line bg-ink/60 p-4 text-left transition hover:border-gold/50">
            <p className="text-xs font-semibold text-gold">{ex.title}</p>
            <p className="mt-1 text-sm text-zinc-300 group-hover:text-white">{ex.text}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

function AgentReply({ turn, live }: { turn: AgentTurn; live: boolean }) {
  const steps = turn.items.filter((i): i is { kind: 'step'; step: Step } => i.kind === 'step').map((i) => i.step)
  const [open, setOpen] = useState(true)
  useEffect(() => { if (turn.answer) setOpen(false) }, [turn.answer])
  const thinking = live && !turn.answer && !turn.error

  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gold/10 text-gold"><Bot size={16} /></span>
      <div className="min-w-0 flex-1 space-y-3">
        {(turn.items.length > 0 || thinking) && (
          <div className="rounded-xl border border-line bg-ink/60">
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-zinc-400 hover:text-white">
              {thinking ? <Loader2 size={13} className="animate-spin text-gold" /> : <BadgeCheck size={13} className="text-emerald-400" />}
              <span className="flex-1">{thinking ? (steps.find((s) => s.status === 'running')?.label ?? 'Planning') + '…' : `Agent trace · ${steps.length} tool call${steps.length === 1 ? '' : 's'}`}
                {turn.seconds !== undefined && ` · ${turn.seconds}s`}{turn.tokens ? ` · ${turn.tokens.toLocaleString()} tokens` : ''}</span>
              <span className="hidden text-[10px] text-zinc-500 sm:inline">{turn.mode === 'offline' ? 'Demo mode' : turn.mode ? aiName(turn.mode) : ''}</span>
              <ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.ol initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden border-t border-line px-3 py-2">
                  {turn.items.map((it, k) => <TraceItem key={k} item={it} />)}
                </motion.ol>
              )}
            </AnimatePresence>
          </div>
        )}

        {turn.answer && <Answer text={turn.answer} />}
        {turn.error && <p className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200"><CircleAlert size={15} /> {turn.error}</p>}
        {turn.answer && <Results steps={steps} />}
      </div>
    </div>
  )
}

function TraceItem({ item }: { item: Item }) {
  if (item.kind !== 'step') {
    return (
      <li className="flex gap-2 py-1.5 text-xs italic text-zinc-500">
        {item.kind === 'notice' ? <Info size={13} className="mt-0.5 shrink-0 text-amber-300" /> : <Brain size={13} className="mt-0.5 shrink-0" />}
        <span className="whitespace-pre-line">{tidyThought(item.text)}</span>
      </li>
    )
  }
  const s = item.step
  const Icon = ICONS[s.name] ?? Wrench
  const args = Object.entries(s.input).filter(([, v]) => v !== null && v !== undefined && v !== '')
  return (
    <li className="flex gap-2 py-1.5 text-xs">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded ${s.status === 'error' ? 'bg-red-500/15 text-red-300' : 'bg-gold/10 text-gold'}`}>
        {s.status === 'running' ? <Loader2 size={11} className="animate-spin" /> : <Icon size={11} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-zinc-200">
          <span className="font-mono text-[11px] text-gold/90">{s.name}</span>
          {args.length > 0 && <span className="ml-1.5 text-zinc-500">({args.map(([k, v]) => `${k}: ${fmtArg(k, v)}`).join(', ')})</span>}
        </p>
        {s.summary && <p className={s.status === 'error' ? 'text-red-300' : 'text-zinc-400'}>→ {s.summary}{s.ms !== undefined && <span className="text-zinc-600"> · {s.ms} ms</span>}</p>}
      </div>
    </li>
  )
}

/** Model reasoning summaries arrive as markdown; show them as short plain text. */
function tidyThought(t: string): string {
  const plain = t.replace(/\*\*/g, '').replace(/`/g, '').replace(/\n{2,}/g, '\n').trim()
  return plain.length > 320 ? plain.slice(0, plain.lastIndexOf(' ', 320)) + '…' : plain
}

function fmtArg(k: string, v: unknown): string {
  if (typeof v === 'number' && /price|income|savings|rent|debts/.test(k)) return pkr(v)
  if (Array.isArray(v)) return v.join(', ')
  return String(v)
}

/** Plain-text answer with "- " bullets; unit ids become links. */
function Answer({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => l.trim())
  const blocks: ReactNode[] = []
  let bullets: string[] = []
  const flush = () => { if (bullets.length) blocks.push(<ul key={blocks.length} className="ml-4 list-disc space-y-1 marker:text-gold">{bullets.map((b, i) => <li key={i}>{linkify(b)}</li>)}</ul>); bullets = [] }
  for (const l of lines) {
    const m = l.match(/^\s*[-•*]\s+(.*)/)
    if (m) bullets.push(m[1])
    else { flush(); blocks.push(<p key={blocks.length}>{linkify(l)}</p>) }
  }
  flush()
  return <div className="space-y-2 text-sm leading-relaxed text-zinc-200">{blocks}</div>
}

function linkify(s: string): ReactNode {
  const parts = s.split(/(nv-[a-z-]+-(?:v\d+|\d{1,2}[A-H]))/g)
  return parts.map((p, i) => /^nv-/.test(p)
    ? <Link key={i} to={`/society/unit/${p}`} className="rounded bg-gold/10 px-1 font-mono text-[12px] text-gold hover:underline">{p}</Link>
    : <Fragment key={i}>{p.replace(/\*\*/g, '')}</Fragment>)
}

/* ---------------------------------------------------------------- result widgets */
function Results({ steps }: { steps: Step[] }) {
  const ok = steps.filter((s) => s.status === 'ok')
  const lastOf = (n: string) => [...ok].reverse().find((s) => s.name === n)?.data
  const compare = lastOf('compare_units')
  const search = lastOf('search_homes')
  const details = [...new Map(ok.filter((s) => s.name === 'get_unit_details' || (s.name === 'check_availability' && s.data.unit)).map((s) => {
    const h = (s.name === 'get_unit_details' ? s.data : s.data.unit) as HomeCard
    return [h.id, h]
  })).values()]
  const homes: HomeCard[] = compare ? [] : (search?.homes ?? details).slice(0, 4)
  const fairs = [...new Map(ok.filter((s) => s.name === 'fair_price_check').map((s) => [s.data.unit.id, s.data])).values()]
  const inv = lastOf('investment_analysis')
  const aff = lastOf('affordability_check')
  const design = lastOf('design_ideas')
  const visit = lastOf('request_visit')
  const mortgage = lastOf('mortgage_calculator')
  const est = lastOf('estimate_price')
  const avail = lastOf('check_availability')
  const maps = [...new Map(ok.filter((s) => s.name === 'open_on_map').map((s) => [s.data.unit.id, s.data])).values()]

  return (
    <div className="space-y-3">
      {aff && <StatRow title="Affordability" icon={Wallet} items={[
        ['Max price', pkr(aff.max_price_pkr)], ['Monthly payment', pkr(aff.max_monthly_payment_pkr)], ['Loan', pkr(aff.max_loan_pkr)], ['Down payment', pkr(aff.down_payment_pkr)]]}
        note={aff.assumptions.join(' · ')} />}
      {homes.length > 0 && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{homes.map((h) => <HomeTile key={h.id} h={h} />)}</div>}
      {compare && <CompareTable data={compare} />}
      {fairs.map((f) => <FairBar key={f.unit.id} f={f} />)}
      {inv && <StatRow title={`Investment · ${inv.unit.name}`} icon={Calculator} items={[
        ['Est. rent', `${pkr(inv.monthly_rent_pkr)}/mo`], ['Gross / net yield', `${inv.gross_yield_pct}% / ${inv.net_yield_pct}%`],
        ['Loan payment', `${pkr(inv.monthly_loan_payment_pkr)}/mo`], ['Total ROI', inv.total_roi_pct === null ? '—' : `${inv.total_roi_pct}%`]]}
        note={inv.assumptions.join(' · ')} />}
      {design && (
        <div className="rounded-xl border border-line bg-ink/60 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-white"><Palette size={14} className="text-gold" /> {design.style} palette</p>
          <div className="mt-2 flex gap-2">{design.palette.map((c: string) => <span key={c} title={c} className="h-8 flex-1 rounded-md border border-white/10" style={{ background: c }} />)}</div>
        </div>
      )}
      {est && <StatRow title={`Price model · ${est.inputs.building}`} icon={TrendingUp} items={[
        ['Estimate', pkr(est.estimate_pkr)], ['Likely range', `${pkr(est.low_pkr)} – ${pkr(est.high_pkr)}`], ['Per sqft', pkr(est.per_sqft_pkr)],
        ['Model error', `±${est.model.test_error_pct}%`]]}
        note={`Top factors: ${est.factors.slice(0, 3).map((f: { factor: string; effect_pct: number }) => `${f.factor} ${f.effect_pct > 0 ? '+' : ''}${f.effect_pct}%`).join(' · ')}. ${est.model.type} trained on ${est.model.trained_on}.`} />}
      {mortgage && <StatRow title={`Instalments${mortgage.unit ? ` · ${mortgage.unit.name}` : ''}`} icon={Landmark} items={[
        ['Monthly', pkr(mortgage.monthly_instalment_pkr)], ['Down payment', pkr(mortgage.down_payment_pkr)], ['Loan', pkr(mortgage.loan_pkr)],
        ['Total interest', pkr(mortgage.total_interest_pkr)]]}
        note={`${mortgage.loan_years} years at ${mortgage.loan_rate_pct}% · other terms: ${mortgage.other_terms.map((t: { years: number; monthly_pkr: number }) => `${t.years} yrs ${pkr(t.monthly_pkr)}/mo`).join(', ')} · income a bank would want ≈ ${pkr(mortgage.income_needed_pkr)}/mo. ${mortgage.note}`} />}
      {avail && !avail.unit && (
        <div className="rounded-xl border border-line bg-ink/60 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-white"><ListChecks size={14} className="text-gold" /> Availability{avail.bedrooms !== null && avail.bedrooms !== undefined ? ` · ${avail.bedrooms} bed` : ''}</p>
          <ul className="mt-3 space-y-2">{avail.buildings.map((r: { building_id: string; building: string; total: number; available: number; reserved: number; sold: number }) => (
            <li key={r.building_id} className="text-xs">
              <div className="flex justify-between text-zinc-300"><Link to={`/society/${r.building_id}`} className="hover:text-gold">{r.building}</Link><span className="text-emerald-300">{r.available} of {r.total} available</span></div>
              <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-white/5">
                <span className="bg-emerald-400/70" style={{ width: `${(r.available / r.total) * 100}%` }} />
                <span className="bg-amber-400/70" style={{ width: `${(r.reserved / r.total) * 100}%` }} />
                <span className="bg-zinc-500/70" style={{ width: `${(r.sold / r.total) * 100}%` }} />
              </div>
            </li>))}</ul>
          <p className="mt-2 text-[10px] text-zinc-500">Green available · amber reserved · grey sold</p>
        </div>
      )}
      {visit && <VisitCard v={visit} />}
      {maps.length > 0 && (
        <div className="flex flex-wrap gap-2">{maps.map((m) => (
          <Link key={m.unit.id} to={m.map_url} className="inline-flex items-center gap-2 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-xs font-semibold text-gold transition hover:bg-gold/20">
            <MapIcon size={14} /> Open {m.unit.name.split(',')[0]} on the 3D map
          </Link>))}</div>
      )}
    </div>
  )
}

function HomeTile({ h }: { h: HomeCard }) {
  return (
    <Link to={`/society/unit/${h.id}`} className="group flex gap-3 rounded-xl border border-line bg-ink/60 p-2.5 transition hover:border-gold/50">
      <img {...imgSet(`/generated/society/closeups/${h.building_id}.jpg`, '112px')} alt="" loading="lazy" className="h-20 w-24 shrink-0 rounded-lg object-cover" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white group-hover:text-gold">{h.name}</p>
        <p className="text-sm font-semibold text-gold">{h.price}</p>
        <p className="mt-0.5 text-[11px] text-zinc-400">{h.bedrooms === 0 ? 'Studio' : `${h.bedrooms} bed`} · {h.area_sqft.toLocaleString()} sqft · PKR {h.price_per_sqft.toLocaleString()}/sqft</p>
        <p className="text-[11px] text-zinc-500">{h.floor ? `Floor ${h.floor} · ` : ''}{h.view} · <span className={h.status === 'available' ? 'text-emerald-400' : 'text-amber-300'}>{h.status}</span></p>
      </div>
    </Link>
  )
}

function CompareTable({ data }: { data: { homes: HomeCard[]; best: Record<string, string> } }) {
  const rows: [string, (h: HomeCard) => string, string?][] = [
    ['Price', (h) => h.price, 'lowest_price'], ['Size', (h) => `${h.area_sqft.toLocaleString()} sqft`, 'largest'],
    ['Per sqft', (h) => `PKR ${h.price_per_sqft.toLocaleString()}`, 'best_price_per_sqft'], ['Bedrooms', (h) => String(h.bedrooms)],
    ['View', (h) => h.view ?? '—'], ['Est. rent', (h) => `${pkr(h.est_monthly_rent_pkr ?? 0)}/mo`],
    ['Gross yield', (h) => `${h.gross_yield_pct}%`, 'best_yield'], ['Status', (h) => h.status],
  ]
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-ink/60">
      <table className="w-full min-w-[480px] text-left text-xs">
        <thead><tr className="border-b border-line">
          <th className="p-3 font-medium text-zinc-500">Compare</th>
          {data.homes.map((h) => <th key={h.id} className="p-3 font-medium"><Link to={`/society/unit/${h.id}`} className="text-white hover:text-gold">{h.name}</Link></th>)}
        </tr></thead>
        <tbody>{rows.map(([label, get, best]) => (
          <tr key={label} className="border-b border-line/60 last:border-0">
            <td className="p-3 text-zinc-500">{label}</td>
            {data.homes.map((h) => {
              const win = best && data.best[best] === h.id
              return <td key={h.id} className={`p-3 ${win ? 'font-semibold text-emerald-300' : 'text-zinc-300'}`}>{get(h)}{win && <Check size={11} className="ml-1 inline" />}</td>
            })}
          </tr>))}
        </tbody>
      </table>
    </div>
  )
}

function FairBar({ f }: { f: any }) {
  const d: number = f.difference_vs_society_pct
  const pos = Math.max(4, Math.min(96, 50 + d))  // ±46% maps across the bar
  const tone = d < -3 ? 'text-emerald-300' : d > 3 ? 'text-amber-300' : 'text-zinc-200'
  return (
    <div className="rounded-xl border border-line bg-ink/60 p-4">
      <p className="flex items-center gap-2 text-xs font-semibold text-white"><Gauge size={14} className="text-gold" /> Fair-price check · {f.unit.name}</p>
      <div className="relative mt-4 h-2 rounded-full bg-gradient-to-r from-emerald-500/60 via-zinc-500/50 to-amber-500/60">
        <span className="absolute -top-1 left-1/2 h-4 w-px bg-white/60" title="Society median" />
        <motion.span initial={{ left: '50%' }} animate={{ left: `${pos}%` }} transition={{ type: 'spring', stiffness: 80 }}
          className="absolute -top-1.5 h-5 w-5 -translate-x-1/2 rounded-full border-2 border-ink bg-gold shadow" />
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-zinc-500"><span>Below market</span><span>Median</span><span>Above market</span></div>
      <p className={`mt-2 text-sm ${tone}`}>PKR {f.price_per_sqft.toLocaleString()}/sqft vs median PKR {f.society_median_per_sqft.toLocaleString()} ({d > 0 ? '+' : ''}{d}%): {f.verdict}.</p>
      <p className="mt-1 text-[11px] text-zinc-500">Fair range {pkr(f.fair_range_pkr[0])} – {pkr(f.fair_range_pkr[1])}. {f.method}</p>
    </div>
  )
}

function StatRow({ title, icon: Icon, items, note }: { title: string; icon: typeof Search; items: [string, string][]; note?: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink/60 p-4">
      <p className="flex items-center gap-2 text-xs font-semibold text-white"><Icon size={14} className="text-gold" /> {title}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map(([k, v]) => <div key={k} className="rounded-lg bg-white/[0.03] p-2.5"><p className="text-[10px] text-zinc-500">{k}</p><p className="text-sm font-semibold text-white">{v}</p></div>)}
      </div>
      {note && <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">{note}</p>}
    </div>
  )
}

function VisitCard({ v }: { v: any }) {
  const [status, setStatus] = useState<string>(v.status)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const when = new Date(v.slot).toLocaleString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
  const confirmed = status.startsWith('confirmed')
  async function confirm() {
    setBusy(true); setErr(null)
    try { setStatus((await confirmVisit(v.id)).status) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className={`rounded-xl border p-4 ${confirmed ? 'border-emerald-400/40 bg-emerald-400/5' : 'border-gold/40 bg-gold/5'}`}>
      <p className="flex items-center gap-2 text-xs font-semibold text-white"><CalendarCheck size={14} className="text-gold" /> Site visit {confirmed ? 'confirmed' : 'needs your approval'} · {v.id}</p>
      <p className="mt-2 text-sm text-zinc-200">{v.unit.name}</p>
      <p className="text-sm text-zinc-400">{when}</p>
      {!confirmed && (
        <div className="mt-3 flex items-center gap-3">
          <button onClick={confirm} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-ink hover:bg-[#e6c487] disabled:opacity-60">
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Confirm visit
          </button>
          <span className="text-[11px] text-zinc-500">The agent drafted this; nothing is booked until you confirm.</span>
        </div>
      )}
      {confirmed && <p className="mt-2 text-[11px] text-emerald-300">Confirmed (demo only: no real visit or agent is involved).</p>}
      {err && <p className="mt-2 text-[11px] text-red-300">{err}</p>}
    </div>
  )
}

function aiName(m: string): string {
  return ({ claude: 'Claude', gemini: 'Gemini', groq: 'Groq' } as Record<string, string>)[m] ?? m
}
