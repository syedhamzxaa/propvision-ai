/**
 * Responsive image attributes for the generated photos. scripts/make_webp.py writes
 * <name>-640.webp and <name>-1280.webp next to every interior and building close-up jpg
 * (and every building angle under /generated/buildings/<id>/); other images get no srcset and load as they are.
 */
const HAS_WEBP = /^\/generated\/(interiors\/[^/]+\/[^/]+|society\/closeups\/[^/]+|buildings\/[^/]+\/[^/]+)\.jpg$/

export function imgSet(src: string, sizes = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 90vw') {
  if (!HAS_WEBP.test(src) || src.endsWith('-bg.jpg')) return { src }
  const base = src.slice(0, -4)
  return { src, srcSet: `${base}-640.webp 640w, ${base}-1280.webp 1280w`, sizes }
}
