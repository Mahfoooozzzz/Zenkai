import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type PbrQuality = 'ultra' | 'balanced'

export interface PbrContext {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  pmrem: THREE.PMREMGenerator
  envRT: THREE.WebGLRenderTarget
  dispose: () => void
}

/** Create a Three.js PBR WebGL context with ACES Filmic tone mapping, soft shadows, and RoomEnvironment IBL reflections. */
export function createPbrContext(
  container: HTMLElement,
  quality: PbrQuality = 'ultra',
  fov = 58
): PbrContext {
  const w = Math.max(container.clientWidth, 320)
  const h = Math.max(container.clientHeight, 240)

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'ultra' ? 2 : 1.35))
  renderer.setSize(w, h)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = quality === 'ultra'
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  container.innerHTML = ''
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = envRT.texture

  const camera = new THREE.PerspectiveCamera(fov, w / h, 0.1, 260)

  const dispose = () => {
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose()
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (!m) continue
          for (const v of Object.values(m)) {
            if (v instanceof THREE.Texture) v.dispose()
          }
          m.dispose()
        }
      }
    })
    envRT.dispose()
    pmrem.dispose()
    renderer.dispose()
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement)
    }
  }

  return { renderer, scene, camera, pmrem, envRT, dispose }
}

/** Generate paired procedural Albedo, Normal, and Roughness CanvasTextures for PBR materials. */
export function makeGridPbrTextures(opts: {
  baseHex?: string
  lineHex?: string
  repeatX?: number
  repeatY?: number
  size?: number
}) {
  const size = opts.size ?? 512
  const baseHex = opts.baseHex ?? '#0e131f'
  const lineHex = opts.lineHex ?? '#38bdf8'

  const albedoCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  const normalCanvas = document.createElement('canvas')
  albedoCanvas.width = roughCanvas.width = normalCanvas.width = size
  albedoCanvas.height = roughCanvas.height = normalCanvas.height = size

  const aCtx = albedoCanvas.getContext('2d')!
  const rCtx = roughCanvas.getContext('2d')!
  const nCtx = normalCanvas.getContext('2d')!

  // Base fill
  aCtx.fillStyle = baseHex
  aCtx.fillRect(0, 0, size, size)
  rCtx.fillStyle = '#303030' // glossy dark tiles
  rCtx.fillRect(0, 0, size, size)
  nCtx.fillStyle = 'rgb(128,128,255)' // flat normal
  nCtx.fillRect(0, 0, size, size)

  // Micro surface grain for realistic specular breakup
  for (let i = 0; i < 2400; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * size
    const y = (Math.sin(i * 78.233) * 43758.5453 % 1 + 1) % 1 * size
    const v = 32 + (i % 48)
    rCtx.fillStyle = `rgb(${v},${v},${v})`
    rCtx.fillRect(x, y, 2, 2)
  }

  // Tile seams + bevel normals
  const step = size / 4
  aCtx.strokeStyle = lineHex
  aCtx.lineWidth = 3
  rCtx.strokeStyle = '#909090'
  rCtx.lineWidth = 4

  for (let p = 0; p <= size; p += step) {
    aCtx.beginPath()
    aCtx.moveTo(p, 0)
    aCtx.lineTo(p, size)
    aCtx.stroke()
    aCtx.beginPath()
    aCtx.moveTo(0, p)
    aCtx.lineTo(size, p)
    aCtx.stroke()

    rCtx.beginPath()
    rCtx.moveTo(p, 0)
    rCtx.lineTo(p, size)
    rCtx.stroke()
    rCtx.beginPath()
    rCtx.moveTo(0, p)
    rCtx.lineTo(size, p)
    rCtx.stroke()

    // Normal bevel edges
    nCtx.fillStyle = 'rgb(175,128,255)'
    nCtx.fillRect(p - 2, 0, 2, size)
    nCtx.fillStyle = 'rgb(80,128,255)'
    nCtx.fillRect(p + 1, 0, 2, size)
    nCtx.fillStyle = 'rgb(128,175,255)'
    nCtx.fillRect(0, p - 2, size, 2)
    nCtx.fillStyle = 'rgb(128,80,255)'
    nCtx.fillRect(0, p + 1, size, 2)
  }

  const setup = (canvas: HTMLCanvasElement, isColor = false) => {
    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(opts.repeatX ?? 4, opts.repeatY ?? 4)
    tex.anisotropy = 8
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  return {
    map: setup(albedoCanvas, true),
    roughnessMap: setup(roughCanvas, false),
    normalMap: setup(normalCanvas, false),
  }
}

/** Generate brushed metal / stone procedural PBR textures. */
export function makeBrushedMetalTextures(baseHex = '#1e293b', streakHex = '#334155', size = 256) {
  const aCanvas = document.createElement('canvas')
  const rCanvas = document.createElement('canvas')
  aCanvas.width = rCanvas.width = size
  aCanvas.height = rCanvas.height = size
  const aCtx = aCanvas.getContext('2d')!
  const rCtx = rCanvas.getContext('2d')!

  aCtx.fillStyle = baseHex
  aCtx.fillRect(0, 0, size, size)
  rCtx.fillStyle = '#484848'
  rCtx.fillRect(0, 0, size, size)

  for (let y = 0; y < size; y += 2) {
    aCtx.fillStyle = y % 6 === 0 ? streakHex : baseHex
    aCtx.globalAlpha = 0.28
    aCtx.fillRect(0, y, size, 1)
    const rv = 45 + ((y * 17) % 55)
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`
    rCtx.fillRect(0, y, size, 1)
  }
  aCtx.globalAlpha = 1

  const map = new THREE.CanvasTexture(aCanvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping
  return { map, roughnessMap }
}

/** Tiny Web Audio synth for crisp arcade feedback without external audio files. */
export function playTone(freq: number, duration = 0.08, type: OscillatorType = 'triangle', gain = 0.08) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, ctx.currentTime)
    g.gain.setValueAtTime(gain, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + duration)
    osc.onended = () => void ctx.close().catch(() => {})
  } catch {}
}

export function getBestScore(gameId: string): number {
  try {
    return Number(localStorage.getItem(`zk:game:best:${gameId}`) || 0) || 0
  } catch {
    return 0
  }
}

export function saveBestScore(gameId: string, score: number): number {
  const best = Math.max(getBestScore(gameId), Math.floor(score))
  try {
    localStorage.setItem(`zk:game:best:${gameId}`, String(best))
  } catch {}
  return best
}
