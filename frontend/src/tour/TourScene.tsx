import { lazy, Suspense, useEffect, type RefObject } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import Apartment from './Apartment'
import type { TourConfig } from './config'
import type { AABB, WallBuild } from './geometry'
import Player, { type PlayerState } from './Player'

// Heavy loaders are split out and fetched only when a tour needs them.
const GLBModel = lazy(() => import('./GLBModel'))
const SplatModel = lazy(() => import('./SplatModel'))

interface Props {
  config: TourConfig
  walls: WallBuild
  colliders: AABB[]
  active: boolean
  state: RefObject<PlayerState>
  onRoom: (name: string) => void
  onCanvas: (canvas: HTMLCanvasElement) => void
  onLoaded: () => void
  onError: (message: string) => void
}

function Loaded({ onLoaded }: { onLoaded: () => void }) {
  useEffect(onLoaded, [onLoaded])
  return null
}

/** Renders whichever source the tour config names. Controls and collision are source-independent. */
function Source({ config, walls, onLoaded, onError }: Pick<Props, 'config' | 'walls' | 'onLoaded' | 'onError'>) {
  const s = config.source
  if (s.kind === 'glb') return <GLBModel {...s} onLoaded={onLoaded} />
  if (s.kind === 'splat') return <SplatModel {...s} onLoaded={onLoaded} onError={onError} />
  return (
    <>
      {/* Soft "baked-look" fill: sky/ground hemisphere + ambient + daylight; no shadows */}
      <hemisphereLight args={['#fff7ea', '#8a7f72', 1.1]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[-6, 8, -4]} intensity={0.6} color="#fff3df" />
      <Apartment plan={config.plan} walls={walls} />
      <Loaded onLoaded={onLoaded} />
    </>
  )
}

export default function TourScene({ config, walls, colliders, active, state, onRoom, onCanvas, onLoaded, onError }: Props) {
  const isScan = config.source.kind !== 'procedural'
  return (
    <Canvas
      dpr={[1, 1.5]}
      gl={{ antialias: !isScan, powerPreference: 'high-performance' }}
      camera={{ fov: 70, near: 0.05, far: 80 }}
      onCreated={({ gl, scene, camera }) => {
        if (import.meta.env.DEV) Object.assign(window, { __r3f: { gl, scene, camera } })
        gl.toneMapping = isScan ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
        scene.background = new THREE.Color(isScan ? '#0b0d12' : '#cfe0ee')
        onCanvas(gl.domElement)
      }}
    >
      {config.source.kind === 'glb' && <hemisphereLight args={['#ffffff', '#666666', 1.6]} />}
      <Suspense fallback={null}>
        <Source config={config} walls={walls} onLoaded={onLoaded} onError={onError} />
      </Suspense>
      <Player plan={config.plan} colliders={colliders} active={active} state={state} onRoom={onRoom} />
    </Canvas>
  )
}
