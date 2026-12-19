import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function SampleBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-widest text-amber-300 uppercase backdrop-blur ${className}`}
      title="Demonstration listing — not a real property or offer"
    >
      Sample
    </span>
  )
}

export function SectionHeading({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-semibold tracking-[0.25em] text-gold uppercase">{eyebrow}</p>
      <h2 className="font-display mt-3 text-4xl text-white sm:text-5xl">{title}</h2>
      {sub && <p className="mt-4 text-zinc-400">{sub}</p>}
    </div>
  )
}

type BtnProps = { to: string; children: ReactNode; variant?: 'primary' | 'ghost'; className?: string }

export function ButtonLink({ to, children, variant = 'primary', className = '' }: BtnProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition'
  const styles =
    variant === 'primary'
      ? 'bg-gold text-ink hover:bg-[#e6c487]'
      : 'border border-white/15 bg-white/5 text-white hover:border-gold/50 hover:bg-white/10'
  return (
    <Link to={to} className={`${base} ${styles} ${className}`}>
      {children}
    </Link>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-zinc-400">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-600 border-t-gold" />
      {label}
    </div>
  )
}

/** Placeholder cards while a list loads. */
export function CardSkeletons({ n = 6, ratio = 'aspect-[4/3]' }: { n?: number; ratio?: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className={`${ratio} animate-pulse bg-white/[0.04]`} />
          <div className="space-y-2.5 p-5">
            <div className="h-3 w-1/3 animate-pulse rounded bg-white/[0.06]" />
            <div className="h-5 w-2/3 animate-pulse rounded bg-white/[0.06]" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-white/[0.05]" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function ErrorBox({ message }: { message: string }) {
  const missing = /404|not found/i.test(message)
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-200">
      {missing ? (
        <>
          <p className="font-semibold text-white">We couldn't find that home or page.</p>
          <p className="mt-1">The link may be old or mistyped.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/listings" className="rounded-full bg-gold px-4 py-2 text-xs font-semibold text-ink">Browse every home</Link>
            <Link to="/agent" className="rounded-full border border-white/20 px-4 py-2 text-xs text-white">Ask the AI agent</Link>
          </div>
        </>
      ) : <>{message.replace(/\.$/, '')}. The server may be starting up or offline: refresh in a moment.</>}
    </div>
  )
}
