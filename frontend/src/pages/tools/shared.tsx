import type { ReactNode } from 'react'
import { ArrowLeft, Info } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTitle } from '../../lib/useTitle'

export function ToolPage({ title, sub, note, children }: { title: string; sub: string; note: string; children: ReactNode }) {
  useTitle(title)
  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <Link to="/tools" className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white">
        <ArrowLeft size={16} /> All AI tools
      </Link>
      <h1 className="font-display mt-4 text-4xl text-white sm:text-5xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-zinc-400">{sub}</p>
      <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-200">
        <Info size={16} className="mt-0.5 shrink-0" /> {note}
      </p>
      <div className="mt-8">{children}</div>
    </div>
  )
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-panel p-6 ${className}`}>{children}</div>
}

const inputCls = 'mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2 text-sm text-white outline-none focus:border-gold/60'

export function NumField({ label, value, onChange, step = 1, min, max, suffix, hint }: {
  label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string; hint?: string
}) {
  return (
    <label className="block text-xs text-zinc-400">
      {label}{suffix && <span className="text-zinc-500"> ({suffix})</span>}
      <input type="number" className={inputCls} value={Number.isFinite(value) ? value : ''} step={step} min={min} max={max}
        onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} />
      {hint && <span className="mt-1 block text-[11px] text-gold/80">{hint}</span>}
    </label>
  )
}

export function SelectField({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]
}) {
  return (
    <label className="block text-xs text-zinc-400">
      {label}
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block text-xs text-zinc-400">
      {label}
      <input className={inputCls} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

export function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl border border-line bg-ink p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${tone === 'good' ? 'text-emerald-300' : tone === 'bad' ? 'text-red-300' : 'text-white'}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-zinc-500">{hint}</p>}
    </div>
  )
}

export function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-[#e6c487] disabled:opacity-60">
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink/30 border-t-ink" />}
      {children}
    </button>
  )
}

export function ToolError({ message }: { message: string | null }) {
  if (!message) return null
  return <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">{message}</p>
}
