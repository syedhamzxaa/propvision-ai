import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/society', label: 'Noor Vista' },
  { to: '/listings', label: 'Listings' },
  { to: '/#tours', label: '3D Tours' },
  { to: '/#ai', label: 'AI Features' },
  { to: '/#how', label: 'How it works' },
]

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 text-white">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-gold to-amber-700 text-sm font-bold text-ink">
        PV
      </span>
      <span className="font-display text-2xl tracking-tight">
        PropVision <span className="text-gold">AI</span>
      </span>
    </Link>
  )
}

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const path = useLocation().pathname
  const home = path === '/' || path === '/society' || path.startsWith('/society/unit/')
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const clear = home && !scrolled && !open
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `text-sm transition hover:text-white ${isActive ? 'text-white' : 'text-zinc-400'}`

  return (
    <header className={`sticky top-0 z-50 border-b transition-colors duration-500 ${clear ? 'border-transparent bg-transparent' : 'border-white/5 bg-black/75 backdrop-blur-xl'}`}>
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
        <Logo />
        <div className="hidden items-center gap-7 md:flex">
          {LINKS.map((l) =>
            l.to.includes('#') ? (
              <Link key={l.label} to={l.to} className="text-sm text-zinc-400 transition hover:text-white">
                {l.label}
              </Link>
            ) : (
              <NavLink key={l.label} to={l.to} end className={linkCls}>
                {l.label}
              </NavLink>
            ),
          )}
        </div>
        <Link
          to="/listings"
          className="hidden rounded-full bg-gold px-5 py-2 text-sm font-semibold text-ink transition hover:bg-[#e6c487] md:inline-block"
        >
          Browse homes
        </Link>
        <button
          className="rounded-lg p-2 text-zinc-300 md:hidden"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>
      {open && (
        <div className="border-t border-line px-5 py-3 md:hidden">
          {LINKS.map((l) => (
            <Link key={l.label} to={l.to} onClick={() => setOpen(false)} className="block py-2 text-zinc-300">
              {l.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  )
}
