import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Footprints, Sparkles, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AI_LABEL, backdrop, type Room } from '../lib/visuals'
import { imgSet } from '../lib/img'

interface Props {
  rooms: Room[]
  startRoom?: string
  title: string
  subtitle?: string
  /** Interior set with a 2.5D WASD walk, if any. */
  walkSet?: string
  onClose: () => void
}

/** Full-screen cinematic gallery of a unit's interiors (AI-generated visualisations). */
export default function InteriorGallery({ rooms, startRoom, title, subtitle, walkSet, onClose }: Props) {
  const [index, setIndex] = useState(() => Math.max(0, rooms.findIndex((r) => r.id === startRoom)))
  const room = rooms[index]
  // every change gets its own key: flicking A -> B -> A quickly would otherwise give the fading-out and
  // fading-in photos the same key (React duplicate-key error, photo stuck)
  const [step, setStep] = useState(0)
  const go = useCallback((d: number) => {
    setIndex((i) => (i + d + rooms.length) % rooms.length)
    setStep((n) => n + 1)
  }, [rooms.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') go(1)
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') go(-1)
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [go, onClose])

  // Slow auto-advance, like a property film; pauses when the user navigates.
  const [auto, setAuto] = useState(true)
  const touchX = useRef<number | null>(null)
  useEffect(() => {
    if (!auto) return
    const t = window.setTimeout(() => go(1), 6500)
    return () => clearTimeout(t)
  }, [auto, index, go])
  const nav = (d: number) => {
    setAuto(false)
    go(d)
  }

  return createPortal(
    <motion.div
      className="dark-scope fixed inset-0 z-[100] flex flex-col bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} interiors`}
    >
      <div
        className="relative flex-1 touch-pan-y overflow-hidden"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - (touchX.current ?? e.changedTouches[0].clientX)
          touchX.current = null
          if (Math.abs(dx) > 45) nav(dx < 0 ? 1 : -1)
        }}
      >
        <AnimatePresence mode="sync">
          <motion.div
            key={`${step}-${room.src}`}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.1, ease: 'easeInOut' }}
          >
            <img src={backdrop(room.src) ?? room.src} alt="" aria-hidden className={`absolute inset-0 h-full w-full object-cover ${backdrop(room.src) ? 'opacity-80' : 'opacity-30 blur-xl'}`} />
            <motion.img
              src={room.src}
              alt={`${room.name} — ${AI_LABEL}`}
              className="absolute inset-0 h-full w-full object-contain"
              initial={{ scale: 1.0 }}
              animate={{ scale: 1.06 }}
              transition={{ duration: 9, ease: 'linear' }}
            />
          </motion.div>
        </AnimatePresence>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80" />

        {/* top bar */}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-5 sm:p-8">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.3em] text-gold uppercase">{subtitle ?? 'Interior'}</p>
            <h2 className="font-display mt-1 text-3xl text-white sm:text-4xl">{title}</h2>
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3 py-1 text-[11px] text-zinc-300 backdrop-blur">
              <Sparkles size={12} className="text-gold" /> {AI_LABEL} · sample listing
            </span>
          </div>
          <button onClick={onClose} aria-label="Close interiors" className="rounded-full border border-white/20 bg-black/40 p-2.5 text-white backdrop-blur transition hover:border-gold hover:text-gold">
            <X size={20} />
          </button>
        </div>

        {/* room name */}
        <AnimatePresence mode="wait">
          <motion.p
            key={room.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.5 }}
            className="font-display absolute bottom-6 left-5 text-4xl text-white sm:left-8 sm:text-6xl"
            aria-live="polite"
          >
            {room.name}
          </motion.p>
        </AnimatePresence>

        <button onClick={() => nav(-1)} aria-label="Previous room" className="absolute top-1/2 left-3 hidden -translate-y-1/2 sm:block rounded-full border border-white/20 bg-black/40 p-3 text-white backdrop-blur transition hover:border-gold hover:text-gold sm:left-6">
          <ChevronLeft size={22} />
        </button>
        <button onClick={() => nav(1)} aria-label="Next room" className="absolute top-1/2 right-3 hidden -translate-y-1/2 sm:block rounded-full border border-white/20 bg-black/40 p-3 text-white backdrop-blur transition hover:border-gold hover:text-gold sm:right-6">
          <ChevronRight size={22} />
        </button>
      </div>

      {/* thumbnails + actions */}
      <div className="flex flex-col gap-3 border-t border-white/10 bg-black px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:gap-4 sm:px-8 sm:py-4">
        <div className="flex flex-1 gap-2 overflow-x-auto [scrollbar-width:none]">
          {rooms.map((r, i) => (
            <button
              key={r.id}
              onClick={() => {
                setAuto(false)
                setIndex(i)
                setStep((n) => n + 1)
              }}
              className={`group relative h-14 w-24 shrink-0 overflow-hidden rounded-md border transition ${i === index ? 'border-gold' : 'border-white/10 opacity-60 hover:opacity-100'}`}
              aria-label={r.name}
              title={r.name}
            >
              <img {...imgSet(r.src, '160px')} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
              {i === index && auto && (
                <motion.span key={`${index}-bar`} className="absolute bottom-0 left-0 h-0.5 bg-gold" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 6.5, ease: 'linear' }} />
              )}
            </button>
          ))}
        </div>
        {walkSet && (
          <Link
            to={`/walk/${walkSet}`}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gold px-6 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6c487]"
          >
            <Footprints size={16} /> Explore inside
          </Link>
        )}
      </div>
    </motion.div>,
    document.body,
  )
}
