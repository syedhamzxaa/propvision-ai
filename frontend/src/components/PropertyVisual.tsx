import type { Property } from '../lib/api'
import { AI_LABEL, visualsFor } from '../lib/visuals'

const PALETTES = [
  ['#1e293b', '#0f172a', '#d9b26f'],
  ['#1f2937', '#111827', '#7dd3fc'],
  ['#292524', '#1c1917', '#fbbf24'],
  ['#1e1b4b', '#0f0d24', '#a5b4fc'],
  ['#134e4a', '#042f2e', '#5eead4'],
  ['#3f3f46', '#18181b', '#f5d0a9'],
]

function hash(s: string) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

/** Cover image: the AI-generated building visualisation, else a real area photo, else an illustration. */
export default function PropertyVisual({ property, className = '', imgClassName = '' }: { property: Property; className?: string; imgClassName?: string }) {
  const visual = visualsFor(property.id)
  if (visual) {
    return (
      <div className={`relative overflow-hidden bg-black ${className}`}>
        <img src={visual.building} alt={`${property.name} — ${AI_LABEL}`} loading="lazy" className={`h-full w-full object-cover object-[50%_35%] ${imgClassName}`} />
        <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[10px] tracking-wide text-zinc-300 backdrop-blur">
          {AI_LABEL}
        </span>
      </div>
    )
  }
  const photo = property.area_photo
  if (photo) {
    return (
      <div className={`relative overflow-hidden bg-panel ${className}`}>
        <img src={photo.src} alt={photo.caption} loading="lazy" className="h-full w-full object-cover" />
        <span className="absolute bottom-3 left-3 max-w-[70%] truncate rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] text-zinc-200 backdrop-blur" title={photo.caption}>
          {photo.kind === 'building' ? 'Representative photo' : 'Area photo'} · {photo.caption.split(' — ')[0]}
        </span>
      </div>
    )
  }
  const h = hash(property.id)
  const [from, to, accent] = PALETTES[h % PALETTES.length]
  const isHouse = property.type.toLowerCase() === 'house'
  const floors = isHouse ? 2 : 6 + (h % 8)
  const cols = isHouse ? 4 : 4 + (h % 3)

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{ background: `linear-gradient(160deg, ${from}, ${to})` }}
      aria-hidden
    >
      <svg viewBox="0 0 400 260" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id={`glow-${property.id}`} cx="70%" cy="15%" r="60%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="260" fill={`url(#glow-${property.id})`} />
        {/* skyline */}
        {[30, 90, 300, 345].map((x, i) => (
          <rect key={x} x={x} y={130 + ((h >> i) % 50)} width={40} height={140} fill="#ffffff" opacity="0.04" />
        ))}
        {isHouse ? (
          <g transform="translate(110 95)">
            <polygon points="0,60 90,8 180,60" fill={accent} opacity="0.85" />
            <rect x="12" y="60" width="156" height="105" fill="#ffffff" opacity="0.1" stroke={accent} strokeOpacity="0.5" />
            {Array.from({ length: floors * cols }).map((_, i) => (
              <rect key={i} x={26 + (i % cols) * 36} y={74 + Math.floor(i / cols) * 44} width="22" height="26"
                fill={accent} opacity={(h >> i) & 1 ? 0.75 : 0.2} rx="2" />
            ))}
          </g>
        ) : (
          <g transform={`translate(${150 - cols * 4} ${255 - floors * 22})`}>
            <rect x="0" y="0" width={cols * 22 + 14} height={floors * 22 + 10} fill="#ffffff" opacity="0.09"
              stroke={accent} strokeOpacity="0.5" />
            {Array.from({ length: floors * cols }).map((_, i) => (
              <rect key={i} x={10 + (i % cols) * 22} y={10 + Math.floor(i / cols) * 22} width="12" height="14"
                fill={accent} opacity={(h >> (i % 24)) & 1 ? 0.8 : 0.18} rx="1.5" />
            ))}
          </g>
        )}
        <rect y="252" width="400" height="8" fill="#000" opacity="0.35" />
      </svg>
    </div>
  )
}
