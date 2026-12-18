import { useEffect, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { roomAt, type FloorPlan } from './floorplan'
import { resolveCollisions, type AABB } from './geometry'

export interface PlayerState {
  x: number
  z: number
  yaw: number
  pitch: number
}

const RADIUS = 0.25
const WALK = 1.9
const RUN = 3.6
const LOOK = 0.0022

const KEYMAP: Record<string, 'f' | 'b' | 'l' | 'r'> = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
}

interface Props {
  plan: FloorPlan
  colliders: AABB[]
  active: boolean
  state: RefObject<PlayerState>
  onRoom: (name: string) => void
}

/** First-person controller: pointer-lock (or drag) mouse-look, WASD/arrows, Shift to run, wall sliding. */
export default function Player({ plan, colliders, active, state, onRoom }: Props) {
  const { camera, gl } = useThree()
  const keys = useRef({ f: false, b: false, l: false, r: false, run: false })
  const lastRoom = useRef('')
  const euler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'))
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    const k = keys.current
    const down = (e: KeyboardEvent) => {
      if (!activeRef.current) return
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') k.run = true
      const dir = KEYMAP[e.code]
      if (dir) {
        k[dir] = true
        e.preventDefault()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') k.run = false
      const dir = KEYMAP[e.code]
      if (dir) k[dir] = false
    }
    const clear = () => Object.assign(k, { f: false, b: false, l: false, r: false, run: false })

    const look = (dx: number, dy: number) => {
      const s = state.current
      s.yaw -= dx * LOOK
      s.pitch = THREE.MathUtils.clamp(s.pitch - dy * LOOK, -1.45, 1.45)
    }
    const el = gl.domElement
    let dragging = false
    const move = (e: MouseEvent) => {
      if (!activeRef.current) return
      if (document.pointerLockElement === el) look(e.movementX, e.movementY)
      else if (dragging) look(e.movementX, e.movementY)
    }
    const pdown = () => { dragging = true }
    const pup = () => { dragging = false }

    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('mousemove', move)
    el.addEventListener('pointerdown', pdown)
    window.addEventListener('pointerup', pup)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('mousemove', move)
      el.removeEventListener('pointerdown', pdown)
      window.removeEventListener('pointerup', pup)
    }
  }, [gl, state])

  useEffect(() => {
    if (!active) Object.assign(keys.current, { f: false, b: false, l: false, r: false, run: false })
  }, [active])

  useFrame((_, delta) => {
    const s = state.current
    const dt = Math.min(delta, 0.05)
    const k = keys.current
    const fwd = Number(k.f) - Number(k.b)
    const side = Number(k.r) - Number(k.l)

    if (fwd || side) {
      const len = Math.hypot(fwd, side)
      const speed = (k.run ? RUN : WALK) * dt
      // Camera looks down -z at yaw 0.
      const sin = Math.sin(s.yaw)
      const cos = Math.cos(s.yaw)
      const dx = ((-sin * fwd + cos * side) / len) * speed
      const dz = ((-cos * fwd - sin * side) / len) * speed
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (RADIUS * 0.4)))
      let x = s.x
      let z = s.z
      for (let i = 0; i < steps; i++) {
        ;[x, z] = resolveCollisions(x + dx / steps, z + dz / steps, RADIUS, colliders)
      }
      s.x = x
      s.z = z
    }

    // Gentle head bob while walking
    const bob = fwd || side ? Math.sin(performance.now() / (k.run ? 110 : 160)) * 0.018 : 0
    camera.position.set(s.x, plan.eyeHeight + bob, s.z)
    euler.current.set(s.pitch, s.yaw, 0)
    camera.quaternion.setFromEuler(euler.current)

    const room = roomAt(plan, s.x, s.z)?.name ?? 'Hallway'
    if (room !== lastRoom.current) {
      lastRoom.current = room
      onRoom(room)
    }
  })

  return null
}
