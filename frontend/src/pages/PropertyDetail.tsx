import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft, Bath, BedDouble, Box, Building, Check, Info, MapPin, Maximize, Send, Sparkles, Tag,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import BuildingViewer from '../components/BuildingViewer'
import InteriorGallery from '../components/InteriorGallery'
import PropertyVisual from '../components/PropertyVisual'
import { AI_LABEL, visualsFor } from '../lib/visuals'
import { ButtonLink, ErrorBox, SampleBadge, Spinner } from '../components/ui'
import { askAboutProperty, capitalize, fetchProperty, formatPKR, type AskResult, type ChatTurn, type Property } from '../lib/api'
import { useAsync } from '../lib/useAsync'

const SUGGESTIONS = ['Is this good for a family of five?', 'What is the price per sqft?', 'Which facilities are included?', 'Kitni qeemat hai?']

function AskAI({ property }: { property: Property }) {
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [source, setSource] = useState<AskResult['source'] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [turns, pending])

  async function send(text: string) {
    const q = text.trim()
    if (!q || pending) return
    setQuestion('')
    setError(null)
    const history = turns
    setTurns([...history, { role: 'user', content: q }])
    setPending(true)
    try {
      const r = await askAboutProperty(property.id, q, history)
      setSource(r.source)
      setTurns((t) => [...t, { role: 'assistant', content: r.answer }])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setTurns(history) // drop the unanswered question so it can be retried
      setQuestion(q)
    } finally {
      setPending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(question)
  }

  return (
    <div className="rounded-2xl border border-line bg-panel p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gold/10 text-gold"><Sparkles size={18} /></span>
          <div>
            <h2 className="font-semibold text-white">Ask AI about this property</h2>
            <p className="text-xs text-zinc-500">Answers come only from this listing's data. English or Urdu.</p>
          </div>
        </div>
        {source && (
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] ${source === 'claude' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-zinc-700/50 text-zinc-400'}`}>
            {source === 'claude' ? 'AI answers by Claude' : 'Offline answers (AI not connected)'}
          </span>
        )}
      </div>

      {turns.length > 0 && (
        <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1 text-sm">
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <p key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-gold/15 px-4 py-2 text-white">{t.content}</p>
            ) : (
              <p key={i} className="max-w-[90%] rounded-2xl rounded-bl-sm border border-line bg-ink px-4 py-3 whitespace-pre-line text-zinc-200">{t.content}</p>
            ),
          )}
          {pending && (
            <p className="flex w-fit gap-1.5 rounded-2xl rounded-bl-sm border border-line bg-ink px-4 py-3" aria-label="Assistant is typing">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d * 120}ms` }} />
              ))}
            </p>
          )}
          <div ref={endRef} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => void send(s)} disabled={pending} className="rounded-full border border-line px-3 py-1 text-xs text-zinc-400 transition hover:border-gold/50 hover:text-white disabled:opacity-50">
            {s}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          placeholder={`Ask about ${property.name}…`}
          className="flex-1 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-gold/60"
        />
        <button disabled={pending || !question.trim()} aria-label="Send question" className="grid w-11 place-items-center rounded-xl bg-gold text-ink transition hover:bg-[#e6c487] disabled:opacity-50">
          <Send size={16} />
        </button>
      </form>
      {error && <p className="mt-3 flex gap-2 text-xs text-red-300"><Info size={14} className="mt-0.5 shrink-0" /> {error}</p>}
    </div>
  )
}

export default function PropertyDetail() {
  const { id = '' } = useParams()
  const { data: p, error, loading } = useAsync(() => fetchProperty(id), [id])

  if (loading) return <Spinner label="Loading property…" />
  if (error) return <div className="mx-auto max-w-3xl px-5 py-16"><ErrorBox message={error} /></div>
  if (!p) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-2xl font-semibold text-white">Property not found</h1>
        <p className="mt-2 text-zinc-400">This listing may have been removed.</p>
        <ButtonLink to="/listings" className="mt-6">Back to listings</ButtonLink>
      </div>
    )
  }

  const specs = [
    { icon: BedDouble, label: 'Bedrooms', value: p.bedrooms },
    { icon: Bath, label: 'Bathrooms', value: p.bathrooms },
    { icon: Maximize, label: 'Covered area', value: `${p.area_sqft.toLocaleString()} sqft` },
    { icon: Building, label: 'Type', value: capitalize(p.type) },
    { icon: Tag, label: 'Price / sqft', value: `PKR ${Math.round(p.price_pkr / p.area_sqft).toLocaleString()}` },
    { icon: Box, label: '3D tour', value: p.has_3d_tour ? 'Available' : 'Coming soon' },
  ]

  const visuals = visualsFor(p.id)
  const heading = (
    <>
      <div className="flex items-center gap-2"><SampleBadge className="px-3 py-1 text-xs" /></div>
      <p className="mt-4 text-[11px] font-semibold tracking-[0.3em] text-gold uppercase">{capitalize(p.type)} · {p.city}</p>
      <h1 className="font-display mt-2 text-4xl leading-[1.05] text-white sm:text-5xl">{p.name}</h1>
      <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-300"><MapPin size={15} /> {p.location}, {p.city}</p>
      <p className="mt-4 text-2xl font-semibold text-gold">{formatPKR(p.price_pkr)}</p>
      <p className="mt-1 text-xs text-zinc-500">{p.bedrooms} bed · {p.bathrooms} bath · {p.area_sqft.toLocaleString()} sqft</p>
    </>
  )

  return (
    <>
    {visuals && <BuildingViewer property={p}>{heading}</BuildingViewer>}
    <div className="mx-auto max-w-7xl px-5 py-10">
      <Link to="/listings" className="inline-flex items-center gap-2 text-sm text-zinc-400 transition hover:text-white">
        <ArrowLeft size={16} /> Back to listings
      </Link>

      {!visuals && (
      <div className="mt-6 overflow-hidden rounded-3xl border border-line">
        <div className="relative">
          <PropertyVisual property={p} className="aspect-[21/9] min-h-56 [&>span]:hidden" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-transparent" />
          <div className="absolute top-5 left-5"><SampleBadge className="px-3 py-1 text-xs" /></div>
          <div className="absolute right-5 bottom-5 left-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl text-white sm:text-5xl">{p.name}</h1>
              <p className="mt-2 flex items-center gap-1.5 text-zinc-300"><MapPin size={16} /> {p.location}, {p.city}</p>
            </div>
            <p className="rounded-xl bg-black/50 px-4 py-2 text-xl font-semibold text-gold backdrop-blur sm:text-2xl">{formatPKR(p.price_pkr)}</p>
          </div>
        </div>
      </div>
      )}

      <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
        <Info size={18} className="mt-0.5 shrink-0" />
        SAMPLE LISTING — created for demonstration only. This is not a real property, price or offer.
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <section>
            <h2 className="font-display text-3xl text-white">Specifications</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {specs.map(({ icon: Icon, label, value }) => (
                <div key={label} className="rounded-xl border border-line bg-panel p-4">
                  <Icon size={18} className="text-gold" />
                  <p className="mt-3 text-xs text-zinc-500">{label}</p>
                  <p className="mt-0.5 font-medium text-white">{value}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="font-display text-3xl text-white">Facilities</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {p.facilities.map((f) => (
                <span key={f} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 py-1.5 text-sm text-zinc-300">
                  <Check size={14} className="text-gold" /> {f}
                </span>
              ))}
            </div>
          </section>

          <section>
            <h2 className="font-display text-3xl text-white">About this property</h2>
            <p className="mt-3 leading-relaxed text-zinc-400">{p.description}</p>
          </section>

          {visuals && <Interiors property={p} />}

          {p.area_photo && (
            <section>
              <h2 className="font-display text-3xl text-white">The neighbourhood</h2>
              <figure className="mt-4 overflow-hidden rounded-2xl border border-line">
                <img src={p.area_photo.src} alt={p.area_photo.caption} loading="lazy" className="aspect-[21/9] w-full object-cover" />
                <figcaption className="bg-panel px-4 py-3 text-xs leading-relaxed text-zinc-400">
                  {p.area_photo.kind === 'building' ? 'Representative photo of a similar real building' : 'Real area photo'}: {p.area_photo.caption}. Not the listed property.{' '}
                  <a href={p.area_photo.credit.sourceUrl} target="_blank" rel="noreferrer" className="underline hover:text-white">{p.area_photo.credit.title}</a>
                  {' '}by {p.area_photo.credit.author},{' '}
                  <a href={p.area_photo.credit.licenceUrl} target="_blank" rel="noreferrer" className="underline hover:text-white">{p.area_photo.credit.licence}</a>
                </figcaption>
              </figure>
            </section>
          )}

          <AskAI property={p} />
        </div>

        <aside className="h-fit space-y-4 rounded-2xl border border-line bg-panel p-6 lg:sticky lg:top-24">
          <p className="text-sm text-zinc-500">Asking price</p>
          <p className="text-3xl font-semibold text-gold">{formatPKR(p.price_pkr)}</p>
          <p className="text-xs text-zinc-500">PKR {p.price_pkr.toLocaleString()}</p>
          <ButtonLink to={`/tour/${p.id}`} className="w-full">
            <Box size={16} /> {p.has_3d_tour ? 'Start 3D Tour' : 'Preview 3D Tour'}
          </ButtonLink>
          <ButtonLink to={`/listings?city=${encodeURIComponent(p.city)}`} variant="ghost" className="w-full">
            More in {p.city}
          </ButtonLink>
        </aside>
      </div>
    </div>
    </>
  )
}

function Interiors({ property }: { property: Property }) {
  const rooms = visualsFor(property.id)?.rooms ?? []
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section>
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-display text-3xl text-white">Interiors</h2>
        <span className="text-[11px] text-zinc-500">{AI_LABEL}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rooms.map((r, i) => (
          <button
            key={r.id}
            onClick={() => setOpen(r.id)}
            className={`group relative overflow-hidden rounded-xl border border-line text-left ${i === 0 ? 'col-span-2 aspect-[16/9] sm:row-span-2 sm:aspect-auto' : 'aspect-[4/3]'}`}
          >
            <img src={r.src} alt={`${r.name} — ${AI_LABEL}`} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
            <span className="font-display absolute bottom-3 left-3 text-lg text-white">{r.name}</span>
          </button>
        ))}
      </div>
      <AnimatePresence>
        {open && (
          <InteriorGallery
            rooms={rooms}
            startRoom={open}
            title={property.name}
            subtitle={`${property.location}, ${property.city}`}
            tourId={property.has_3d_tour ? property.id : undefined}
            onClose={() => setOpen(null)}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
