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
      { to: '/#ai', label: 'AI assistant' },
      { to: '/#how', label: 'How it works' },
    ],
  },
]

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-panel/60">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-5 py-12 sm:gap-10 sm:py-14 md:grid-cols-4">
        <div className="col-span-2 md:col-span-1">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            Explore Noor Vista Enclave in immersive 3D, step inside every home and get instant answers from an AI assistant.
          </p>
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-semibold text-white">{c.title}</p>
            <ul className="mt-4 space-y-2">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link to={l.to} className="text-sm text-zinc-400 transition hover:text-gold">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line px-5 py-5 text-center text-xs text-zinc-500">
        Hackathon prototype · Noor Vista Enclave is a fictional sample society. Homes, prices and images are for demonstration only.
      </div>
    </footer>
  )
}
