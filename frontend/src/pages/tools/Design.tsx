import { imgSet } from '../../lib/img'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Eye, ImageUp } from 'lucide-react'
import { designIdeas, pkr, type DesignResult } from '../../lib/tools'
import { NumField, Panel, SelectField, SubmitButton, TextField, ToolError, ToolPage } from './shared'

const SAMPLES = [
  // rooms from Noor Vista's own interiors, so the designer starts from homes on this site
  { src: '/generated/interiors/crest/living.jpg', label: 'Living room', room: 'living room', sqft: 320 },
  { src: '/generated/interiors/garden-east/majlis.jpg', label: 'Drawing room', room: 'drawing room', sqft: 240 },
  { src: '/generated/interiors/garden-east/bedroom.jpg', label: 'Bedroom', room: 'bedroom', sqft: 200 },
  { src: '/generated/interiors/hillview/kitchen.jpg', label: 'Kitchen', room: 'kitchen', sqft: 140 },
]
const STYLES = ['modern', 'traditional pakistani', 'minimal', 'scandinavian', 'luxury']

export default function Design() {
  const [photo, setPhoto] = useState(SAMPLES[0].src)
  const [uploaded, setUploaded] = useState<string | null>(null)
  const [room, setRoom] = useState(SAMPLES[0].room)
  const [sqft, setSqft] = useState(SAMPLES[0].sqft)
  const [style, setStyle] = useState('modern')
  const [prompt, setPrompt] = useState('')
  const [res, setRes] = useState<DesignResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Free the uploaded photo's object URL when it is replaced or the page closes.
  useEffect(() => () => { if (uploaded) URL.revokeObjectURL(uploaded) }, [uploaded])

  function onFile(f: File | undefined) {
    if (!f) return
    if (!f.type.startsWith('image/')) { setErr('Please choose an image file'); return }
    if (f.size > 15 * 1024 * 1024) { setErr('That image is larger than 15 MB'); return }
    const url = URL.createObjectURL(f)
    setUploaded(url); setPhoto(url); setErr(null); setRes(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      const image = photo === uploaded && uploaded ? { image_data: await shrink(uploaded) } : { image_path: photo }
      setRes(await designIdeas({ style, room, prompt, room_sqft: Number.isFinite(sqft) ? sqft : 200, ...image }))
    }
    catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <ToolPage title="AI interior designer" sub="Choose a room photo and a style. Get a design plan, a colour palette and a rough budget in PKR."
      note="The AI looks at the actual room photo (Gemini vision) and plans changes to what it sees. No image is generated: the ‘after’ side only tints your photo with the palette to show the mood. An uploaded photo is sent to the AI model for analysis and not stored. Without an AI key it runs in demo mode with design rules.">
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Panel>
          <form onSubmit={submit} className="space-y-4">
            <p className="text-xs text-zinc-400">Room photo</p>
            <div className="grid grid-cols-4 gap-2">
              {SAMPLES.map((s) => (
                <button key={s.src} type="button" title={s.label}
                  onClick={() => { setPhoto(s.src); setRoom(s.room); setSqft(s.sqft); setRes(null) }}
                  className={`overflow-hidden rounded-lg border-2 ${photo === s.src ? 'border-gold' : 'border-transparent opacity-70 hover:opacity-100'}`}>
                  <img {...imgSet(s.src, '96px')} alt={s.label} loading="lazy" className="aspect-square w-full object-cover" />
                </button>
              ))}
            </div>
            <button type="button" onClick={() => fileRef.current?.click()}
              className={`flex w-full items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-2.5 text-sm ${photo === uploaded ? 'border-gold text-gold' : 'border-line text-zinc-400 hover:text-white'}`}>
              <ImageUp size={16} /> {uploaded ? 'Choose another photo' : 'Upload your own room photo'}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Room" value={room} onChange={setRoom} />
              <NumField label="Size" suffix="sqft" value={sqft} onChange={setSqft} min={40} max={3000} step={10} />
            </div>
            <SelectField label="Style" value={style} onChange={setStyle} options={STYLES.map((s) => ({ value: s, label: s.replace(/\b\w/g, (c) => c.toUpperCase()) }))} />
            <TextField label="Your wishes (optional)" value={prompt} onChange={setPrompt} placeholder="e.g. more seating for guests, warm light" />
            <SubmitButton busy={busy}>Design my room</SubmitButton>
          </form>
          <ToolError message={err} />
        </Panel>

        <div className="space-y-6">
          <Panel className="p-3">
            <BeforeAfter src={photo} palette={res?.palette ?? null} />
            <p className="mt-2 px-1 text-xs text-zinc-500">
              {res ? 'Drag the handle. Left: your photo. Right: colour-mood preview of the palette — not an AI-generated image.' : 'Press “Design my room” to see the colour-mood preview.'}
              {photo.startsWith('/generated/') && ' Sample photo: an AI-generated Noor Vista interior.'}
            </p>
          </Panel>
          {res && (
            <>
              <Panel>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-white capitalize">{res.style} {room}</h2>
                  <span className="text-xs text-zinc-500">{res.source === 'rules' ? 'Offline design rules (live AI unavailable)' : `${res.used_photo ? 'Read from your photo by' : 'Ideas by'} ${res.source === 'claude' ? 'Claude' : res.source === 'groq' ? 'Groq' : 'Gemini'}`}</span>
                </div>
                {res.seen && (
                  <div className="mt-4 rounded-xl border border-gold/20 bg-gold/5 p-3 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-gold"><Eye size={13} /> What the AI sees in this photo</p>
                    <p className="mt-1 text-zinc-200">{res.seen}</p>
                    {res.keep.length > 0 && <p className="mt-1 text-xs text-zinc-400">Worth keeping: {res.keep.join(', ')}</p>}
                  </div>
                )}
                <div className="mt-4 flex gap-2">
                  {res.palette.map((c) => (
                    <div key={c} className="flex-1">
                      <div className="h-12 rounded-lg border border-white/10" style={{ background: c }} />
                      <p className="mt-1 text-center font-mono text-[10px] text-zinc-500">{c}</p>
                    </div>
                  ))}
                </div>
                <ul className="mt-5 space-y-2 text-sm text-zinc-300">
                  {res.ideas.map((i) => <li key={i} className="flex gap-2"><span className="text-gold">•</span>{i}</li>)}
                </ul>
              </Panel>
              <Panel>
                <p className="text-sm text-zinc-400">Rough budget for about {sqft} sqft</p>
                <p className="mt-1 text-2xl font-semibold text-gold">{pkr(res.budget_pkr.low)} – {pkr(res.budget_pkr.high)}</p>
                <p className="mt-1 text-xs text-zinc-500">Furniture, paint, lighting and décor; a simple per-sqft rule of thumb, not a quote.</p>
              </Panel>
            </>
          )}
        </div>
      </div>
    </ToolPage>
  )
}

function BeforeAfter({ src, palette }: { src: string; palette: string[] | null }) {
  const [pos, setPos] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (r) setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)))
  }
  const tint = palette ? `linear-gradient(135deg, ${palette[0]}cc, ${palette[2]}99 55%, ${palette[3]}cc)` : 'none'
  return (
    <div ref={box} className="relative aspect-[3/2] w-full touch-none overflow-hidden rounded-xl bg-ink select-none"
      onPointerDown={(e) => { if (!palette) return; drag.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); move(e.clientX) }}
      onPointerMove={(e) => drag.current && move(e.clientX)}
      onPointerUp={() => { drag.current = false }}>
      <img src={src} alt="Room before" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      {palette && (
        <>
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
            <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'saturate(0.55) contrast(1.05)' }} draggable={false} />
            <div className="absolute inset-0 mix-blend-color" style={{ background: tint }} />
            <div className="absolute inset-0 mix-blend-soft-light" style={{ background: palette[1], opacity: 0.35 }} />
          </div>
          <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow" style={{ left: `${pos}%` }}>
            <span className="absolute top-1/2 left-1/2 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-white text-xs font-bold text-ink shadow">⇆</span>
          </div>
          <span className="absolute top-3 left-3 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white">Before</span>
          <span className="absolute top-3 right-3 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white">Palette preview</span>
        </>
      )}
    </div>
  )
}

/** Downscale an uploaded photo to a JPEG data URL (max 1280 px) before sending it to the AI. */
async function shrink(url: string): Promise<string> {
  const img = new Image()
  img.src = url
  await img.decode()
  const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}
