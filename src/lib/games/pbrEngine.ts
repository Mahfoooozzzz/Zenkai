import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { syncGameHighScore } from './gameLeaderboard'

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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'ultra' ? 1.35 : 1))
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

/** Generate high-detail procedural asphalt PBR maps (albedo, Sobel normal, wet/dry roughness, AO) with fBm noise & cracks. */
export function makeAsphaltPbrMaps(repeatX = 2, repeatY = 22, size = 512) {
  const hMap = new Float32Array(size * size)
  const puddle = new Float32Array(size * size)

  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
    return n - Math.floor(n)
  }
  const smoothNoise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const a = hash(ix, iy), b = hash(ix + 1, iy)
    const c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }
  const fbm = (x: number, y: number) =>
    smoothNoise(x, y) * 0.5 + smoothNoise(x * 2.1, y * 2.1) * 0.28 + smoothNoise(x * 4.3, y * 4.3) * 0.14 + smoothNoise(x * 9.1, y * 9.1) * 0.08

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 8
      const ny = (y / size) * 8
      let val = fbm(nx * 3, ny * 3)
      // Cracks: ridged noise valleys
      const ridge = Math.abs(fbm(nx * 1.9 + 5.2, ny * 1.9 + 1.7) - 0.5) * 2
      if (ridge < 0.075) val -= (0.075 - ridge) * 5.2
      hMap[y * size + x] = val

    // Wet puddle mask (localized ~15% puddles so dry road stays matte!)
      const p = fbm(nx * 0.75 + 11.4, ny * 0.75 + 3.8)
      puddle[y * size + x] = p > 0.64 ? Math.min(1, (p - 0.64) * 5.0) : 0
    }
  }

  const aCanvas = document.createElement('canvas')
  const rCanvas = document.createElement('canvas')
  const nCanvas = document.createElement('canvas')
  const aoCanvas = document.createElement('canvas')
  const cCanvas = document.createElement('canvas')
  aCanvas.width = rCanvas.width = nCanvas.width = aoCanvas.width = cCanvas.width = size
  aCanvas.height = rCanvas.height = nCanvas.height = aoCanvas.height = cCanvas.height = size

  const aCtx = aCanvas.getContext('2d')!
  const rCtx = rCanvas.getContext('2d')!
  const nCtx = nCanvas.getContext('2d')!
  const aoCtx = aoCanvas.getContext('2d')!
  const cCtx = cCanvas.getContext('2d')!

  const aImg = aCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const nImg = nCtx.createImageData(size, size)
  const aoImg = aoCtx.createImageData(size, size)
  const cImg = cCtx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x
      const p4 = idx * 4
      const h = hMap[idx]
      const wet = puddle[idx]

      // Albedo: gritty charcoal dry asphalt, darker where wet
      const grain = ((hash(x, y) - 0.5) * 14) * (1 - wet * 0.8)
      const base = Math.max(10, Math.min(62, Math.round((24 + h * 30 + grain) * (1 - wet * 0.45))))
      aImg.data[p4] = base
      aImg.data[p4 + 1] = Math.round(base * 1.02)
      aImg.data[p4 + 2] = Math.round(base * 1.07)
      aImg.data[p4 + 3] = 255

      // Roughness: dry stays DULL (~238), wet puddles SHINE (~14)
      const rough = Math.round(238 * (1 - wet) + 14 * wet - (h - 0.5) * 18)
      const rc = Math.max(12, Math.min(248, rough))
      rImg.data[p4] = rImg.data[p4 + 1] = rImg.data[p4 + 2] = rc
      rImg.data[p4 + 3] = 255

      // Clearcoat mask: 0 on dry asphalt, 255 only on wet puddles
      const cc = Math.round(wet * 255)
      cImg.data[p4] = cImg.data[p4 + 1] = cImg.data[p4 + 2] = cc
      cImg.data[p4 + 3] = 255

      // Ambient Occlusion: darker in cracks
      const ao = Math.max(55, Math.min(255, Math.round(185 + h * 95)))
      aoImg.data[p4] = aoImg.data[p4 + 1] = aoImg.data[p4 + 2] = ao
      aoImg.data[p4 + 3] = 255

      // Sobel Normal Map so every crack catches light
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const ym = (y - 1 + size) % size
      const yp = (y + 1) % size
      const dx = (hMap[y * size + xp] - hMap[y * size + xm]) * (4.2 * (1 - wet * 0.85))
      const dy = (hMap[yp * size + x] - hMap[ym * size + x]) * (4.2 * (1 - wet * 0.85))
      const len = Math.hypot(dx, dy, 1)
      nImg.data[p4] = Math.round(((-dx / len) * 0.5 + 0.5) * 255)
      nImg.data[p4 + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255)
      nImg.data[p4 + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255)
      nImg.data[p4 + 3] = 255
    }
  }

  aCtx.putImageData(aImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  aoCtx.putImageData(aoImg, 0, 0)
  cCtx.putImageData(cImg, 0, 0)

  // Subtle dashed lane markings
  aCtx.fillStyle = 'rgba(235, 200, 140, 0.36)'
  for (let laneX of [size * 0.33, size * 0.67]) {
    aCtx.fillRect(laneX - 3, 24, 6, size * 0.42)
  }

  const wrap = (c: HTMLCanvasElement, isColor = false) => {
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeatX, repeatY)
    t.anisotropy = 8
    if (isColor) t.colorSpace = THREE.SRGBColorSpace
    return t
  }

  return {
    map: wrap(aCanvas, true),
    roughnessMap: wrap(rCanvas, false),
    normalMap: wrap(nCanvas, false),
    aoMap: wrap(aoCanvas, false),
    clearcoatMap: wrap(cCanvas, false),
  }
}

/** Procedural PBR maps for buildings (concrete mullions + glossy glass windows + normal bevels + AO). */
export function makeBuildingPbrMaps(size = 256) {
  const aC = document.createElement('canvas')
  const rC = document.createElement('canvas')
  const nC = document.createElement('canvas')
  const eC = document.createElement('canvas')
  aC.width = rC.width = nC.width = eC.width = size
  aC.height = rC.height = nC.height = eC.height = size
  const a = aC.getContext('2d')!
  const r = rC.getContext('2d')!
  const n = nC.getContext('2d')!
  const e = eC.getContext('2d')!

  a.fillStyle = '#19202e'
  a.fillRect(0, 0, size, size)
  r.fillStyle = '#d8d8d8' // rough concrete
  r.fillRect(0, 0, size, size)
  n.fillStyle = 'rgb(128,128,255)'
  n.fillRect(0, 0, size, size)
  e.fillStyle = '#000000'
  e.fillRect(0, 0, size, size)

  for (let y = 10; y < size - 10; y += 22) {
    for (let x = 10; x < size - 10; x += 22) {
      const lit = ((x * 13 + y * 7) % 11) > 5
      a.fillStyle = '#0b1322'
      a.fillRect(x, y, 14, 14)
      r.fillStyle = '#202020' // glossy window glass
      r.fillRect(x, y, 14, 14)
      // Recessed window normal bevel
      n.fillStyle = 'rgb(128,175,255)'
      n.fillRect(x, y, 14, 2)
      n.fillStyle = 'rgb(175,128,255)'
      n.fillRect(x, y, 2, 14)
      if (lit) {
        e.fillStyle = ((x + y) % 5 === 0) ? '#d97706' : '#0284c7'
        e.fillRect(x + 1, y + 1, 12, 12)
      }
    }
  }
  const tex = (c: HTMLCanvasElement, col = false) => {
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    if (col) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  return { map: tex(aC, true), roughnessMap: tex(rC), normalMap: tex(nC), emissiveMap: tex(eC, true) }
}

/** Procedural PBR maps for organic surfaces (bark, foliage, terrain soil) with noise + normal map. */
export function makeOrganicPbrMaps(baseRgb: [number, number, number], detailRgb: [number, number, number], roughMin = 175, repeat = 3, size = 256) {
  const aC = document.createElement('canvas')
  const rC = document.createElement('canvas')
  const nC = document.createElement('canvas')
  aC.width = rC.width = nC.width = size
  aC.height = rC.height = nC.height = size
  const a = aC.getContext('2d')!
  const r = rC.getContext('2d')!
  const n = nC.getContext('2d')!
  const aImg = a.createImageData(size, size)
  const rImg = r.createImageData(size, size)
  const nImg = n.createImageData(size, size)
  const hArr = new Float32Array(size * size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = (Math.sin(x * 0.28 + Math.cos(y * 0.19) * 2.1) * 0.5 + 0.5) * 0.6 + ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.4
      hArr[y * size + x] = v
      const p4 = (y * size + x) * 4
      aImg.data[p4] = Math.round(baseRgb[0] * (1 - v) + detailRgb[0] * v)
      aImg.data[p4 + 1] = Math.round(baseRgb[1] * (1 - v) + detailRgb[1] * v)
      aImg.data[p4 + 2] = Math.round(baseRgb[2] * (1 - v) + detailRgb[2] * v)
      aImg.data[p4 + 3] = 255
      const rv = Math.min(250, Math.round(roughMin + (1 - v) * (250 - roughMin)))
      rImg.data[p4] = rImg.data[p4 + 1] = rImg.data[p4 + 2] = rv
      rImg.data[p4 + 3] = 255
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size, xp = (x + 1) % size
      const ym = (y - 1 + size) % size, yp = (y + 1) % size
      const dx = (hArr[y * size + xp] - hArr[y * size + xm]) * 2.6
      const dy = (hArr[yp * size + x] - hArr[ym * size + x]) * 2.6
      const len = Math.hypot(dx, dy, 1)
      const p4 = (y * size + x) * 4
      nImg.data[p4] = Math.round(((-dx / len) * 0.5 + 0.5) * 255)
      nImg.data[p4 + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255)
      nImg.data[p4 + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255)
      nImg.data[p4 + 3] = 255
    }
  }
  a.putImageData(aImg, 0, 0)
  r.putImageData(rImg, 0, 0)
  n.putImageData(nImg, 0, 0)
  const tex = (c: HTMLCanvasElement, col = false) => {
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeat, repeat)
    if (col) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  return { map: tex(aC, true), roughnessMap: tex(rC), normalMap: tex(nC) }
}

// One shared AudioContext: browsers stop giving out new ones after a handful
let sharedCtx: AudioContext | null = null
function audioCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    sharedCtx ??= new Ctor()
    if (sharedCtx.state === 'suspended') void sharedCtx.resume().catch(() => {})
    return sharedCtx
  } catch {
    return null
  }
}

export function playTone(freq: number, duration = 0.08, type: OscillatorType = 'triangle', gain = 0.08, delay = 0, endFreq = freq) {
  const ctx = audioCtx()
  if (!ctx) return
  const t = ctx.currentTime + delay
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration)
  g.gain.setValueAtTime(0.001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.001, t + duration)
  osc.connect(g).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + duration + 0.02)
}

function noiseSource(ctx: AudioContext) {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  return src
}

/** Engine with gear shifts, wind, boost roar, tyre screech, crash and pickup sounds. */
export class RaceAudioEngine {
  private nodes: { oscs: OscillatorNode[]; filter: BiquadFilterNode; engine: GainNode; wind: GainNode; boostG: GainNode; skid: GainNode; srcs: AudioBufferSourceNode[] } | null = null
  private enabled = true

  setEnabled(on: boolean) {
    this.enabled = on
    if (!on) this.update(false, 0, false, false)
  }

  start() {
    const ctx = audioCtx()
    if (!ctx || this.nodes) return
    const gain = () => {
      const g = ctx.createGain()
      g.gain.value = 0
      g.connect(ctx.destination)
      return g
    }
    const filtered = (type: BiquadFilterType, freq: number, q: number) => {
      const src = noiseSource(ctx), f = ctx.createBiquadFilter(), g = gain()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      src.connect(f).connect(g)
      src.start()
      return { src, g }
    }
    const filter = ctx.createBiquadFilter()
    const engine = gain()
    filter.connect(engine)
    const oscs = (['sawtooth', 'square'] as const).map((type) => {
      const o = ctx.createOscillator()
      o.type = type
      o.connect(filter)
      o.start()
      return o
    })
    const wind = filtered('lowpass', 500, 0.5), boost = filtered('bandpass', 700, 0.8), skid = filtered('bandpass', 2400, 9)
    this.nodes = { oscs, filter, engine, wind: wind.g, boostG: boost.g, skid: skid.g, srcs: [wind.src, boost.src, skid.src] }
  }

  update(playing: boolean, speed: number, boosting: boolean, drifting: boolean) {
    const n = this.nodes, ctx = sharedCtx
    if (!n || !ctx) return
    const on = playing && this.enabled
    const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, ctx.currentTime, 0.06)
    const gear = Math.min(4, Math.floor(speed / 14))
    const rpm = speed >= 70 ? 1 : (speed - gear * 14) / 14
    const freq = 55 + rpm * 60 + gear * 9
    set(n.oscs[0].frequency, freq)
    set(n.oscs[1].frequency, freq * 0.5 + 1.5)
    set(n.filter.frequency, 250 + rpm * 500 + (boosting ? 500 : 0))
    set(n.engine.gain, on ? 0.045 : 0)
    set(n.wind.gain, on ? Math.min(0.09, speed * 0.0012) : 0)
    set(n.boostG.gain, on && boosting ? 0.14 : 0)
    set(n.skid.gain, on && drifting ? 0.07 : 0)
  }

  crash() {
    const ctx = audioCtx()
    if (!this.enabled || !ctx) return
    const src = noiseSource(ctx), f = ctx.createBiquadFilter(), g = ctx.createGain()
    f.type = 'lowpass'
    f.frequency.value = 1400
    g.gain.setValueAtTime(0.35, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45)
    src.connect(f).connect(g).connect(ctx.destination)
    src.start()
    src.stop(ctx.currentTime + 0.5)
    playTone(120, 0.35, 'sine', 0.3, 0, 40)
  }

  boost() {
    if (!this.enabled) return
    playTone(660, 0.09, 'sine', 0.09)
    playTone(990, 0.14, 'sine', 0.09, 0.07)
  }

  dispose() {
    this.update(false, 0, false, false)
    this.nodes?.oscs.forEach((o) => o.stop())
    this.nodes?.srcs.forEach((s) => s.stop())
    this.nodes?.engine.disconnect()
    this.nodes = null
  }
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
  void syncGameHighScore(gameId, best)
  return best
}
