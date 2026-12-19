import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchUnits, type Unit } from '../../lib/society'
import { investCalc, investDefaults, pkr, type InvestInput, type InvestResult } from '../../lib/tools'
import { NumField, Panel, SelectField, Stat, ToolError, ToolPage } from './shared'

const DEFAULTS: InvestInput = {
  price: 42_000_000, monthly_rent: 160_000, down_payment_pct: 100, loan_rate_pct: 14, loan_years: 15,
  maintenance_pct: 1, vacancy_pct: 8, tax_and_fees_pct: 0.5, management_pct: 0, appreciation_pct: 7, hold_years: 5, closing_costs_pct: 3,
}

export default function Invest() {
  const [params, setParams] = useSearchParams()
  const pid = params.get('property')
  const [units, setUnits] = useState<(Unit & { building_name: string })[]>([])
  useEffect(() => { fetchUnits(new URLSearchParams('status=available')).then((u) => setUnits(u as (Unit & { building_name: string })[])).catch(() => {}) }, [])
  const [form, setForm] = useState<InvestInput>(DEFAULTS)
  const [name, setName] = useState<string | null>(null)
  const [res, setRes] = useState<InvestResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    if (!pid) { setName(null); return }
    investDefaults(pid).then((d) => { setName(d.name); setForm((f) => ({ ...f, price: d.price, monthly_rent: d.monthly_rent })) })
      .catch((e) => setErr((e as Error).message))
  }, [pid])

  // Recalculate as the inputs change (debounced).
  useEffect(() => {
    if (Object.values(form).some((v) => !Number.isFinite(v))) return
    const id = ++seq.current
    const t = window.setTimeout(() => {
      investCalc(form).then((r) => { if (id === seq.current) { setRes(r); setErr(null) } })
        .catch((e) => { if (id === seq.current) setErr((e as Error).message) })
    }, 250)
    return () => clearTimeout(t)
  }, [form])

  const set = (k: keyof InvestInput) => (v: number) => setForm((f) => ({ ...f, [k]: v }))
  const loan = form.down_payment_pct < 100

  return (
    <ToolPage title="Investment calculator" sub="Rental yield, yearly cash flow and return on investment, with every assumption shown and editable."
      note="Illustration only, not financial advice. Rent is a rough guess for the sample listing; change any number to match a real quote.">
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Panel>
          <div className="space-y-4">
            {units.length > 0 && (
              <SelectField label="Start from a Noor Vista home" value={pid ?? ''} onChange={(v) => setParams(v ? { property: v } : {}, { replace: true })}
                options={[{ value: '', label: 'Choose a home (fills price and rent)' }, ...units.map((u) => ({ value: u.id, label: `${u.floor ? `Residence ${u.floor}${u.unit}` : `Villa ${u.unit.slice(1)}`}, ${u.building_name} · ${u.bedrooms} bed · ${pkr(u.price_pkr)}` }))]} />
            )}
            {name && <p className="-mt-2 text-xs text-zinc-500">Price and estimated rent from <span className="text-zinc-300">{name}</span>. Edit any number.</p>}
            <NumField label="Purchase price" suffix="PKR" value={form.price} onChange={set('price')} step={100000} hint={Number.isFinite(form.price) ? pkr(form.price) : undefined} />
            <NumField label="Monthly rent" suffix="PKR" value={form.monthly_rent} onChange={set('monthly_rent')} step={5000} hint={Number.isFinite(form.monthly_rent) ? pkr(form.monthly_rent) : undefined} />
            <p className="pt-2 text-xs font-semibold tracking-widest text-zinc-500 uppercase">Financing</p>
            <div className="grid grid-cols-3 gap-3">
              <NumField label="Down" suffix="%" value={form.down_payment_pct} onChange={set('down_payment_pct')} min={0} max={100} />
              <NumField label="Rate" suffix="%" value={form.loan_rate_pct} onChange={set('loan_rate_pct')} step={0.5} />
              <NumField label="Years" value={form.loan_years} onChange={set('loan_years')} min={1} max={30} />
            </div>
            <p className="pt-2 text-xs font-semibold tracking-widest text-zinc-500 uppercase">Yearly costs</p>
            <div className="grid grid-cols-2 gap-3">
              <NumField label="Maintenance" suffix="% of price" value={form.maintenance_pct} onChange={set('maintenance_pct')} step={0.1} />
              <NumField label="Tax & fees" suffix="% of price" value={form.tax_and_fees_pct} onChange={set('tax_and_fees_pct')} step={0.1} />
              <NumField label="Vacancy" suffix="% of year" value={form.vacancy_pct} onChange={set('vacancy_pct')} />
              <NumField label="Management" suffix="% of rent" value={form.management_pct} onChange={set('management_pct')} />
            </div>
            <p className="pt-2 text-xs font-semibold tracking-widest text-zinc-500 uppercase">Outlook</p>
            <div className="grid grid-cols-3 gap-3">
              <NumField label="Growth" suffix="%/yr" value={form.appreciation_pct} onChange={set('appreciation_pct')} step={0.5} />
              <NumField label="Hold" suffix="yrs" value={form.hold_years} onChange={set('hold_years')} min={1} max={30} />
              <NumField label="Closing" suffix="%" value={form.closing_costs_pct} onChange={set('closing_costs_pct')} step={0.5} />
            </div>
          </div>
          <ToolError message={err} />
        </Panel>

        {res && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Gross rental yield" value={`${res.gross_yield_pct}%`} hint="yearly rent ÷ price" />
              <Stat label="Net yield" value={`${res.net_yield_pct}%`} hint="after vacancy and costs" tone={res.net_yield_pct > 0 ? 'good' : 'bad'} />
              <Stat label={`ROI over ${form.hold_years} yrs`} value={res.total_roi_pct === null ? '—' : `${res.total_roi_pct}%`}
                hint={res.annualised_roi_pct === null ? 'on cash invested' : `${res.annualised_roi_pct}% a year on cash invested`} tone={(res.total_roi_pct ?? 0) >= 0 ? 'good' : 'bad'} />
              <Stat label="Yearly cash flow" value={pkr(res.annual_cash_flow_pkr)} hint={loan ? 'after loan payments' : 'net operating income'} tone={res.annual_cash_flow_pkr >= 0 ? 'good' : 'bad'} />
              <Stat label="Cash invested" value={pkr(res.cash_invested_pkr)} hint="down payment + closing costs" />
              <Stat label="Cash-on-cash" value={res.cash_on_cash_pct === null ? '—' : `${res.cash_on_cash_pct}%`} hint="yearly cash flow ÷ cash invested" />
            </div>

            <Panel>
              <h2 className="font-semibold text-white">Year one, step by step</h2>
              <table className="mt-4 w-full text-sm">
                <tbody className="divide-y divide-line">
                  <Row label="Rent (12 months)" v={res.annual_rent_pkr} />
                  <Row label={`Less vacancy (${form.vacancy_pct}%)`} v={res.effective_rent_pkr - res.annual_rent_pkr} />
                  {Object.entries(res.expenses_pkr).map(([k, v]) => <Row key={k} label={`Less ${k.toLowerCase()}`} v={-v} />)}
                  <Row label="Net operating income" v={res.noi_pkr} bold />
                  {loan && <Row label={`Less loan payments (${pkr(res.monthly_loan_payment_pkr)}/month)`} v={-res.monthly_loan_payment_pkr * 12} />}
                  <Row label="Cash flow" v={res.annual_cash_flow_pkr} bold />
                </tbody>
              </table>
            </Panel>

            <Panel>
              <h2 className="font-semibold text-white">After {form.hold_years} years</h2>
              <table className="mt-4 w-full text-sm">
                <tbody className="divide-y divide-line">
                  <Row label={`Property value at ${form.appreciation_pct}% a year`} v={res.future_value_pkr} />
                  {loan && <Row label="Less loan still owed" v={-res.loan_balance_end_pkr} />}
                  <Row label="Less cash you put in" v={-res.cash_invested_pkr} />
                  <Row label={`Plus cash flow × ${form.hold_years} years`} v={res.annual_cash_flow_pkr * form.hold_years} />
                  <Row label="Total profit" v={res.total_profit_pkr} bold />
                </tbody>
              </table>
            </Panel>

            <Panel>
              <h2 className="font-semibold text-white">Assumptions</h2>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-400">{res.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
            </Panel>
          </div>
        )}
      </div>
    </ToolPage>
  )
}

function Row({ label, v, bold }: { label: string; v: number; bold?: boolean }) {
  return (
    <tr className={bold ? 'font-semibold text-white' : 'text-zinc-300'}>
      <td className="py-2">{label}</td>
      <td className={`py-2 text-right ${v < 0 ? 'text-red-300' : ''}`}>{pkr(v)}</td>
    </tr>
  )
}
