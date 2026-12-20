import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useTheme } from '../lib/theme'

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/society', label: 'Noor Vista' },
  { to: '/listings', label: 'Homes' },
  { to: '/#tours', label: 'Explore inside' },
  { to: '/agent', label: 'AI Agent' },
  { to: '/tools', label: 'AI Tools' },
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
  const { pathname, hash } = useLocation()
  const home = pathname === '/' || pathname === '/society' || pathname.startsWith('/society/unit/')
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  // Close the drawer on navigation, and lock the page behind it while open.
  useEffect(() => setOpen(false), [pathname, hash])
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const { theme, toggle } = useTheme()
  const clear = home && !scrolled && !open
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `text-sm transition hover:text-white ${isActive ? 'text-white' : 'text-zinc-400'}`

  return (
    <header className={`sticky top-0 z-50 border-b transition-colors duration-500 ${clear ? 'dark-scope border-transparent bg-transparent max-md:bg-ink' : 'border-white/5 bg-ink/80 backdrop-blur-xl'}`}>
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-5">
        <Logo />
        <div className="hidden items-center gap-6 lg:flex xl:gap-7">
          {LINKS.map((l) =>
            l.to.includes('#') ? (
              <Link key={l.label} to={l.to} className="text-sm text-zinc-400 transition hover:text-white">
                {l.label}
              </Link>
            ) : (
              <NavLink key={l.label} to={l.to} end={l.to === '/'} className={linkCls}>
                {l.label}
              </NavLink>
            ),
          )}
        </div>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
        <button
          type="button"
          onClick={toggle}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={theme === 'light' ? 'Dark mode' : 'Light mode'}
          className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-zinc-200 transition hover:border-gold hover:text-gold"
        >
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
        </button>
        <Link
          to="/listings"
          className="hidden rounded-full bg-gold px-5 py-2 text-sm font-semibold text-ink transition hover:bg-[#e6c487] lg:inline-block"
        >
          Browse homes
        </Link>
        <button
          className="-mr-1 rounded-lg p-2 text-zinc-200 lg:hidden"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
        >
          {open ? <X size={24} /> : <Menu size={24} />}
        </button>
        </div>
      </nav>

      {/* Portalled: the header's backdrop-filter would otherwise trap a fixed drawer inside it. */}
      {createPortal(<AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-x-0 top-16 bottom-0 z-[45] flex flex-col overflow-y-auto bg-ink px-6 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] lg:hidden"
          >
            <nav className="flex flex-col">
              {LINKS.map((l, i) => (
                <motion.div key={l.label} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i, duration: 0.3 }}>
                  <Link
                    to={l.to}
                    onClick={() => setOpen(false)}
                    className={`font-display flex items-center justify-between border-b border-white/5 py-4 text-3xl transition hover:text-gold ${
                      !l.to.includes('#') && (l.to === '/' ? pathname === '/' : pathname.startsWith(l.to)) ? 'text-gold' : 'text-white'
                    }`}
                  >
                    {l.label}
                    <ArrowRight size={18} className="text-zinc-600" />
                  </Link>
                </motion.div>
              ))}
            </nav>
            <Link to="/listings" onClick={() => setOpen(false)} className="mt-auto rounded-full bg-gold px-6 py-4 text-center text-sm font-semibold text-ink">
              Browse homes
            </Link>
            <p className="mt-4 text-center text-[11px] text-zinc-500">Noor Vista Enclave is a fictional sample society.</p>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </header>
  )
}
