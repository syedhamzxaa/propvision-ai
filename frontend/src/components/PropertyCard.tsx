import { motion } from 'framer-motion'
import { BedDouble, Bath, Box, MapPin, Maximize } from 'lucide-react'
import { Link } from 'react-router-dom'
import { capitalize, formatPKR, type Property } from '../lib/api'
import PropertyVisual from './PropertyVisual'
import { SampleBadge } from './ui'

export default function PropertyCard({ property, index = 0 }: { property: Property; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.4, delay: Math.min(index, 6) * 0.05 }}
    >
      <Link
        to={`/property/${property.id}`}
        className="group block overflow-hidden rounded-2xl border border-line bg-panel transition hover:-translate-y-1 hover:border-gold/50 hover:shadow-2xl hover:shadow-black/40"
      >
        <div className="relative">
          <PropertyVisual property={property} className="aspect-[16/10] transition duration-500 group-hover:scale-[1.03]" />
          <div className="absolute top-3 left-3 flex gap-2">
            <SampleBadge />
            {property.has_3d_tour && (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                <Box size={12} /> 3D Tour
              </span>
            )}
          </div>
          <span className="absolute right-3 bottom-3 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] text-zinc-200 backdrop-blur">
            {capitalize(property.type)}
          </span>
        </div>
        <div className="p-5">
          <p className="text-lg font-semibold text-gold">{formatPKR(property.price_pkr)}</p>
          <h3 className="mt-1 line-clamp-1 font-medium text-white">{property.name}</h3>
          <p className="mt-1 flex items-center gap-1 text-sm text-zinc-400">
            <MapPin size={14} /> {property.location}, {property.city}
          </p>
          <div className="mt-4 flex gap-4 border-t border-line pt-4 text-sm text-zinc-300">
            <span className="flex items-center gap-1.5"><BedDouble size={15} /> {property.bedrooms} Bed</span>
            <span className="flex items-center gap-1.5"><Bath size={15} /> {property.bathrooms} Bath</span>
            <span className="flex items-center gap-1.5"><Maximize size={15} /> {property.area_sqft.toLocaleString()} sqft</span>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}
