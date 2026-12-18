import { SlidersHorizontal, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import PropertyCard from '../components/PropertyCard'
import { ErrorBox, Spinner } from '../components/ui'
import { fetchProperties } from '../lib/api'
import { useAsync } from '../lib/useAsync'

type Option = { label: string; value: string }

const CITY: Option[] = [
  { label: 'Any city', value: '' },
  { label: 'Islamabad', value: 'Islamabad' },
  { label: 'Lahore', value: 'Lahore' },
  { label: 'Peshawar', value: 'Peshawar' },
]
const TYPE: Option[] = [
  { label: 'Any type', value: '' },
  { label: 'Apartment', value: 'apartment' },
  { label: 'House', value: 'house' },
]
const BEDS: Option[] = [
  { label: 'Any', value: '' },
  ...[1, 2, 3, 4, 5].map((n) => ({ label: `${n} Bed`, value: String(n) })),
]
// Budget and size are encoded as "min-max" (either side may be empty).
const BUDGET: Option[] = [
  { label: 'Any budget', value: '' },
  { label: 'Under 2 Crore', value: '-20000000' },
  { label: '2 – 5 Crore', value: '20000000-50000000' },
  { label: '5 – 10 Crore', value: '50000000-100000000' },
  { label: 'Above 10 Crore', value: '100000000-' },
]
const SIZE: Option[] = [
  { label: 'Any size', value: '' },
  { label: 'Under 1,000 sqft', value: '-999' },
  { label: '1,000 – 2,000 sqft', value: '1000-2000' },
  { label: '2,000 – 4,000 sqft', value: '2000-4000' },
  { label: 'Above 4,000 sqft', value: '4000-' },
]

function rangeValue(p: URLSearchParams, minKey: string, maxKey: string) {
  const min = p.get(minKey) ?? ''
  const max = p.get(maxKey) ?? ''
  return min || max ? `${min}-${max}` : ''
}

export default function Listings() {
  const [params, setParams] = useSearchParams()
  const key = params.toString()
  const { data, error, loading } = useAsync(() => fetchProperties(params), [key])

  function set(updates: Record<string, string>) {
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

  function setRange(minKey: string, maxKey: string, value: string) {
    const [min = '', max = ''] = value ? value.split('-') : []
    set({ [minKey]: min, [maxKey]: max })
  }

  const budget = rangeValue(params, 'min_price', 'max_price')
  const size = rangeValue(params, 'min_area', 'max_area')
  const q = params.get('q') ?? ''
  const active = [...params.keys()].length > 0

  const field = 'w-full rounded-xl border border-line bg-ink px-3 py-2.5 text-sm text-zinc-200 outline-none focus:border-gold/60 [&>option]:bg-panel'

  const selects: { label: string; value: string; options: Option[]; onChange: (v: string) => void }[] = [
    { label: 'City', value: params.get('city') ?? '', options: CITY, onChange: (v) => set({ city: v }) },
    { label: 'Budget', value: budget, options: BUDGET, onChange: (v) => setRange('min_price', 'max_price', v) },
    { label: 'Bedrooms', value: params.get('bedrooms') ?? '', options: BEDS, onChange: (v) => set({ bedrooms: v }) },
    { label: 'Type', value: params.get('type') ?? '', options: TYPE, onChange: (v) => set({ type: v }) },
    { label: 'Size', value: size, options: SIZE, onChange: (v) => setRange('min_area', 'max_area', v) },
  ]

  return (
    <div className="mx-auto max-w-7xl px-5 py-12">
      <p className="text-[11px] font-semibold tracking-[0.35em] text-gold uppercase">The collection</p>
      <h1 className="font-display mt-2 text-5xl text-white sm:text-6xl">Browse residences</h1>
      <p className="mt-2 text-sm text-zinc-500">All listings are SAMPLE data for demonstration only — not real properties or offers.</p>

      <div className="mt-8 rounded-2xl border border-white/5 bg-panel/80 p-4 backdrop-blur sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-medium text-white"><SlidersHorizontal size={16} className="text-gold" /> Filters</p>
          {active && (
            <button onClick={() => setParams({}, { replace: true })} className="flex items-center gap-1 text-xs text-zinc-400 transition hover:text-white">
              <X size={14} /> Clear all
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="lg:col-span-1">
            <span className="mb-1 block text-xs text-zinc-500">Area / keyword</span>
            <input
              value={q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="e.g. DHA"
              className={field}
            />
          </label>
          {selects.map((s) => (
            <label key={s.label}>
              <span className="mb-1 block text-xs text-zinc-500">{s.label}</span>
              <select value={s.value} onChange={(e) => s.onChange(e.target.value)} className={field}>
                {s.options.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-8">
        {loading && !data && <Spinner label="Finding homes…" />}
        {error && <ErrorBox message={error} />}
        {!error && data && (
          <>
            <p className="mb-5 text-sm text-zinc-400">{data.length} {data.length === 1 ? 'property' : 'properties'} found</p>
            {data.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-12 text-center">
                <p className="text-white">No properties match these filters.</p>
                <button onClick={() => setParams({}, { replace: true })} className="mt-4 rounded-xl bg-gold px-5 py-2.5 text-sm font-semibold text-ink">
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {data.map((p, i) => <PropertyCard key={p.id} property={p} index={i} />)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
