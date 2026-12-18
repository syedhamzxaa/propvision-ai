import { motion } from 'framer-motion'
import { ArrowUpRight, BedDouble, Bath, Box, MapPin, Maximize } from 'lucide-react'
import { Link } from 'react-router-dom'
import { capitalize, formatPKR, type Property } from '../lib/api'
import PropertyVisual from './PropertyVisual'
import { SampleBadge } from './ui'

export default function PropertyCard({ property, index = 0 }: { property: Property; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.7, delay: Math.min(index, 6) * 0.07, ease: [0.22, 1, 0.36, 1] }}
    >
      <Link
        to={`/property/${property.id}`}
        className="group relative block overflow-hidden rounded-2xl border border-white/5 bg-black ring-gold/0 transition duration-500 hover:border-gold/40 hover:shadow-[0_30px_80px_-30px_rgba(217,178,111,0.35)]"
      >
        <PropertyVisual
          property={property}
          className="aspect-[4/5] [&>span]:hidden"
          imgClassName="transition duration-[1.6s] ease-out group-hover:scale-[1.07]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
        <div className="absolute top-4 left-4 flex gap-2">
          <SampleBadge />
          {property.has_3d_tour && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur">
              <Box size={12} /> 360° Tour
            </span>
          )}
        </div>
        <span className="absolute top-4 right-4 grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-black/40 text-white opacity-0 backdrop-blur transition duration-500 group-hover:opacity-100 group-hover:border-gold group-hover:text-gold">
          <ArrowUpRight size={16} />
        </span>

        <div className="absolute inset-x-0 bottom-0 p-6">
          <p className="text-[10px] font-semibold tracking-[0.3em] text-gold uppercase">
            {capitalize(property.type)} · {property.city}
          </p>
          <h3 className="font-display mt-1.5 line-clamp-1 text-2xl leading-tight text-white">{property.name}</h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-zinc-400">
            <MapPin size={12} /> {property.location}
          </p>
          <div className="mt-4 flex items-end justify-between gap-3 border-t border-white/10 pt-4">
            <div className="flex gap-3 text-xs text-zinc-300">
              <span className="flex items-center gap-1"><BedDouble size={14} /> {property.bedrooms}</span>
              <span className="flex items-center gap-1"><Bath size={14} /> {property.bathrooms}</span>
              <span className="flex items-center gap-1 whitespace-nowrap"><Maximize size={14} /> {property.area_sqft.toLocaleString()} sqft</span>
            </div>
            <p className="shrink-0 font-semibold text-gold">{formatPKR(property.price_pkr)}</p>
          </div>
          <p className="mt-3 text-[10px] text-zinc-500">AI-generated visualisation · sample listing</p>
        </div>
      </Link>
    </motion.div>
  )
}
