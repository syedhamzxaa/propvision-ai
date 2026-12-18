import { motion } from 'framer-motion'
import { ArrowLeft, Box } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { ButtonLink, SampleBadge, Spinner } from '../components/ui'
import { fetchProperty } from '../lib/api'
import { useAsync } from '../lib/useAsync'

export default function Tour() {
  const { id = '' } = useParams()
  const { data: p, loading } = useAsync(() => fetchProperty(id), [id])

  if (loading) return <Spinner label="Preparing tour…" />

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center px-5 py-24 text-center">
      <motion.span
        animate={{ rotate: [0, 8, -8, 0] }}
        transition={{ duration: 4, repeat: Infinity }}
        className="grid h-20 w-20 place-items-center rounded-2xl border border-gold/40 bg-gold/10 text-gold"
      >
        <Box size={36} />
      </motion.span>
      {p && <SampleBadge className="mt-8" />}
      <h1 className="mt-4 text-3xl font-semibold text-white sm:text-4xl">
        3D tour{p ? ` — ${p.name}` : ''}
      </h1>
      <p className="mt-4 max-w-xl text-zinc-400">
        The interactive 3D walkthrough is coming in the next build phase. You will be able to rotate, zoom and move
        room by room right here in your browser.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {p ? (
          <ButtonLink to={`/property/${p.id}`}><ArrowLeft size={16} /> Back to property</ButtonLink>
        ) : (
          <ButtonLink to="/listings"><ArrowLeft size={16} /> Back to listings</ButtonLink>
        )}
        <ButtonLink to="/listings" variant="ghost">Browse all listings</ButtonLink>
      </div>
    </div>
  )
}
