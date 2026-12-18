import { SAMPLE_3BED, type FloorPlan } from './floorplan'

/**
 * Pluggable tour sources.
 *  - procedural: the built-in SAMPLE apartment (fallback, no downloads)
 *  - glb:        a mesh (photogrammetry / LiDAR scan or modelled GLB)
 *  - splat:      a Gaussian splat (.ply / .spz / .splat / .ksplat) rendered with Spark
 *
 * A tour for a listing is defined by public/tours/<propertyId>.json (see public/tours/README.md).
 * Whatever the source, the floor plan supplies collision walls (invisible for scans),
 * room names, the spawn point and the minimap.
 */

export interface Credit {
  title: string
  author: string
  licence: string
  licenceUrl?: string
  sourceUrl: string
}

export interface Transform {
  position?: [number, number, number]
  /** Degrees, XYZ order. */
  rotation?: [number, number, number]
  scale?: number
}

export type TourSource =
  | { kind: 'procedural' }
  | ({ kind: 'glb'; url: string } & Transform)
  | ({ kind: 'splat'; url: string } & Transform)

export interface TourConfig {
  plan: FloorPlan
  source: TourSource
  /** Short label shown in the tour UI. */
  label: string
  credit?: Credit
}

export const DEFAULT_TOUR: TourConfig = {
  plan: SAMPLE_3BED,
  source: { kind: 'procedural' },
  label: 'Sample 3D layout — not a replica of any real property',
}

interface TourFile {
  label?: string
  credit?: Credit
  source: TourSource
  plan?: Partial<FloorPlan>
}

/** Loads public/tours/<id>.json if present; otherwise the procedural SAMPLE apartment. */
export async function loadTourConfig(propertyId: string): Promise<TourConfig> {
  try {
    const res = await fetch(`/tours/${encodeURIComponent(propertyId)}.json`)
    // The dev server answers unknown paths with index.html, so check the content type too.
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return DEFAULT_TOUR
    const file = (await res.json()) as TourFile
    if (!file.source || file.source.kind === 'procedural') return DEFAULT_TOUR
    return {
      source: file.source,
      label: file.label ?? 'Real 3D scan of a sample interior — not the listed property',
      credit: file.credit,
      // Scans have no modelled furniture; their collision comes from the plan's walls.
      plan: { ...SAMPLE_3BED, furniture: [], ...file.plan } as FloorPlan,
    }
  } catch {
    return DEFAULT_TOUR
  }
}
