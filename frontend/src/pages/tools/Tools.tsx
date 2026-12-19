import { Calculator, Palette, Search, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SectionHeading } from '../../components/ui'
import { useTitle } from '../../lib/useTitle'

export const TOOLS = [
  { to: '/tools/recommend', icon: Search, title: 'Smart search', text: 'Describe what you want in plain English or Roman Urdu, like “3 bed apartment with a lake view under 7 crore”, and see which Noor Vista homes match and why.' },
  { to: '/tools/estimate', icon: TrendingUp, title: 'Price estimator', text: 'Get an estimated price, a likely range and the factors behind it from a regression model.' },
  { to: '/tools/invest', icon: Calculator, title: 'Investment calculator', text: 'Rental yield, cash flow and ROI with every assumption shown and editable.' },
  { to: '/tools/design', icon: Palette, title: 'AI interior designer', text: 'Pick a room and a style to get a design plan, a colour palette and a budget in PKR.' },
]

export default function Tools() {
  useTitle('AI tools')
  return (
    <div className="mx-auto max-w-6xl px-5 py-14">
      <SectionHeading eyebrow="AI tools" title="Decide smarter, not just faster" sub="Four tools for Noor Vista buyers: find a home in your own words, check a price, test an investment and plan an interior. All numbers are for demonstration on sample data." />
      <div className="mt-10 grid gap-5 sm:grid-cols-2">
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
