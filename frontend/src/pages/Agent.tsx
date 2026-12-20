import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUp, Bookmark, Brain, MessageSquare, Trash2, CloudOff, Building2, CalendarCheck, Calculator, Check, ChevronDown, CircleAlert, Copy,
  Gauge, Home, Info, Landmark, Loader2, Map as MapIcon, Palette, RotateCcw, Scale, Search, Sparkles, Square, SquarePen,
  TrendingUp, Wallet, Wrench, ListChecks, Zap,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { imgSet } from '../lib/img'
import { pkr } from '../lib/tools'
import { useTitle } from '../lib/useTitle'
import { agentTools, confirmVisit, getShortlist, runAgent, type AgentEvent, type HomeCard, type ToolInfo } from '../lib/agent'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Step = { id: string; name: string; label: string; input: Record<string, unknown>; status: 'running' | 'ok' | 'error'; summary?: string; ms?: number; data?: any }
type Item = { kind: 'thought' | 'notice'; text: string } | { kind: 'step'; step: Step }
type AgentTurn = { role: 'agent'; items: Item[]; answer?: string; error?: string; seconds?: number; mode?: string; model?: string | null; tokens?: number; at: number; prompt: string }
type Turn = { role: 'user'; text: string; at: number } | AgentTurn

const ICONS: Record<string, typeof Search> = {
  search_homes: Search, get_unit_details: Home, compare_units: Scale, fair_price_check: Gauge, investment_analysis: Calculator,
  affordability_check: Wallet, society_info: Building2, design_ideas: Palette, save_to_shortlist: Bookmark, request_visit: CalendarCheck,
  estimate_price: TrendingUp, mortgage_calculator: Landmark, check_availability: ListChecks, open_on_map: MapIcon,
}

const STARTERS = [
  { icon: Wallet, title: 'What can I afford?', text: 'I earn 12 lakh a month and have saved 3 crore. What 3 bed apartment can I afford with a lake view?' },
  { icon: Gauge, title: 'Is this a fair price?', text: 'Is Residence 5A in Margalla Crest fairly priced? Show me the investment numbers too.' },
  { icon: Scale, title: 'Compare homes', text: 'Compare crest 5A, pinewood 3B and orchid 5A for renting out.' },
  { icon: CalendarCheck, title: 'Find and book', text: 'Find the best value villa and book a visit for this Saturday.' },
]

type Chat = { id: string; title: string; updated: number; turns: Turn[] }
const STORE = 'nv-agent-chats'
const loadChats = (): Chat[] => { try { return JSON.parse(localStorage.getItem(STORE) ?? '[]') } catch { return [] } }
const saveChats = (c: Chat[]) => { try { localStorage.setItem(STORE, JSON.stringify(c.slice(0, 25))) } catch { /* storage full: history is a convenience */ } }
const newId = () => Math.random().toString(36).slice(2, 10)

/** What the agent showed in a turn, so the model remembers earlier results ("these", "the second one"). */
function shownNote(t: AgentTurn): string {
  const homes = new Map<string, string>()
  for (const i of t.items) {
    if (i.kind !== 'step' || i.step.status !== 'ok') continue
    const d = i.step.data
    const list: HomeCard[] = d?.homes ?? (d?.unit ? [d.unit] : d?.id ? [d] : [])
    for (const h of list.slice(0, 5)) if (h?.id) homes.set(h.id, `${h.name} (${h.id}) ${h.price ?? ''}`.trim())
  }
  return homes.size ? `\n[Homes shown: ${[...homes.values()].join('; ')}]` : ''
}

const time = (t: number) => new Date(t).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })

export default function Agent() {
  useTitle('Noor Vista AI Agent')
  const [turns, setTurns] = useState<Turn[]>([])
  const [chats, setChats] = useState<Chat[]>(loadChats)
  const [chatId, setChatId] = useState(newId)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [tools, setTools] = useState<ToolInfo[]>([])
  const [mode, setMode] = useState<{ mode: string; model: string; chain?: string[] } | null | undefined>(undefined)
  const [shortlist, setShortlist] = useState<HomeCard[]>([])
  const abort = useRef<AbortController | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const [params, setParams] = useSearchParams()
  const asked = useRef(false)

  useEffect(() => {
    let tries = 0
    const load = () => agentTools().then((t) => { setTools(t.tools); setMode({ mode: t.mode, model: t.model, chain: t.chain }) })
      .catch(() => { setMode(null); if (++tries < 20) timer = setTimeout(load, 3000) })  // the server may still be starting
    let timer: ReturnType<typeof setTimeout> | undefined
    void load()
    getShortlist().then(setShortlist)
    return () => clearTimeout(timer)
  }, [])
  useEffect(() => { // save the conversation to the history sidebar once a reply is complete
    if (busy || turns.length === 0) return
    const first = turns.find((t) => t.role === 'user')
    const title = first && first.role === 'user' ? first.text.slice(0, 60) : 'New chat'
    setChats((cs) => { const next = [{ id: chatId, title, updated: Date.now(), turns }, ...cs.filter((c) => c.id !== chatId)]; saveChats(next); return next })
  }, [busy, turns, chatId])
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }) }, [turns])
  useEffect(() => { // grow the composer with its text
    const el = box.current
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px` }
  }, [input])

  const last = turns[turns.length - 1]
  const running = busy && last?.role === 'agent' ? last.items.flatMap((i) => i.kind === 'step' && i.step.status === 'running' ? [i.step.name] : []) : []
  const usedTools = new Set(turns.flatMap((t) => t.role === 'agent' ? t.items.flatMap((i) => i.kind === 'step' ? [i.step.name] : []) : []))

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

  async function send(text: string, base: Turn[] = turns) {
    const msg = text.trim()
    if (!msg || busy) return
    const history = base.flatMap((t): { role: 'user' | 'assistant'; content: string }[] => t.role === 'user' ? [{ role: 'user', content: t.text }] : t.answer ? [{ role: 'assistant', content: t.answer + shownNote(t) }] : [])
    const now = Date.now()
    setTurns([...base, { role: 'user', text: msg, at: now }, { role: 'agent', items: [], at: now, prompt: msg }])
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
      box.current?.focus()
    }
  }
  useEffect(() => { // /agent?q=… (e.g. from a home page's "Ask the AI agent" buttons) starts a new chat with that question
    const q = params.get('q')
    if (!q || asked.current || mode === undefined) return
    asked.current = true
    setParams({}, { replace: true })
    setChatId(newId())
    void send(q, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, mode])
  const retry = () => { if (last?.role === 'agent') void send(last.prompt, turns.slice(0, -2)) }
  const submit = (e: FormEvent) => { e.preventDefault(); void send(input) }
  const newChat = () => { abort.current?.abort(); setTurns([]); setChatId(newId()); setInput(''); box.current?.focus() }
  const openChat = (c: Chat) => { if (busy) return; setTurns(c.turns); setChatId(c.id) }
  const deleteChat = (id: string) => {
    setChats((cs) => { const next = cs.filter((c) => c.id !== id); saveChats(next); return next })
    if (id === chatId) { setTurns([]); setChatId(newId()) }
  }
  const live = mode && mode.mode !== 'offline'

  return (
    <div className="flex h-[calc(100dvh-65px)]">
      {/* sidebar */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-line bg-panel/60 lg:flex">
        <div className="p-4">
          <button type="button" onClick={newChat} className="flex w-full items-center gap-2 rounded-xl border border-line bg-ink/60 px-3 py-2.5 text-sm text-zinc-200 transition hover:border-gold/50 hover:text-white">
            <SquarePen size={15} /> New chat
          </button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-4">
          <section>
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Recent chats</h2>
            {chats.length === 0
              ? <p className="mt-2 px-1 text-xs text-zinc-500">Your conversations are saved here, in this browser.</p>
              : <ul className="mt-2 space-y-0.5">{chats.map((c) => (
                  <li key={c.id} className={`group flex items-center rounded-lg ${c.id === chatId ? 'bg-white/[0.07]' : 'hover:bg-white/5'}`}>
                    <button type="button" onClick={() => openChat(c)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-xs text-zinc-300">
                      <MessageSquare size={13} className="shrink-0 text-zinc-500" /><span className="truncate">{c.title}</span>
                    </button>
                    <button type="button" onClick={() => deleteChat(c.id)} aria-label={`Delete chat: ${c.title}`} className="mr-1 rounded p-1 text-zinc-600 opacity-0 transition hover:text-red-300 group-hover:opacity-100 focus:opacity-100"><Trash2 size={12} /></button>
                  </li>))}</ul>}
          </section>
          <section>
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Shortlist</h2>
            {shortlist.length === 0
              ? <p className="mt-2 px-1 text-xs text-zinc-500">Ask the agent to “save” homes and they appear here.</p>
              : <ul className="mt-2 space-y-1">{shortlist.map((h) => (
                  <li key={h.id}><Link to={`/society/unit/${h.id}`} className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-white/5">
                    <img {...imgSet(`/generated/society/closeups/${h.building_id}.jpg`, '48px')} alt="" className="h-9 w-11 rounded-md object-cover" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-xs text-white">{h.name}</span><span className="text-[11px] text-gold">{h.price}</span></span>
                  </Link></li>))}</ul>}
          </section>
          <section>
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">What the agent can do</h2>
            <ul className="mt-2 space-y-0.5">
              {tools.map((t) => {
                const Icon = ICONS[t.name] ?? Wrench
                const on = running.includes(t.name)
                return (
                  <li key={t.name} title={t.description} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs transition ${on ? 'bg-gold/15 text-gold' : usedTools.has(t.name) ? 'text-zinc-200' : 'text-zinc-500'}`}>
                    {on ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />}
                    <span className="flex-1">{t.label}</span>
                    {usedTools.has(t.name) && !on && <Check size={12} className="text-emerald-400" />}
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
        <p className="border-t border-line p-4 text-[11px] leading-relaxed text-zinc-500">Noor Vista is a fictional sample society. Money figures are illustrations, not financial advice.</p>
      </aside>

      {/* chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-ink/80 px-4 py-3 backdrop-blur sm:px-6">
          <span className="relative grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-gold to-[#a8834a] text-ink"><Sparkles size={17} />
            <span className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-ink ${mode === null ? 'bg-red-400' : live ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-semibold text-white">Noor Vista AI Agent</h1>
            <p className="truncate text-xs text-zinc-400">
              {mode === undefined ? 'Connecting…' : mode === null ? 'Offline: the agent server is not running'
                : live ? <>Online · {aiName(mode.mode)}{mode.chain && mode.chain.length > 1 ? ` with ${mode.chain.slice(1).map(aiName).join(', ')} backup` : ''} · {tools.length} real tools</> : <>Demo mode · no AI key, rule-based planner</>}
            </p>
          </div>
          <button type="button" onClick={newChat} className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white lg:hidden"><SquarePen size={13} /> New</button>
        </header>

        <div ref={scroller} className="flex-1 overflow-y-auto" aria-live="polite">
          <div className="mx-auto max-w-3xl space-y-7 px-4 py-6 sm:px-6">
            {turns.length === 0 && <Welcome onPick={(t) => void send(t)} live={!!live} />}
            {turns.map((t, i) => t.role === 'user'
              ? <UserBubble key={i} text={t.text} at={t.at} />
              : <AgentReply key={i} turn={t} live={busy && i === turns.length - 1} last={i === turns.length - 1 && !busy} aiConfigured={!!live}
                  onRetry={retry} onFollow={(q) => void send(q)} />)}
          </div>
        </div>

        <div className="border-t border-line bg-ink/80 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-6">
          <form onSubmit={submit} className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-line bg-panel p-2 shadow-lg shadow-black/20 transition focus-within:border-gold/50">
            <textarea ref={box} value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={800}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input) } }}
              placeholder="Ask about homes, prices or buying…"
              aria-label="Message the agent" style={{ outline: "none" }}
              className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:outline-none focus-visible:outline-none focus-visible:ring-0" />
            {busy
              ? <button type="button" onClick={() => abort.current?.abort()} aria-label="Stop" className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/15"><Square size={14} fill="currentColor" /></button>
              : <button aria-label="Send" disabled={!input.trim()} className="grid h-10 w-10 place-items-center rounded-xl bg-gold text-ink transition hover:bg-[#e6c487] disabled:bg-white/10 disabled:text-zinc-500"><ArrowUp size={18} /></button>}
          </form>
          <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-zinc-500">The agent works on fictional sample data and can make mistakes. Check important numbers.</p>
        </div>
      </section>
    </div>
  )
}

function Welcome({ onPick, live }: { onPick: (t: string) => void; live: boolean }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center pt-6 text-center sm:pt-12">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-gold to-[#a8834a] text-ink shadow-lg shadow-gold/20"><Sparkles size={26} /></span>
      <h2 className="font-display mt-5 text-3xl text-white sm:text-4xl">Assalam-o-Alaikum! How can I help?</h2>
      <p className="mt-3 max-w-lg text-sm text-zinc-400">I'm your property agent for Noor Vista Enclave. Ask me in English, Urdu or Roman Urdu: I search the homes, check prices, run the numbers and book viewings, and show you every step.</p>
      {live && <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[11px] text-emerald-200"><Zap size={12} /> Live AI with real function calling</p>}
      <div className="mt-8 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
        {STARTERS.map((ex) => (
          <button key={ex.title} type="button" onClick={() => onPick(ex.text)}
            className="group flex gap-3 rounded-2xl border border-line bg-panel p-4 text-left transition hover:-translate-y-0.5 hover:border-gold/50">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/10 text-gold"><ex.icon size={17} /></span>
            <span><span className="block text-sm font-medium text-white">{ex.title}</span><span className="mt-0.5 line-clamp-2 block text-xs text-zinc-400 group-hover:text-zinc-300">{ex.text}</span></span>
          </button>
        ))}
      </div>
    </motion.div>
  )
}

function UserBubble({ text, at }: { text: string; at: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-end">
      <p className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-white/[0.08] px-4 py-2.5 text-[15px] text-zinc-100">{text}</p>
      <span className="mt-1 text-[10px] text-zinc-600">{time(at)}</span>
    </motion.div>
  )
}

function AgentReply({ turn, live, last, aiConfigured, onRetry, onFollow }: { turn: AgentTurn; live: boolean; last: boolean; aiConfigured: boolean; onRetry: () => void; onFollow: (q: string) => void }) {
  const steps = turn.items.flatMap((i) => i.kind === 'step' ? [i.step] : [])
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const thinking = live && !turn.answer && !turn.error
  const current = steps.find((s) => s.status === 'running')
  const notices = turn.items.flatMap((i) => i.kind === 'notice' ? [i.text] : [])
  const follow = turn.answer && last ? followUps(steps) : []

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-gold to-[#a8834a] text-ink"><Sparkles size={15} /></span>
      <div className="min-w-0 flex-1 space-y-3">
        <p className="flex items-center gap-2 text-xs"><span className="font-semibold text-white">Noor Vista Agent</span><span className="text-zinc-600">{time(turn.at)}</span></p>

        {(steps.length > 0 || turn.items.length > 0) && (
          <div>
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
              className="group inline-flex max-w-full items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300">
              {thinking ? <Loader2 size={12} className="animate-spin text-gold" /> : <Brain size={12} />}
              <span className={`truncate ${thinking ? 'shimmer' : ''}`}>
                {thinking ? `${current?.label ?? 'Thinking'}…`
                  : `Thought for ${turn.seconds !== undefined ? `${Math.max(1, Math.round(turn.seconds))}s` : 'a moment'}${steps.length ? ` · ${steps.length} tool${steps.length === 1 ? '' : 's'}` : ''}`}
              </span>
              <ChevronDown size={12} className={`shrink-0 transition ${open ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.ol initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="mt-2 ml-1.5 overflow-hidden border-l border-line pl-4">
                  {turn.items.map((it, k) => <TraceItem key={k} item={it} />)}
                  <li className="py-1 text-[10px] text-zinc-600">{turn.mode === 'offline' ? 'Offline planner' : turn.mode ? `${aiName(turn.mode)}${turn.model ? ` (${turn.model})` : ''}` : ''}{turn.tokens ? ` · ${turn.tokens.toLocaleString()} tokens` : ''}</li>
                </motion.ol>
              )}
            </AnimatePresence>
          </div>
        )}
        {turn.mode === 'offline' && aiConfigured && turn.answer && (
          <p className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] text-amber-200"><CloudOff size={12} /> Live AI unavailable · offline backup answered with real data</p>
        )}
        {thinking && steps.length === 0 && <Typing />}
        {notices.length > 0 && turn.answer && <p className="flex items-start gap-2 text-[11px] text-amber-300/80"><Info size={12} className="mt-0.5 shrink-0" /> {notices[notices.length - 1]}</p>}
        {turn.answer && <Answer text={turn.answer} animate={last || live} />}
        {turn.error && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/30 bg-amber-400/5 px-3 py-2.5 text-sm text-amber-100">
            <CircleAlert size={15} className="shrink-0 text-amber-300" /> <span className="flex-1">{turn.error === 'Stopped.' ? 'You stopped this reply.' : turn.error}</span>
            {last && <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 px-2.5 py-1 text-xs hover:bg-amber-400/10"><RotateCcw size={12} /> Try again</button>}
          </div>
        )}
        {turn.answer && <Results steps={steps} />}

        {turn.answer && !live && (
          <div className="flex items-center gap-1 text-zinc-500">
            <button type="button" title="Copy" onClick={() => { void navigator.clipboard?.writeText(turn.answer ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
              className="rounded-md p-1.5 hover:bg-white/5 hover:text-white">{copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}</button>
            {last && <button type="button" title="Regenerate" onClick={onRetry} className="rounded-md p-1.5 hover:bg-white/5 hover:text-white"><RotateCcw size={14} /></button>}
          </div>
        )}
        {follow.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {follow.map((q) => <button key={q} type="button" onClick={() => onFollow(q)} className="rounded-full border border-line bg-panel px-3 py-1.5 text-xs text-zinc-300 transition hover:border-gold/50 hover:text-white">{q}</button>)}
          </div>
        )}
      </div>
    </motion.div>
  )
}

function Typing() {
  return (
    <div className="flex h-6 items-center gap-1" aria-label="The agent is typing">
      {[0, 1, 2].map((i) => <motion.span key={i} className="h-2 w-2 rounded-full bg-zinc-500" animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />)}
    </div>
  )
}

/** Suggested next questions, based on what the agent just did. */
function followUps(steps: Step[]): string[] {
  const ok = steps.filter((s) => s.status === 'ok')
  const has = (n: string) => ok.some((s) => s.name === n)
  const top: HomeCard | undefined = ok.find((s) => s.name === 'search_homes')?.data?.homes?.[0] ?? ok.find((s) => s.name === 'get_unit_details')?.data
  const name = top ? `${top.name.split(',')[0].split(' · ').pop()} (${top.id})` : null
  const out: string[] = []
  if (has('search_homes') && !has('compare_units')) out.push('Compare the top 3')
  if (name && !has('mortgage_calculator')) out.push(`Monthly instalments on ${name}`)
  if (name && !has('fair_price_check')) out.push(`Is ${name} a fair price?`)
  if (name && !has('request_visit')) out.push(`Book a viewing for ${name}`)
  if (has('compare_units') && !has('save_to_shortlist')) out.push('Save these to my shortlist')
  if (!ok.length) out.push('Show me homes under 3 crore', 'What can I afford on 8 lakh a month?', 'Which homes have a lake view?')
  return out.slice(0, 3)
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
          {s.label}
          {args.length > 0 && <span className="ml-1.5 font-mono text-[11px] text-zinc-500">{s.name}({args.map(([k, v]) => `${k}: ${fmtArg(k, v)}`).join(', ')})</span>}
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

/** Light markdown: paragraphs, "- " and "1." lists, **bold**; unit ids become links. Reveals word by word when new. */
function Answer({ text, animate }: { text: string; animate: boolean }) {
  const words = text.split(/(\s+)/)
  const [n, setN] = useState(animate ? 0 : words.length)
  useEffect(() => {
    if (n >= words.length) return
    const id = setTimeout(() => setN((x) => Math.min(words.length, x + 6)), 16)
    return () => clearTimeout(id)
  }, [n, words.length])
  const shown = words.slice(0, n).join('')
  const lines = shown.split('\n')
  const blocks: ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  const flush = () => {
    if (!list) return
    const Tag = list.ordered ? 'ol' : 'ul'
    blocks.push(<Tag key={blocks.length} className={`ml-5 space-y-1.5 ${list.ordered ? 'list-decimal' : 'list-disc'} marker:text-gold`}>{list.items.map((b, i) => <li key={i} className="pl-1">{inline(b)}</li>)}</Tag>)
    list = null
  }
  for (const l of lines) {
    const b = l.match(/^\s*[-•*]\s+(.*)/)
    const o = l.match(/^\s*\d+[.)]\s+(.*)/)
    if (b || o) {
      const ordered = !!o
      if (list && list.ordered !== ordered) flush()
      list ??= { ordered, items: [] }
      list.items.push((b ?? o)![1])
    } else if (l.trim()) { flush(); blocks.push(<p key={blocks.length}>{inline(l)}</p>) }
    else flush()
  }
  flush()
  return <div className="space-y-3 text-[15px] leading-relaxed text-zinc-200">{blocks}</div>
}

function inline(s: string): ReactNode {
  return s.split(/(\*\*[^*]+\*\*|(?<![*\w])\*[^*\s][^*]*\*(?![*\w]))/g).map((seg, i) => {
    if (/^\*\*[^*]+\*\*$/.test(seg)) return <strong key={i} className="font-semibold text-white">{linkify(seg.slice(2, -2))}</strong>
    if (/^\*[^*]+\*$/.test(seg)) return <em key={i} className="text-zinc-400">{linkify(seg.slice(1, -1))}</em>
    return <Fragment key={i}>{linkify(seg.replace(/\*\*/g, ''))}</Fragment>
  })
}

function linkify(s: string): ReactNode {
  const parts = s.split(/(nv-[a-z-]+-(?:v\d+|\d{1,2}[A-H]))/g)
  return parts.map((p, i) => /^nv-/.test(p)
    ? <Link key={i} to={`/society/unit/${p}`} className="rounded bg-gold/10 px-1 font-mono text-[12px] text-gold hover:underline">{p}</Link>
    : <Fragment key={i}>{p}</Fragment>)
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
    try { setStatus((await confirmVisit(v.id, v.unit?.id ?? '', v.slot ?? '')).status) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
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
