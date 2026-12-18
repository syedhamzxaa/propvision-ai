import * as THREE from 'three'

/**
 * Procedural (canvas-generated) textures so the tour needs no downloads.
 * Each texture represents `metres` x `metres` of surface; scale UVs by size / metres.
 * To use real PBR maps later, swap the `map` (and add normalMap/roughnessMap) in getMaterials().
 */

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, rand: () => number) => void, seed = 7) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  draw(ctx, rng(seed))
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function noise(ctx: CanvasRenderingContext2D, rand: () => number, size: number, alpha: number, count: number) {
  for (let i = 0; i < count; i++) {
    const v = Math.floor(rand() * 255)
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2)
  }
}

export const TEX_METRES = { wood: 2.4, tile: 1.8, stone: 2.4 } as const

function woodTexture() {
  return canvasTexture(512, (ctx, rand) => {
    const plankH = 512 / 8 // 8 planks per 2.4 m → 30 cm boards
    for (let row = 0; row < 8; row++) {
      let x = -rand() * 300
      while (x < 512) {
        const len = 220 + rand() * 260
        const base = 150 + rand() * 35
        ctx.fillStyle = `rgb(${base}, ${base * 0.72}, ${base * 0.47})`
        ctx.fillRect(x, row * plankH, len, plankH)
        // Grain
        for (let g = 0; g < 14; g++) {
          const y = row * plankH + rand() * plankH
          ctx.strokeStyle = `rgba(70,40,20,${0.05 + rand() * 0.1})`
          ctx.lineWidth = 0.6 + rand() * 1.2
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.bezierCurveTo(x + len * 0.3, y + (rand() - 0.5) * 6, x + len * 0.7, y + (rand() - 0.5) * 6, x + len, y)
          ctx.stroke()
        }
        ctx.fillStyle = 'rgba(40,25,15,0.55)'
        ctx.fillRect(x, row * plankH, 1.5, plankH)
        x += len
      }
      ctx.fillStyle = 'rgba(40,25,15,0.5)'
      ctx.fillRect(0, row * plankH, 512, 1.5)
    }
  }, 11)
}

function tileTexture(base: string, grout: string, tiles: number, seed: number) {
  return canvasTexture(512, (ctx, rand) => {
    ctx.fillStyle = grout
    ctx.fillRect(0, 0, 512, 512)
    const s = 512 / tiles
    for (let i = 0; i < tiles; i++) {
      for (let j = 0; j < tiles; j++) {
        ctx.fillStyle = base
        ctx.globalAlpha = 0.92 + rand() * 0.08
        ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4)
      }
    }
    ctx.globalAlpha = 1
    noise(ctx, rand, 512, 0.04, 6000)
  }, seed)
}

function stoneTexture() {
  return canvasTexture(512, (ctx, rand) => {
    ctx.fillStyle = '#d9d6cf'
    ctx.fillRect(0, 0, 512, 512)
    // Soft marble veins
    for (let v = 0; v < 18; v++) {
      ctx.strokeStyle = `rgba(120,115,110,${0.08 + rand() * 0.15})`
      ctx.lineWidth = 0.5 + rand() * 2
      ctx.beginPath()
      let x = rand() * 512
      let y = 0
      ctx.moveTo(x, y)
      while (y < 512) {
        x += (rand() - 0.5) * 40
        y += 20 + rand() * 30
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
    // Large tile joints (60 cm)
    ctx.fillStyle = 'rgba(90,85,80,0.35)'
    for (let i = 0; i <= 4; i++) {
      ctx.fillRect((i * 512) / 4, 0, 1.5, 512)
      ctx.fillRect(0, (i * 512) / 4, 512, 1.5)
    }
  }, 23)
}

function plasterTexture() {
  return canvasTexture(256, (ctx, rand) => {
    ctx.fillStyle = '#ece8e1'
    ctx.fillRect(0, 0, 256, 256)
    noise(ctx, rand, 256, 0.035, 5000)
  }, 5)
}

function fabricTexture(color: string) {
  return canvasTexture(128, (ctx, rand) => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 128; i += 2) {
      ctx.fillStyle = `rgba(255,255,255,${0.03 + rand() * 0.03})`
      ctx.fillRect(i, 0, 1, 128)
      ctx.fillStyle = `rgba(0,0,0,${0.03 + rand() * 0.03})`
      ctx.fillRect(0, i, 128, 1)
    }
  }, 3)
}

export type Materials = ReturnType<typeof createMaterials>

function createMaterials() {
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p)
  return {
    floor: {
      wood: std({ map: woodTexture(), roughness: 0.55 }),
      tile: std({ map: tileTexture('#e6e9ec', '#b9bec4', 6, 31), roughness: 0.3 }),
      stone: std({ map: stoneTexture(), roughness: 0.25 }),
    },
    wall: std({ map: plasterTexture(), roughness: 0.95 }),
    bathWall: std({ map: tileTexture('#f4f5f6', '#cfd3d8', 8, 41), roughness: 0.3 }),
    ceiling: std({ color: '#f6f4f0', roughness: 1, emissive: '#5a554d', emissiveIntensity: 0.55 }),
    skirting: std({ color: '#f2efe9', roughness: 0.6 }),
    frame: std({ color: '#fafafa', roughness: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#bcd7ea', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, depthWrite: false,
    }),
    fabric: std({ map: fabricTexture('#5d6670'), roughness: 0.95 }),
    fabricWarm: std({ map: fabricTexture('#b08d6a'), roughness: 0.95 }),
    cushion: std({ map: fabricTexture('#c9b79c'), roughness: 0.95 }),
    linen: std({ color: '#f3f1ec', roughness: 0.9 }),
    duvet: std({ map: fabricTexture('#7c8c9a'), roughness: 0.9 }),
    duvetWarm: std({ map: fabricTexture('#c5a98a'), roughness: 0.9 }),
    woodDark: std({ color: '#5a3d2b', roughness: 0.5 }),
    woodLight: std({ color: '#b99572', roughness: 0.55 }),
    cabinet: std({ color: '#f1efea', roughness: 0.45 }),
    cabinetDark: std({ color: '#2f3a40', roughness: 0.5 }),
    countertop: std({ map: stoneTexture(), roughness: 0.2 }),
    metal: std({ color: '#c9ccd0', roughness: 0.3, metalness: 0.8 }),
    black: std({ color: '#111214', roughness: 0.3 }),
    screen: std({ color: '#0b0f16', roughness: 0.1, emissive: '#16202c', emissiveIntensity: 0.6 }),
    ceramic: std({ color: '#fbfbfb', roughness: 0.15 }),
    mirror: std({ color: '#dfe7ee', roughness: 0.02, metalness: 1 }),
    leaf: std({ color: '#3f6b3a', roughness: 0.8 }),
    pot: std({ color: '#b0643f', roughness: 0.8 }),
    rug: std({ map: fabricTexture('#8a7f73'), roughness: 1 }),
    lampShade: std({ color: '#f6ead2', emissive: '#ffd9a0', emissiveIntensity: 0.6, roughness: 1 }),
    ceilingLight: std({ color: '#ffffff', emissive: '#fff1d6', emissiveIntensity: 1.4 }),
  }
}

let cache: Materials | null = null
export function getMaterials(): Materials {
  if (!cache) cache = createMaterials()
  return cache
}
