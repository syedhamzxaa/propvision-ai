import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { estimateOptions, estimatePrice, pkr, societyEstimate, societyEstimateOptions, type EstimateInput, type EstimateOptions, type EstimateResult, type SocietyEstimateInput, type SocietyEstimateOptions, type SocietyEstimateResult } from '../../lib/tools'
import { NumField, Panel, SelectField, Stat, SubmitButton, ToolError, ToolPage } from './shared'

export default function Estimate() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'society' | 'city'>(params.get('property') ? 'city' : 'society')
  return (
    <ToolPage title="Price estimator" sub="A machine-learning price model trained on our own data, with the AI explaining what drives the price."
      note={tab === 'society'
        ? 'Trained on the 152 Noor Vista units (fictional sample prices), checked on a held-out 20%. It reproduces the society’s pricing pattern; it is not a real valuation.'
        : 'Demo model on sample data: a regression trained on SYNTHETIC example homes across Pakistani cities. It is not a real valuation.'}>
      <div className="mb-6 inline-flex rounded-xl border border-line bg-panel p-1 text-sm">
        {([['society', 'Noor Vista unit'], ['city', 'Any city (sample model)']] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-4 py-2 transition ${tab === k ? 'bg-gold text-ink' : 'text-zinc-400 hover:text-white'}`}>{l}</button>
        ))}
      </div>
      {tab === 'society' ? <SocietyEstimator /> : <CityEstimator />}
    </ToolPage>
  )
}

const VIEWS = [{ value: 'hills', label: 'Margalla Hills' }, { value: 'lake', label: 'Central park and lake' }]

function SocietyEstimator() {
  const [opts, setOpts] = useState<SocietyEstimateOptions | null>(null)
  const [form, setForm] = useState<SocietyEstimateInput>({ building: 'crest', bedrooms: 2, area_sqft: 1300, floor: 8, view: 'hills' })
  const [res, setRes] = useState<SocietyEstimateResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const b = opts?.buildings.find((x) => x.id === form.building)
  const villa = b?.kind === 'villa'

  async function run(input: SocietyEstimateInput) {
    setBusy(true); setErr(null)
    try { setRes(await societyEstimate(input)) } catch (e) { setErr((e as Error).message); setRes(null) } finally { setBusy(false) }
  }
  useEffect(() => { societyEstimateOptions().then(setOpts).catch((e) => setErr((e as Error).message)) }, [])

  function pickBuilding(id: string) {
    const nb = opts?.buildings.find((x) => x.id === id)
    if (!nb) return
    const t = nb.unit_types[Math.min(1, nb.unit_types.length - 1)]
    setForm({ building: id, bedrooms: t.bedrooms, area_sqft: t.area_sqft, floor: nb.floors ? Math.min(form.floor ?? 1, nb.floors) : null, view: nb.kind === 'villa' ? null : (form.view ?? 'hills') })
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run(villa ? { ...form, floor: null, view: null } : form) }

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Panel>
        <form onSubmit={submit} className="space-y-4">
          <SelectField label="Building" value={form.building} onChange={pickBuilding} options={(opts?.buildings ?? []).map((x) => ({ value: x.id, label: x.name }))} />
          <SelectField label="Home type" value={`${form.bedrooms}|${form.area_sqft}`}
            onChange={(v) => { const [bd, sq] = v.split('|').map(Number); setForm((f) => ({ ...f, bedrooms: bd, area_sqft: sq })) }}
            options={(b?.unit_types ?? [{ bedrooms: form.bedrooms, area_sqft: form.area_sqft }]).map((t) => ({ value: `${t.bedrooms}|${t.area_sqft}`, label: `${t.bedrooms === 0 ? 'Studio' : `${t.bedrooms} bed`} · ${t.area_sqft.toLocaleString()} sqft` }))} />
          <NumField label="Covered area" suffix="sqft, edit to try other sizes" value={form.area_sqft} onChange={(v) => setForm((f) => ({ ...f, area_sqft: v }))} step={50} min={200} max={20000} />
          {!villa && (
            <div className="grid grid-cols-2 gap-3">
              <NumField label="Floor" suffix={`1–${b?.floors ?? '…'}`} value={form.floor ?? 1} onChange={(v) => setForm((f) => ({ ...f, floor: v }))} min={1} max={b?.floors ?? 40} />
              <SelectField label="View" value={form.view ?? 'hills'} onChange={(v) => setForm((f) => ({ ...f, view: v }))} options={VIEWS} />
            </div>
          )}
          <SubmitButton busy={busy}>Estimate price</SubmitButton>
        </form>
        <ToolError message={err} />
        {opts && (
          <div className="mt-6 grid grid-cols-3 gap-2">
            <Stat label="Units" value={`${opts.model.train_rows + opts.model.test_rows}`} hint={`${opts.model.train_rows} train · ${opts.model.test_rows} test`} />
            <Stat label="Test error" value={`±${opts.model.test_error_pct}%`} hint={`${opts.model.test_rows} held-out`} />
            <Stat label="Test R²" value={String(opts.model.test_r2)} hint="1.0 = perfect" />
          </div>
        )}
      </Panel>

      <div className="space-y-6">
        {!res && !busy && <Panel><p className="text-zinc-400">Pick a building and home type, then press “Estimate price”. The model was trained on every unit in the society.</p></Panel>}
        {res && (
          <>
            <Panel>
              <p className="text-sm text-zinc-400">Model estimate · {res.inputs.building}</p>
              <p className="mt-1 text-4xl font-semibold text-gold">{pkr(res.estimate_pkr)}</p>
              <p className="mt-1 text-sm text-zinc-400">Likely range {pkr(res.low_pkr)} – {pkr(res.high_pkr)} · {pkr(res.per_sqft_pkr)} per sqft</p>
              <RangeBar low={res.low_pkr} mid={res.estimate_pkr} high={res.high_pkr} />
              <div className="mt-5 rounded-xl border border-gold/20 bg-gold/5 p-4">
                <p className="text-xs font-semibold text-gold">{res.explained_by === 'offline' ? 'Explanation (offline template: live AI unavailable)' : `AI explanation by ${res.explained_by === 'claude' ? 'Claude' : res.explained_by === 'groq' ? 'Groq' : 'Gemini'}`}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-200">{res.explanation}</p>
              </div>
            </Panel>
            <Panel>
              <h2 className="font-semibold text-white">What moves the price</h2>
              <p className="mt-1 text-xs text-zinc-500">Learned from the 152 units: effect compared with an average Noor Vista home.</p>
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
            {res.comparables.length > 0 && (
              <Panel>
                <h2 className="font-semibold text-white">Closest real units</h2>
                <ul className="mt-3 divide-y divide-line text-sm">
                  {res.comparables.map((c) => (
                    <li key={c.id}><Link to={`/society/unit/${c.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-gold">
                      <span className="text-zinc-200">{c.name}<span className="ml-2 text-xs text-zinc-500">{c.area_sqft.toLocaleString()} sqft · {c.status}</span></span>
                      <span className="text-gold">{pkr(c.price_pkr)}</span>
                    </Link></li>
                  ))}
                </ul>
              </Panel>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function CityEstimator() {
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
