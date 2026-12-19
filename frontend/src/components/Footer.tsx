import { Link } from 'react-router-dom'
import { Logo } from './Navbar'

const COLS = [
  {
    title: 'Explore',
    links: [
      { to: '/society', label: 'Noor Vista Enclave' },
      { to: '/listings', label: 'Every home' },
      { to: '/listings?status=available', label: 'Available now' },
    ],
  },
  {
    title: 'Homes',
    links: [
      { to: '/listings?type=apartment', label: 'Apartments' },
      { to: '/listings?type=house', label: 'Villas' },
      { to: '/society/crest', label: 'Margalla Crest' },
      { to: '/society/manor', label: 'The Manor' },
    ],
  },
  {
    title: 'Platform',
    links: [
      { to: '/#tours', label: 'Explore inside' },
      { to: '/agent', label: 'AI agent' },
      { to: '/tools', label: 'AI tools' },
      { to: '/#ai', label: 'What the AI does' },
      { to: '/#how', label: 'How it works' },
    ],
  },
]

export default function Footer() {
  return (
    <footer className="mt-12 border-t border-line bg-panel/60">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-5 py-12 sm:gap-10 sm:py-14 md:grid-cols-4">
        <div className="col-span-2 md:col-span-1">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            Explore Noor Vista Enclave in immersive 3D, step inside every home and let an AI agent find, compare and book the right one.
          </p>
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-semibold text-white">{c.title}</p>
            <ul className="mt-3 space-y-0.5">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link to={l.to} className="inline-block py-1.5 text-sm text-zinc-400 transition hover:text-gold">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-7xl px-5 pb-10">
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-gold/20 bg-gradient-to-r from-gold/10 to-transparent p-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-2xl text-white">See it for yourself</p>
            <p className="mt-1 text-sm text-zinc-400">Take the society tour, then walk into any home.</p>
          </div>
          <Link to="/society" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-[#e6c487]">Explore Noor Vista</Link>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-5 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 PropVision AI · Hackathon prototype</span>
          <span>Noor Vista Enclave is a fictional sample society. Homes, prices and images (AI-generated) are for demonstration only.</span>
        </div>
      </div>
    </footer>
  )
}
