import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { estimateOptions, estimatePrice, pkr, type EstimateInput, type EstimateOptions, type EstimateResult } from '../../lib/tools'
import { NumField, Panel, SelectField, Stat, SubmitButton, ToolError, ToolPage } from './shared'

export default function Estimate() {
  const [params] = useSearchParams()
  const pid = params.get('property')
  const [opts, setOpts] = useState<EstimateOptions | null>(null)
  const [form, setForm] = useState<EstimateInput>({ locality: 'DHA, Lahore', type: 'house', area_sqft: 2250, bedrooms: 4, bathrooms: 4, age_years: 5, parking: true })
  const [res, setRes] = useState<EstimateResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const listing = pid && opts ? opts.prefill[pid] : null

  async function run(input: EstimateInput) {
    setBusy(true); setErr(null)
    try { setRes(await estimatePrice(input)) } catch (e) { setErr((e as Error).message); setRes(null) } finally { setBusy(false) }
  }

  useEffect(() => {
    estimateOptions().then((o) => {
      setOpts(o)
      const pre = pid ? o.prefill[pid] : null
      if (pre?.locality) {
        const f: EstimateInput = { locality: pre.locality, type: pre.type as 'apartment' | 'house', area_sqft: pre.area_sqft, bedrooms: pre.bedrooms, bathrooms: pre.bathrooms, age_years: 5, parking: true }
        setForm(f); void run(f)
      }
    }).catch((e) => setErr((e as Error).message))
  }, [pid])

  const set = <K extends keyof EstimateInput>(k: K, v: EstimateInput[K]) => setForm((f) => ({ ...f, [k]: v }))
  const submit = (e: FormEvent) => { e.preventDefault(); void run(form) }
  const diff = listing && res ? (listing.price_pkr - res.estimate_pkr) / res.estimate_pkr : null

  return (
    <ToolPage title="Price estimator" sub="Estimate a fair asking price from location, size, rooms and age."
      note={`Demo model on sample data: a regression trained on ${opts?.model.training_rows ?? '…'} SYNTHETIC example homes (test error ±${opts?.model.test_error_pct ?? '…'}%). It is not a real valuation.`}>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Panel>
          {listing && <p className="mb-4 text-sm text-zinc-400">Prefilled from <span className="text-white">{listing.name}</span></p>}
          <form onSubmit={submit} className="space-y-4">
            <SelectField label="Area" value={form.locality} onChange={(v) => set('locality', v)} options={(opts?.localities ?? [form.locality]).map((l) => ({ value: l, label: l }))} />
            <SelectField label="Type" value={form.type} onChange={(v) => set('type', v as 'apartment' | 'house')} options={[{ value: 'apartment', label: 'Apartment' }, { value: 'house', label: 'House' }]} />
            <NumField label="Covered area" suffix="sqft" value={form.area_sqft} onChange={(v) => set('area_sqft', v)} step={50} min={200} max={20000} />
            <div className="grid grid-cols-3 gap-3">
              <NumField label="Beds" value={form.bedrooms} onChange={(v) => set('bedrooms', v)} min={0} max={12} />
              <NumField label="Baths" value={form.bathrooms} onChange={(v) => set('bathrooms', v)} min={1} max={12} />
              <NumField label="Age" suffix="yrs" value={form.age_years} onChange={(v) => set('age_years', v)} min={0} max={80} />
            </div>
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={form.parking} onChange={(e) => set('parking', e.target.checked)} className="accent-[#d4af6a]" /> Dedicated parking
            </label>
            <SubmitButton busy={busy}>Estimate price</SubmitButton>
          </form>
          <ToolError message={err} />
        </Panel>

        <div className="space-y-6">
          {!res && !busy && <Panel><p className="text-zinc-400">Fill in the details and press “Estimate price”.</p></Panel>}
          {res && (
            <>
              <Panel>
                <p className="text-sm text-zinc-400">Estimated price</p>
                <p className="mt-1 text-4xl font-semibold text-gold">{pkr(res.estimate_pkr)}</p>
                <p className="mt-1 text-sm text-zinc-400">Likely range {pkr(res.low_pkr)} – {pkr(res.high_pkr)} · {pkr(res.per_sqft_pkr)} per sqft</p>
                <RangeBar low={res.low_pkr} mid={res.estimate_pkr} high={res.high_pkr} listed={listing?.price_pkr} />
                {diff !== null && listing && (
                  <p className="mt-4 text-sm text-zinc-300">
                    The sample listing asks {pkr(listing.price_pkr)}, which is{' '}
                    <span className={Math.abs(diff) < 0.1 ? 'text-emerald-300' : 'text-amber-300'}>
                      {Math.abs(diff) < 0.02 ? 'about the same as' : `${Math.abs(diff * 100).toFixed(0)}% ${diff > 0 ? 'above' : 'below'}`}
                    </span>{' '}the model's estimate.
                  </p>
                )}
                <p className="mt-4 text-sm leading-relaxed text-zinc-300">{res.explanation}</p>
              </Panel>
              <Panel>
                <h2 className="font-semibold text-white">What moves the price</h2>
                <p className="mt-1 text-xs text-zinc-500">Compared with an average home in the sample data.</p>
                <ul className="mt-4 space-y-3">
                  {res.factors.map((f) => (
                    <li key={f.factor}>
                      <div className="flex justify-between text-sm"><span className="text-zinc-300">{f.factor}</span>
                        <span className={f.effect_pct >= 0 ? 'text-emerald-300' : 'text-red-300'}>{f.effect_pct > 0 ? '+' : ''}{f.effect_pct}%</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-white/5">
                        <div className={`h-1.5 rounded-full ${f.effect_pct >= 0 ? 'bg-emerald-400/70' : 'bg-red-400/70'}`} style={{ width: `${Math.min(100, Math.abs(f.effect_pct))}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
              <div className="grid gap-3 sm:grid-cols-3">
                <Stat label="Model" value="Linear regression" hint="on log(price), pure Python" />
                <Stat label="Training homes" value={String(res.model.training_rows)} hint="synthetic sample data" />
                <Stat label="Test error" value={`±${res.model.test_error_pct}%`} hint="mean, on held-out 20%" />
              </div>
            </>
          )}
        </div>
      </div>
    </ToolPage>
  )
}

function RangeBar({ low, mid, high, listed }: { low: number; mid: number; high: number; listed?: number }) {
  const lo = Math.min(low, listed ?? low) * 0.95
  const hi = Math.max(high, listed ?? high) * 1.05
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`
  return (
    <div className="relative mt-6 h-8">
      <div className="absolute top-3 h-2 w-full rounded-full bg-white/5" />
      <div className="absolute top-3 h-2 rounded-full bg-gold/30" style={{ left: x(low), width: `calc(${x(high)} - ${x(low)})` }} />
      <div className="absolute top-1.5 h-5 w-1 -translate-x-1/2 rounded bg-gold" style={{ left: x(mid) }} title="Estimate" />
      {listed !== undefined && (
        <div className="absolute top-0 -translate-x-1/2 text-[10px] text-sky-300" style={{ left: x(listed) }}>
          <div className="mx-auto h-8 w-0.5 bg-sky-300" /><span className="absolute top-8 -translate-x-1/2 whitespace-nowrap">listed</span>
        </div>
      )}
    </div>
  )
}
