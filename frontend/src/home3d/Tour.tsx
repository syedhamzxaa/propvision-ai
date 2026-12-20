import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type * as THREE from 'three'
import type { Level, Plan, Room } from '../lib/plans'

const API_BASE: string = import.meta.env.VITE_API_URL ?? ''
const EYE = 1.62

type Pose = { x: number; z: number; yaw: number; pitch: number }
export type Shot = { name: string; label: string; type: string; level: number; levelName: string; motion: 'dolly' | 'pan'; from: Pose; to: Pose; secs: number }

const aim = (x: number, z: number, tx: number, tz: number) => Math.atan2(-(tx - x), -(tz - z))

/** One shot per main room: from just inside its doorway, a slow dolly towards the windows. */
function roomShot(level: Level, r: Room, i: number): Shot {
  const front = r.row === 'front'
  const wallY = front ? r.y : r.y + r.d
  const door = level.walls
    .filter((w) => Math.abs(w.y1 - w.y2) < 1e-3 && Math.abs(w.y1 - wallY) < 1e-3)
    .flatMap((w) => w.openings.map((o) => w.x1 + o.at + o.w / 2))
    .find((x) => x > r.x + 0.2 && x < r.x + r.w - 0.2)
  const x = Math.min(r.x + r.w - 0.6, Math.max(r.x + 0.6, door ?? r.x + r.w / 2))
  const dir = front ? 1 : -1
  const z0 = front ? r.y + 0.5 : r.y + r.d - 0.5
  const z1 = z0 + dir * Math.min(1.8, r.d * 0.42)
  const far = front ? r.y + r.d : r.y
  const pan = r.w > 3.6 ? 'pan' : 'dolly'
  const cx = r.x + r.w / 2
  const x1 = x + (cx - x) * 0.5
  return {
    name: `${String(i + 1).padStart(2, '0')}-${r.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    label: r.label, type: r.type, level: level.index, levelName: level.name, motion: pan,
    from: { x, z: z0, yaw: aim(x, z0, pan === 'pan' ? cx - r.w * 0.18 : cx, far), pitch: -0.06 },
    to: { x: x1, z: z1, yaw: aim(x1, z1, pan === 'pan' ? cx + r.w * 0.18 : cx, far), pitch: -0.04 },
    secs: 5,
  }
}

export function tourShots(plan: Plan): Shot[] {
  const out: Shot[] = []
  const g = plan.levels[0]
  const c = g.rooms.find((r) => r.type === 'corridor')!
  const entranceRight = g.walls.some((w) => w.x1 > plan.width / 2 && w.x1 === w.x2 && w.openings.some((o) => o.entrance))
  const sx = entranceRight ? plan.width - 0.7 : 0.7, ex = entranceRight ? sx - 3 : sx + 3, zc = c.y + c.d / 2
  out.push({
    name: '01-entrance', label: 'Entrance hall', type: 'corridor', level: 0, levelName: g.name, motion: 'dolly',
    from: { x: sx, z: zc, yaw: entranceRight ? Math.PI / 2 : -Math.PI / 2, pitch: -0.04 },
    to: { x: ex, z: zc, yaw: entranceRight ? Math.PI / 2 : -Math.PI / 2, pitch: -0.04 }, secs: 5,
  })
  const want = ['drawing', 'living', 'dining', 'kitchen', 'lounge', 'study']
  for (const lv of plan.levels) {
    for (const t of want) {
      const r = lv.rooms.find((rm) => rm.type === t && !out.some((s) => s.label === rm.label))
      if (r) out.push(roomShot(lv, r, out.length))
    }
    const master = lv.rooms.find((rm) => rm.tags.includes('master'))
    if (master) {
      out.push(roomShot(lv, master, out.length))
      const bath = lv.rooms.find((rm) => rm.type === 'bath' && rm.tags.includes('ensuite') && (Math.abs(rm.x - (master.x + master.w)) < 0.01 || Math.abs(rm.x + rm.w - master.x) < 0.01))
      if (bath) out.push(roomShot(lv, bath, out.length))
    }
  }
  return out.slice(0, 10)
}

async function post(path: string, body: unknown) {
  const r = await fetch(`${API_BASE}/api/tour/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
  return r.json()
}
const toDataUrl = (b: Blob) => new Promise<string>((res) => { const f = new FileReader(); f.onload = () => res(f.result as string); f.readAsDataURL(b) })
const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * Plays the shots one by one: settles on the start pose, saves a start frame, records the move as a WebM clip,
 * saves the end frame, and sends everything to the backend (exports/tours/<unit>/).
 */
export function TourRecorder({ plan, unit, shots, level, onLevel, onStatus }: {
  plan: Plan; unit: string; shots: Shot[]; level: Level; onLevel: (i: number) => void; onStatus: (s: string) => void
}) {
  const { camera, gl } = useThree()
  const st = useRef({ i: 0, phase: 'init' as 'init' | 'settle' | 'move' | 'hold' | 'busy' | 'done', t: 0 })
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[] } | null>(null)
  const levelRef = useRef(level.index)
  levelRef.current = level.index

  useEffect(() => {
    post('start', { unit, shots: shots.map((s) => ({ name: s.name, label: s.label, type: s.type, level: s.levelName, motion: s.motion })) })
      .then((r) => { onStatus(`Saving to ${r.folder}`); st.current.phase = 'settle'; st.current.t = 0 })
      .catch((e) => onStatus(`Could not start: ${e.message}`))
  }, [unit, shots, onStatus])

  const place = (p: Pose) => {
    camera.position.set(p.x, plan.levels[levelRef.current].z + EYE, p.z)
    camera.rotation.set(0, 0, 0)
    camera.rotateY(p.yaw)
    camera.rotateX(p.pitch)
  }
  const snap = (name: string) => post('upload', { unit, name, data: gl.domElement.toDataURL('image/jpeg', 0.93) })

  useFrame((_, dt) => {
    const s = st.current
    const shot = shots[s.i]
    if (s.phase === 'init' || s.phase === 'busy' || s.phase === 'done' || !shot) return
    ;(camera as THREE.PerspectiveCamera).fov = 65
    camera.updateProjectionMatrix()
    if (s.phase === 'settle') {
      if (levelRef.current !== shot.level) { onLevel(shot.level); return }
      place(shot.from)
      s.t += dt
      if (s.t > 0.8) {          // let the level render a few frames first
        s.phase = 'busy'
        onStatus(`Shot ${s.i + 1}/${shots.length}: ${shot.label}`)
        snap(`${shot.name}-start`).then(() => {
          const chunks: Blob[] = []
          const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
          const r = new MediaRecorder(gl.domElement.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8_000_000 })
          r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
          r.start()
          rec.current = { r, chunks }
          s.t = 0
          s.phase = 'move'
        }).catch((e) => { onStatus(`Upload failed: ${e.message}`); s.phase = 'done' })
      }
      return
    }
    if (s.phase === 'move') {
      s.t += Math.min(dt, 0.1)
      const k = ease(Math.min(1, s.t / shot.secs))
      const a = shot.from, b = shot.to
      place({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (b.yaw - a.yaw) * k, pitch: a.pitch + (b.pitch - a.pitch) * k })
      if (s.t >= shot.secs) { s.phase = 'hold'; s.t = 0 }
      return
    }
    if (s.phase === 'hold') {
      place(shot.to)
      s.t += dt
      if (s.t > 0.4) {
        s.phase = 'busy'
        const cur = rec.current!
        cur.r.onstop = async () => {
          try {
            await snap(`${shot.name}-end`)
            await post('upload', { unit, name: shot.name, data: await toDataUrl(new Blob(cur.chunks, { type: 'video/webm' })) })
            s.i += 1
            s.t = 0
            if (s.i >= shots.length) { s.phase = 'done'; onStatus(`Done: ${shots.length} shots saved`) } else s.phase = 'settle'
          } catch (e) { onStatus(`Upload failed: ${(e as Error).message}`); s.phase = 'done' }
        }
        cur.r.stop()
      }
    }
  })
  return null
}

/**
 * One continuous walk-through film: every shot in order, recorded into a single WebM with a short fade between
 * rooms (the exposure dips to black). Recording pauses while the next room loads, so there are no stutters.
 */
export function FilmRecorder({ plan, unit, shots, level, onLevel, onStatus }: {
  plan: Plan; unit: string; shots: Shot[]; level: Level; onLevel: (i: number) => void; onStatus: (s: string) => void
}) {
  const { camera, gl } = useThree()
  const st = useRef({ i: 0, phase: 'settle' as 'settle' | 'move' | 'busy' | 'done', t: 0 })
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[] } | null>(null)
  const levelRef = useRef(level.index)
  levelRef.current = level.index
  const place = (p: Pose) => {
    camera.position.set(p.x, plan.levels[levelRef.current].z + EYE, p.z)
    camera.rotation.set(0, 0, 0)
    camera.rotateY(p.yaw)
    camera.rotateX(p.pitch)
  }
  useFrame((_, dt) => {
    const s = st.current
    const shot = shots[s.i]
    if (s.phase === 'busy' || s.phase === 'done' || !shot) return
    ;(camera as THREE.PerspectiveCamera).fov = 65
    camera.updateProjectionMatrix()
    const secs = shot.secs + 1
    if (s.phase === 'settle') {
      gl.toneMappingExposure = 0
      if (levelRef.current !== shot.level) { onLevel(shot.level); return }
      place(shot.from)
      s.t += dt
      if (s.t > 0.8) {
        if (!rec.current) {
          const chunks: Blob[] = []
          const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
          const r = new MediaRecorder(gl.domElement.captureStream(30), { mimeType: mime, videoBitsPerSecond: 3_500_000 })
          r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
          r.start(1000)
          rec.current = { r, chunks }
        } else rec.current.r.resume()
        onStatus(`Filming ${s.i + 1}/${shots.length}: ${shot.label}`)
        s.t = 0
        s.phase = 'move'
      }
      return
    }
    s.t += Math.min(dt, 0.1)
    const k = ease(Math.min(1, s.t / secs))
    const a = shot.from, b = shot.to
    place({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (b.yaw - a.yaw) * k, pitch: a.pitch + (b.pitch - a.pitch) * k })
    const fade = Math.min(1, s.t / 0.5, (secs - s.t) / 0.5)
    gl.toneMappingExposure = 1.05 * Math.max(0, fade)
    if (s.t >= secs) {
      gl.toneMappingExposure = 0
      s.i += 1
      s.t = 0
      if (s.i < shots.length) { rec.current!.r.pause(); s.phase = 'settle'; return }
      s.phase = 'busy'
      const cur = rec.current!
      cur.r.onstop = async () => {
        try {
          await post('upload', { unit, name: 'walkthrough', data: await toDataUrl(new Blob(cur.chunks, { type: 'video/webm' })) })
          s.phase = 'done'
          onStatus('Done: walkthrough.webm saved')
        } catch (e) { onStatus(`Upload failed: ${(e as Error).message}`); s.phase = 'done' }
      }
      cur.r.stop()
    }
  })
  return null
}
