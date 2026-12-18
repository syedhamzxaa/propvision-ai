import { useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { fetchSociety } from '../lib/society'
import { useAsync } from '../lib/useAsync'

/** Quick finder for homes in Noor Vista: opens the Listings page with these filters. */
export default function SearchBar() {
  const navigate = useNavigate()
  const { data: society } = useAsync(() => fetchSociety(), [])
  const [building, setBuilding] = useState('')
  const [type, setType] = useState('')
  const [beds, setBeds] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const p = new URLSearchParams()
    if (building) p.set('building', building)
    if (type) p.set('type', type)
    if (beds) p.set('bedrooms', beds)
    p.set('status', 'available')
    navigate(`/listings?${p}`)
  }

  const select = 'min-w-0 flex-1 rounded-xl bg-transparent px-3 py-3 text-sm text-zinc-200 outline-none transition hover:bg-white/5 [&>option]:bg-panel'

  return (
    <form
      onSubmit={submit}
      className="flex w-full max-w-3xl flex-col gap-1 rounded-2xl border border-line bg-panel/85 p-2 shadow-2xl shadow-black/40 backdrop-blur sm:flex-row sm:items-center"
    >
      <select aria-label="Building" value={building} onChange={(e) => setBuilding(e.target.value)} className={`${select} sm:flex-[1.6]`}>
        <option value="">Any building</option>
        {society?.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <div className="flex gap-1 sm:contents">
        <select aria-label="Home type" value={type} onChange={(e) => setType(e.target.value)} className={`${select} sm:border-l sm:border-line sm:rounded-none`}>
          <option value="">Apartment or villa</option>
          <option value="apartment">Apartment</option>
          <option value="house">Villa</option>
        </select>
        <select aria-label="Bedrooms" value={beds} onChange={(e) => setBeds(e.target.value)} className={`${select} sm:border-l sm:border-line sm:rounded-none`}>
          <option value="">Any bedrooms</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} bed</option>)}
          <option value="5">5+ bed</option>
        </select>
      </div>
      <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-gold px-6 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6c487]">
        <Search size={16} /> Find a home
      </button>
    </form>
  )
}
