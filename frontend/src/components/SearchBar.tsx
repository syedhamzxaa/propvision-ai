import { useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

export default function SearchBar() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [city, setCity] = useState('')
  const [type, setType] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const p = new URLSearchParams()
    if (q.trim()) p.set('q', q.trim())
    if (city) p.set('city', city)
    if (type) p.set('type', type)
    navigate(`/listings${p.toString() ? `?${p}` : ''}`)
  }

  const select = 'bg-transparent text-sm text-zinc-200 outline-none [&>option]:bg-panel'

  return (
    <form
      onSubmit={submit}
      className="flex w-full max-w-3xl flex-col gap-2 rounded-2xl border border-line bg-panel/80 p-2 shadow-2xl shadow-black/40 backdrop-blur sm:flex-row sm:items-center"
    >
      <label className="flex flex-1 items-center gap-3 px-3 py-2">
        <Search size={18} className="text-zinc-500" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search area, e.g. DHA, Gulberg, Blue Area"
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-zinc-500"
        />
      </label>
      <div className="flex gap-2 px-3 sm:border-l sm:border-line">
        <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={select}>
          <option value="">Any city</option>
          <option>Islamabad</option>
          <option>Lahore</option>
          <option>Peshawar</option>
        </select>
        <select aria-label="Property type" value={type} onChange={(e) => setType(e.target.value)} className={select}>
          <option value="">Any type</option>
          <option value="apartment">Apartment</option>
          <option value="house">House</option>
        </select>
      </div>
      <button className="rounded-xl bg-gold px-6 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6c487]">
        Search
      </button>
    </form>
  )
}
