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

export interface PanoHotspot {
  /** Target panorama id. */
  to: string
  /** Direction of the hotspot in this panorama, degrees (0 = image centre, positive = right). */
  yaw: number
  /** Degrees below the horizon (floor hotspots ~ -25). */
  pitch?: number
}

export interface PanoNode {
  id: string
  name: string
  /** Equirectangular image URL (2:1), or 'dev:<label>' for a generated test panorama. */
  image: string
  credit?: Credit
  /** Initial view direction when arriving, degrees. */
  yaw?: number
  /** Room size around the capture point (metres) for WASD walking; sensible defaults apply. */
  room?: { width?: number; depth?: number; height?: number; eye?: number; walk?: number }
  hotspots: PanoHotspot[]
}

/** Room-to-room tour made of real 360° photos (Matterport-style). */
export interface PhotoTour {
  label: string
  start: string
  nodes: PanoNode[]
}

export interface TourConfig {
  plan: FloorPlan
  source: TourSource
  /** Short label shown in the tour UI. */
  label: string
  credit?: Credit
  /** When present, the tour opens in 360° photo mode with the walkable model as a toggle. */
  photoTour?: PhotoTour
}

export const DEFAULT_TOUR: TourConfig = {
  plan: SAMPLE_3BED,
  source: { kind: 'procedural' },
  label: 'Sample 3D layout — not a replica of any real property',
}

interface TourFile {
  label?: string
  credit?: Credit
  source?: TourSource
  plan?: Partial<FloorPlan>
  photoTour?: PhotoTour
}

/** Loads public/tours/<id>.json if present; otherwise the procedural SAMPLE apartment. */
export async function loadTourConfig(propertyId: string): Promise<TourConfig> {
  try {
    const res = await fetch(`/tours/${encodeURIComponent(propertyId)}.json`)
    // The dev server answers unknown paths with index.html, so check the content type too.
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return DEFAULT_TOUR
    const file = (await res.json()) as TourFile
    const photoTour = file.photoTour?.nodes?.length ? file.photoTour : undefined
    if (!file.source || file.source.kind === 'procedural') return { ...DEFAULT_TOUR, photoTour }
    return {
      photoTour,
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
