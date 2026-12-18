import { useEffect } from 'react'
import { useGLTF } from '@react-three/drei'
import type { Transform } from './config'

const DEG = Math.PI / 180

/** Renders a GLB mesh (scan or model). Loaded lazily, only when a tour uses source.kind = 'glb'. */
export default function GLBModel({ url, position, rotation, scale, onLoaded }: { url: string; onLoaded: () => void } & Transform) {
  const { scene } = useGLTF(url)
  useEffect(onLoaded, [onLoaded])
  return (
    <primitive
      object={scene}
      position={position ?? [0, 0, 0]}
      rotation={(rotation ?? [0, 0, 0]).map((d) => d * DEG) as [number, number, number]}
      scale={scale ?? 1}
    />
  )
}
