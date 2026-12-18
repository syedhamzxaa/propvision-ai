import { useEffect, useRef, type RefObject } from 'react'
import type { FloorPlan } from './floorplan'
import type { AABB } from './geometry'
import type { PlayerState } from './Player'

const SCALE = 14 // px per metre
const PAD = 6

/** 2D plan view with the visitor's position and facing direction, redrawn every frame. */
export default function Minimap({ plan, walls, state, room }: {
  plan: FloorPlan
  walls: AABB[]
  state: RefObject<PlayerState>
  room: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const roomRef = useRef(room)
  roomRef.current = room

  useEffect(() => {
    const canvas = ref.current!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = plan.width * SCALE + PAD * 2
    const H = plan.depth * SCALE + PAD * 2
    canvas.width = W * dpr
    canvas.height = H * dpr
    canvas.style.width = `${W}px`
    canvas.style.height = `${H}px`
    const ctx = canvas.getContext('2d')!
    let raf = 0

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      ctx.translate(PAD, PAD)
      for (const r of plan.rooms) {
        ctx.fillStyle = r.name === roomRef.current ? 'rgba(217,178,111,0.35)' : 'rgba(255,255,255,0.06)'
        ctx.fillRect(r.x1 * SCALE, r.z1 * SCALE, (r.x2 - r.x1) * SCALE, (r.z2 - r.z1) * SCALE)
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      for (const b of walls) {
        ctx.fillRect(b.minX * SCALE, b.minZ * SCALE, Math.max(1.5, (b.maxX - b.minX) * SCALE), Math.max(1.5, (b.maxZ - b.minZ) * SCALE))
      }
      const s = state.current
      const px = s.x * SCALE
      const pz = s.z * SCALE
      // View cone
      const dirX = -Math.sin(s.yaw)
      const dirZ = -Math.cos(s.yaw)
      const spread = 0.6
      ctx.fillStyle = 'rgba(217,178,111,0.35)'
      ctx.beginPath()
      ctx.moveTo(px, pz)
      for (const a of [-spread, spread]) {
        const c = Math.cos(a)
        const sn = Math.sin(a)
        ctx.lineTo(px + (dirX * c - dirZ * sn) * 34, pz + (dirX * sn + dirZ * c) * 34)
      }
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#d9b26f'
      ctx.strokeStyle = '#0b0d12'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(px, pz, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [plan, walls, state])

  return <canvas ref={ref} aria-label="Minimap of the apartment" className="block" />
}
