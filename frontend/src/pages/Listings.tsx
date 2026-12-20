import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, BedDouble, Building2, Maximize, SlidersHorizontal, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { CardSkeletons, ErrorBox, SampleBadge } from '../components/ui'
import { formatPKR } from '../lib/api'
import { bedsLabel, fetchSociety, fetchUnits, interiorRooms, STATUS_STYLE, type Unit } from '../lib/society'
import { useAsync } from '../lib/useAsync'
import { AI_LABEL } from '../lib/visuals'
import { useTitle } from '../lib/useTitle'
import { imgSet } from '../lib/img'

type Option = { label: string; value: string }

const TYPE: Option[] = [
  { label: 'Any type', value: '' },
  { label: 'Apartments', value: 'apartment' },
  { label: 'Villas', value: 'house' },
]
const BEDS: Option[] = [
  { label: 'Any', value: '' },
  ...[1, 2, 3, 4].map((n) => ({ label: `${n} bed`, value: String(n) })),
  { label: '5+ bed', value: '5' },
]
// Budget is encoded as "min-max" (either side may be empty).
const BUDGET: Option[] = [
  { label: 'Any budget', value: '' },
  { label: 'Under 3 Crore', value: '-30000000' },
  { label: '3 – 6 Crore', value: '30000000-60000000' },
  { label: '6 – 10 Crore', value: '60000000-100000000' },
  { label: '10 – 20 Crore', value: '100000000-200000000' },
  { label: 'Above 20 Crore', value: '200000000-' },
]
const STATUS: Option[] = [
  { label: 'Any status', value: '' },
  { label: 'Available', value: 'available' },
  { label: 'Reserved', value: 'reserved' },
  { label: 'Sold', value: 'sold' },
]
const SORT: Option[] = [
  { label: 'Price: low to high', value: '' },
  { label: 'Price: high to low', value: 'price-desc' },
  { label: 'Largest first', value: 'size' },
]
const PAGE = 24

type ListedUnit = Unit & { building_name: string }

export default function Listings() {
  useTitle('Every home in Noor Vista')
  const [params, setParams] = useSearchParams()
  const key = params.toString()
  const { data, error, loading } = useAsync(() => fetchUnits(new URLSearchParams(key)), [key])
  const { data: society } = useAsync(() => fetchSociety(), [])
  const [limit, setLimit] = useState(PAGE)
  const [filtersOpen, setFiltersOpen] = useState(false)

  function set(updates: Record<string, string>) {
    setLimit(PAGE)
    // Read the live URL so quick successive changes never drop each other's filters.
    setParams(
      () => {
        const next = new URLSearchParams(window.location.search)
        for (const [k, v] of Object.entries(updates)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        return next
      },
      { replace: true },
    )
  }

  const min = params.get('min_price') ?? ''
  const max = params.get('max_price') ?? ''
  const budget = min || max ? `${min}-${max}` : ''
  const activeCount = ['building', 'type', 'bedrooms', 'min_price', 'status'].filter((k) => params.get(k) || (k === 'min_price' && params.get('max_price'))).length

  const buildings: Option[] = useMemo(
    () => [{ label: 'All buildings', value: '' }, ...(society?.buildings ?? []).map((b) => ({ label: b.name, value: b.id }))],
    [society],
  )

  const selects: { label: string; value: string; options: Option[]; onChange: (v: string) => void }[] = [
    { label: 'Building', value: params.get('building') ?? '', options: buildings, onChange: (v) => set({ building: v }) },
    { label: 'Type', value: ({ villa: 'house', villas: 'house', flat: 'apartment' } as Record<string, string>)[params.get('type') ?? ''] ?? params.get('type') ?? '', options: TYPE, onChange: (v) => set({ type: v }) },
    { label: 'Bedrooms', value: params.get('bedrooms') ?? '', options: BEDS, onChange: (v) => set({ bedrooms: v }) },
    {
      label: 'Budget', value: budget, options: BUDGET,
      onChange: (v) => {
        const [lo = '', hi = ''] = v ? v.split('-') : []
        set({ min_price: lo, max_price: hi })
      },
    },
    { label: 'Availability', value: params.get('status') ?? '', options: STATUS, onChange: (v) => set({ status: v }) },
  ]

  const field = 'w-full rounded-xl border border-line bg-ink px-3 py-2.5 text-sm text-zinc-200 outline-none transition focus:border-gold/60 [&>option]:bg-panel'
  const clear = () => setParams({}, { replace: true })

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-5 sm:py-14">
      <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">Noor Vista Enclave</p>
      <h1 className="font-display mt-2 text-4xl text-white sm:text-6xl">Every home in the society</h1>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400">
        Apartments and villas across all nine buildings. Fictional sample units for demonstration, not real properties or offers.
      </p>

      {/* filters */}
      <div className="mt-8 rounded-2xl border border-white/5 bg-panel/80 p-4 backdrop-blur sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className="flex items-center gap-2 text-sm font-medium text-white md:pointer-events-none"
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal size={16} className="text-gold" /> Filters
            {activeCount > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] font-semibold text-ink">{activeCount}</span>}
          </button>
          <div className="flex items-center gap-3">
            {params.toString() && (
              <button onClick={clear} className="flex items-center gap-1 text-xs text-zinc-400 transition hover:text-white">
                <X size={14} /> Clear
              </button>
            )}
            <select aria-label="Sort" value={params.get('sort') ?? ''} onChange={(e) => set({ sort: e.target.value })} className="rounded-lg border border-line bg-ink px-2 py-1.5 text-xs text-zinc-300 outline-none [&>option]:bg-panel">
              {SORT.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <div className={`mt-4 grid-cols-2 gap-3 md:grid md:grid-cols-5 ${filtersOpen ? 'grid' : 'hidden'}`}>
          {selects.map((s) => (
            <label key={s.label} className={s.label === 'Building' ? 'col-span-2 md:col-span-1' : ''}>
              <span className="mb-1 block text-xs text-zinc-500">{s.label}</span>
              <select value={s.value} onChange={(e) => s.onChange(e.target.value)} className={field}>
                {s.options.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-8">
        {loading && !data && <CardSkeletons />}
        {error && <ErrorBox message={error} />}
        {!error && data && (
          <>
            <p className="mb-5 text-sm text-zinc-400">
              {data.length} {data.length === 1 ? 'home' : 'homes'} found
              <span className="text-zinc-600"> · {data.filter((u) => u.status === 'available').length} available</span>
            </p>
            {data.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-12 text-center">
                <p className="text-white">No homes match these filters.</p>
                <button onClick={clear} className="mt-4 rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-ink">Clear filters</button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                  {data.slice(0, limit).map((u, i) => <UnitCard key={u.id} unit={u} index={i % PAGE} />)}
                </div>
                {data.length > limit && (
                  <div className="mt-10 text-center">
                    <button onClick={() => setLimit((l) => l + PAGE)} className="rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition hover:border-gold/50">
                      Show more ({data.length - limit} left)
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function UnitCard({ unit: u, index }: { unit: ListedUnit; index: number }) {
  const rooms = interiorRooms(u.interior)
  // Vary the cover between the building's rooms so neighbouring units don't look identical.
  const cover = rooms[((u.floor ?? 0) + u.position) % rooms.length]
  const title = u.floor ? `Residence ${u.floor}${u.unit}` : `Villa ${u.unit.slice(1)}`
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.6, delay: Math.min(index, 6) * 0.05, ease: [0.22, 1, 0.36, 1] }}
    >
      <Link
        to={`/society/unit/${u.id}`}
        className="group block overflow-hidden rounded-2xl border border-white/5 bg-panel transition duration-500 hover:border-gold/40 hover:shadow-[0_30px_80px_-30px_rgba(217,178,111,0.35)]"
      >
        <div className="dark-scope relative aspect-[16/10] overflow-hidden bg-black">
          <img {...imgSet(cover.src)} alt={`${cover.name} — ${AI_LABEL}`} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-[1.4s] ease-out group-hover:scale-[1.06]" />
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
          <span className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
          <div className="absolute top-3 left-3 flex gap-2">
            <span className="rounded-full bg-black/60 backdrop-blur"><SampleBadge className="block" /></span>
            <span className="rounded-full bg-black/60 backdrop-blur"><span className={`block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[u.status]}`}>{u.status}</span></span>
          </div>
          <span className="absolute top-3 right-3 grid h-8 w-8 place-items-center rounded-full border border-white/20 bg-black/40 text-white opacity-0 backdrop-blur transition group-hover:border-gold group-hover:text-gold group-hover:opacity-100">
            <ArrowUpRight size={15} />
          </span>
          <span className="absolute bottom-3 left-3 text-[11px] text-zinc-300">{cover.name}</span>
        </div>
        <div className="p-5">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.25em] text-gold uppercase">
            <Building2 size={12} /> {u.building_name}
          </p>
          <div className="mt-1.5 flex items-baseline justify-between gap-3">
            <h3 className="font-display text-2xl leading-tight text-white">{title}</h3>
            <p className="shrink-0 font-semibold text-gold">{formatPKR(u.price_pkr)}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/5 pt-3 text-xs text-zinc-400">
            <span className="flex items-center gap-1"><BedDouble size={14} /> {bedsLabel(u.bedrooms)}</span>
            <span className="flex items-center gap-1"><Maximize size={14} /> {u.area_sqft.toLocaleString()} sqft</span>
            <span>{u.floor ? `Floor ${u.floor}` : `${u.floors} storeys`}</span>
            <span className="text-zinc-500">{u.view} view</span>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}
