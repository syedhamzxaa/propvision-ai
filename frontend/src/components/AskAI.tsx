import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Info, Send, Sparkles } from 'lucide-react'
import { askAboutProperty, type AskResult, type ChatTurn, type Property } from '../lib/api'

const SUGGESTIONS = ['Is this good for a family of five?', 'What is the price per sqft?', 'Which facilities are included?', 'Kitni qeemat hai?']

export default function AskAI({ property, title = 'Ask AI about this property' }: { property: Property; title?: string }) {
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [source, setSource] = useState<AskResult['source'] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [turns, pending])

  async function send(text: string) {
    const q = text.trim()
    if (!q || pending) return
    setQuestion('')
    setError(null)
    const history = turns
    setTurns([...history, { role: 'user', content: q }])
    setPending(true)
    try {
      const r = await askAboutProperty(property.id, q, history)
      setSource(r.source)
      setTurns((t) => [...t, { role: 'assistant', content: r.answer }])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setTurns(history) // drop the unanswered question so it can be retried
      setQuestion(q)
    } finally {
      setPending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(question)
  }

  return (
    <div className="rounded-2xl border border-line bg-panel p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gold/10 text-gold"><Sparkles size={18} /></span>
          <div>
            <h2 className="font-semibold text-white">{title}</h2>
            <p className="text-xs text-zinc-500">Answers come only from this listing's data. English or Urdu.</p>
          </div>
        </div>
        {source && (
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] ${source !== 'offline' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-zinc-700/50 text-zinc-400'}`}>
            {source !== 'offline' ? `AI answers by ${aiName(source)}` : 'Demo mode: offline answers (no AI key)'}
          </span>
        )}
      </div>

      {turns.length > 0 && (
        <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1 text-sm">
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <p key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-gold/15 px-4 py-2 text-white">{t.content}</p>
            ) : (
              <p key={i} className="max-w-[90%] rounded-2xl rounded-bl-sm border border-line bg-ink px-4 py-3 whitespace-pre-line text-zinc-200">{t.content}</p>
            ),
          )}
          {pending && (
            <p className="flex w-fit gap-1.5 rounded-2xl rounded-bl-sm border border-line bg-ink px-4 py-3" aria-label="Assistant is typing">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d * 120}ms` }} />
              ))}
            </p>
          )}
          <div ref={endRef} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => void send(s)} disabled={pending} className="rounded-full border border-line px-3 py-1 text-xs text-zinc-400 transition hover:border-gold/50 hover:text-white disabled:opacity-50">
            {s}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          placeholder={`Ask about ${property.name}…`}
          className="flex-1 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-gold/60"
        />
        <button disabled={pending || !question.trim()} aria-label="Send question" className="grid w-11 place-items-center rounded-xl bg-gold text-ink transition hover:bg-[#e6c487] disabled:opacity-50">
          <Send size={16} />
        </button>
      </form>
      {error && <p className="mt-3 flex gap-2 text-xs text-red-300"><Info size={14} className="mt-0.5 shrink-0" /> {error}</p>}
    </div>
  )
}

function aiName(s: string): string {
  return ({ claude: 'Claude', gemini: 'Gemini', groq: 'Groq' } as Record<string, string>)[s] ?? s
}
