import { Link } from 'react-router-dom'
import { Logo } from './Navbar'

const COLS = [
  {
    title: 'Explore',
    links: [
      { to: '/listings', label: 'All listings' },
      { to: '/listings?city=Islamabad', label: 'Islamabad' },
      { to: '/listings?city=Lahore', label: 'Lahore' },
      { to: '/listings?city=Peshawar', label: 'Peshawar' },
    ],
  },
  {
    title: 'Platform',
    links: [
      { to: '/#tours', label: '3D virtual tours' },
      { to: '/#ai', label: 'AI assistant' },
      { to: '/#how', label: 'How it works' },
    ],
  },
  {
    title: 'Browse by type',
    links: [
      { to: '/listings?type=apartment', label: 'Apartments' },
      { to: '/listings?type=house', label: 'Houses' },
    ],
  },
]

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-panel/60">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 md:grid-cols-4">
        <div>
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            Explore Pakistani homes in immersive 3D and get instant answers from an AI property assistant.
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
        Hackathon prototype · All listings shown are SAMPLE data for demonstration only and are not real properties or offers.
      </div>
    </footer>
  )
}
