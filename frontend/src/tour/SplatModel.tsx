import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { constructGrid, SparkRenderer, SplatMesh } from '@sparkjsdev/spark'
import type { Transform } from './config'

const DEG = Math.PI / 180

/**
 * Gaussian splat renderer (Spark, MIT). Supports .ply, .spz, .splat and .ksplat.
 * Loaded lazily, only when a tour uses source.kind = 'splat'.
 * The special url 'dev:grid' builds a procedural test splat (development only, no download).
 */
export default function SplatModel({ url, position, rotation, scale, onLoaded, onError }: {
  url: string
  onLoaded: () => void
  onError: (message: string) => void
} & Transform) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)

  useEffect(() => {
    const spark = new SparkRenderer({ renderer: gl })
    scene.add(spark)
    const mesh =
      url === 'dev:grid'
        ? new SplatMesh({
            constructSplats: (splats) =>
              constructGrid({
                splats,
                extents: new THREE.Box3(new THREE.Vector3(0.2, 0, 0.2), new THREE.Vector3(13.8, 2.6, 9.8)),
                stepSize: 0.35,
                pointRadius: 0.03,
                color: (c, p) => c.setRGB(p.x / 14, p.y / 2.7, p.z / 10),
              }),
          })
        : new SplatMesh({ url })
    if (position) mesh.position.set(...position)
    if (rotation) mesh.rotation.set(rotation[0] * DEG, rotation[1] * DEG, rotation[2] * DEG)
    if (scale) mesh.scale.setScalar(scale)
    scene.add(mesh)
    let alive = true
    mesh.initialized
      .then(() => alive && onLoaded())
      .catch((e: unknown) => alive && onError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
      scene.remove(mesh)
      scene.remove(spark)
      mesh.dispose()
    }
  }, [gl, scene, url, position, rotation, scale, onLoaded, onError])

  return null
}
