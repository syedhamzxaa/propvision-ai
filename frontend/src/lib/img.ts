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

/**
 * Tile classes for the photo galleries (2 columns on phones, 3 from sm, the first photo big):
 * the last photo stretches across any empty cells, so a row never ends with a hole.
 */
export function galleryTile(i: number, n: number) {
  if (i === 0) return 'col-span-2 aspect-[16/9] sm:row-span-2 sm:aspect-auto'
  if (i !== n - 1) return 'aspect-[4/3]'
  const phone = (n - 1) % 2 === 1 ? 'col-span-2 aspect-[16/9]' : 'aspect-[4/3]'
  const rest = n > 3 ? (n - 3) % 3 : 0
  const wide = rest === 1 ? 'sm:col-span-3 sm:aspect-[3/1]' : rest === 2 ? 'sm:col-span-2 sm:aspect-auto' : 'sm:col-span-1 sm:aspect-[4/3]'
  return `${phone} ${wide}`
}
