import { ArrowRight, Calculator, Palette, Search, Sparkles, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SectionHeading } from '../../components/ui'
import { useTitle } from '../../lib/useTitle'

export const TOOLS = [
  { to: '/tools/recommend', icon: Search, title: 'Smart search', text: 'Describe what you want in plain English or Roman Urdu, like “3 bed apartment with a lake view under 7 crore”, and see which Noor Vista homes match and why.' },
  { to: '/tools/estimate', icon: TrendingUp, title: 'Price estimator', text: 'A model trained on all 152 Noor Vista homes (about 0.7% error on homes it never saw) gives a price, a likely range and what moves it, explained by the AI.' },
  { to: '/tools/invest', icon: Calculator, title: 'Investment calculator', text: 'Rental yield, cash flow and ROI with every assumption shown and editable.' },
  { to: '/tools/design', icon: Palette, title: 'AI interior designer', text: 'The AI looks at the actual room photo, says what it sees, and plans changes to those items with a palette and a budget in PKR. Upload your own room too.' },
]

export default function Tools() {
  useTitle('AI tools')
  return (
    <div className="mx-auto max-w-6xl px-5 py-14">
      <SectionHeading eyebrow="AI tools" title="Decide smarter, not just faster" sub="Four tools for Noor Vista buyers: find a home in your own words, check a price, test an investment and plan an interior. All numbers are for demonstration on sample data." />
      <Link to="/agent" className="group mt-10 flex flex-col gap-5 rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 via-panel to-panel p-6 transition hover:border-gold sm:flex-row sm:items-center">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gold text-ink"><Sparkles size={22} /></span>
        <div className="flex-1">
          <p className="text-[11px] font-semibold tracking-[0.25em] text-gold uppercase">All of these, in one conversation</p>
          <h2 className="mt-1 text-xl font-semibold text-white">Noor Vista AI Agent</h2>
          <p className="mt-1.5 text-sm text-zinc-400">Tell it your goal. It plans the steps, uses these tools and 10 more on real data, does the maths, and books the viewing after you confirm.</p>
        </div>
        <span className="inline-flex items-center gap-2 self-start rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-ink sm:self-center">Ask the agent <ArrowRight size={16} className="transition group-hover:translate-x-0.5" /></span>
      </Link>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {TOOLS.map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to} className="group rounded-2xl border border-line bg-panel p-6 transition hover:-translate-y-1 hover:border-gold/50">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-gold/10 text-gold"><Icon size={20} /></span>
            <h2 className="mt-4 text-lg font-semibold text-white">{title}</h2>
            <p className="mt-2 text-sm text-zinc-400">{text}</p>
            <p className="mt-4 text-sm font-medium text-gold group-hover:underline">Open →</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
