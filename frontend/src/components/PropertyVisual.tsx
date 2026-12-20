import type { Property } from '../lib/api'
import { AI_LABEL, visualsFor } from '../lib/visuals'

/** Cover image: the listing's AI-generated building visualisation (the society aerial as a fallback). */
export default function PropertyVisual({ property, className = '', imgClassName = '' }: { property: Property; className?: string; imgClassName?: string }) {
  const src = visualsFor(property.id)?.building ?? '/generated/society/aerial-1600.webp'
  return (
    <div className={`dark-scope relative overflow-hidden bg-black ${className}`}>
      <img src={src} alt={`${property.name} — ${AI_LABEL}`} loading="lazy" decoding="async" className={`h-full w-full object-cover object-[50%_35%] ${imgClassName}`} />
      <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] tracking-wide text-zinc-300 backdrop-blur">
        {AI_LABEL}
      </span>
    </div>
  )
}
