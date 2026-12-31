import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as RPointerEvent } from 'react'
import * as THREE from 'three'
import { Heart } from 'lucide-react'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  createPbrContext,
  getBestScore,
  playTone,
  RaceAudioEngine,
  saveBestScore,
  type PbrQuality,
} from '../../lib/games/pbrEngine'
import { addCumulativeGameScore, fetchNyGauntletEvent } from '../../lib/games/gameLeaderboard'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'

interface Props {
  quality: PbrQuality
  sound: boolean
}

type CamMode = 'chase' | 'bumper' | 'hood' | 'cinematic'
const CAM_ORDER: CamMode[] = ['chase', 'bumper', 'hood', 'cinematic']
const CAM_LABEL: Record<CamMode, string> = {
  chase: 'Chase',
  bumper: 'Low Bumper',
  hood: 'Hood Cam',
  cinematic: 'Cinematic',
}


// Track: everything is placed by distance s along the road
// Endless random track: straights, bends and S-curves generated as you drive
const GAP = 2
let xs = [0], dxs = [0], ks = [0], left = 30, target = 0, phase0 = 0
function newTrack() {
  xs = [0]; dxs = [0]; ks = [0]; left = 30; target = 0
  phase0 = Math.random() * 6
}
function sample(pick: () => number[], s: number) {
  const i = Math.max(0, s / GAP), n = Math.floor(i)
  while (xs.length <= n + 1) {
    const slope = dxs[dxs.length - 1]
    if (left-- <= 0) {
      left = 25 + Math.random() * 40
      target = Math.random() < 0.25 ? 0 : (0.003 + Math.random() * 0.005) * (Math.random() < 0.5 ? -1 : 1)
      if (Math.abs(slope) > 0.25) target = -Math.sign(slope) * 0.005
    }
    let k = ks[ks.length - 1] + (target - ks[ks.length - 1]) * 0.12
    let d = slope + k * GAP
    if (Math.abs(d) > 0.5) { d = Math.sign(d) * 0.5; k = 0 }
    xs.push(xs[xs.length - 1] + d * GAP); dxs.push(d); ks.push(k)
  }
  const a = pick()
  return a[n] + (a[n + 1] - a[n]) * (i - n)
}
const roadX = (s: number) => sample(() => xs, s)
const roadDX = (s: number) => sample(() => dxs, s)
const roadCurve = (s: number) => sample(() => ks, s)
const roadY = (s: number) => 1.6 * Math.sin(s / 60 + phase0) + 0.6 * Math.sin(s / 27 + phase0 * 2) // smooth hills, no jumps

const HANDLING = {
  casual: { label: 'Casual', steer: 11, grip: 9, push: 0.22, top: 40 },
  sport: { label: 'Sport', steer: 13, grip: 7, push: 0.4, top: 50 },
  drift: { label: 'Drift', steer: 15, grip: 3.5, push: 0.4, top: 46 },
}
type Handling = keyof typeof HANDLING
const KEYS = [
  ['W / ↑', 'Gas'], ['S / ↓', 'Brake'], ['A D / ← →', 'Steer'], ['Shift (hold)', 'Boost'],
  ['Space + steer', 'Drift'], ['C', 'Camera'], ['P / Esc', 'Pause & settings'], ['R', 'Restart'],
]
function loadSettings(_touch: boolean): { handling: Handling; autoGas: boolean } {
  const fallback = { handling: 'casual' as Handling, autoGas: true }
  try {
    const v = JSON.parse(localStorage.getItem('zk:game:racer') || '{}')
    return { handling: v.handling in HANDLING ? v.handling : fallback.handling, autoGas: typeof v.autoGas === 'boolean' ? v.autoGas : true }
  } catch {
    return fallback
  }
}

function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, n: number) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d')!, size)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
const speckle = (base: string, n: number, alpha: number) => (c: CanvasRenderingContext2D, size: number) => {
  c.fillStyle = base
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < n; i++) {
    c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},${Math.random() * alpha})`
    c.fillRect(Math.random() * size, Math.random() * size, 2, 2)
  }
}

/** Normal map from a texture's brightness (Sobel). */
function normalFrom(src: THREE.CanvasTexture, strength = 2) {
  const img = src.image as HTMLCanvasElement, n = img.width
  const d = img.getContext('2d')!.getImageData(0, 0, n, n).data
  const h = (x: number, y: number) => d[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255
  const t = canvasTex(n, (c) => {
    const out = c.createImageData(n, n)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const dx = (h(x - 1, y) - h(x + 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength
        const l = Math.hypot(dx, dy, 1)
        out.data.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * n + x) * 4)
      }
    c.putImageData(out, 0, 0)
  })
  t.colorSpace = THREE.NoColorSpace
  return t
}
/** Baked ambient occlusion: darker vertices near the bottom. */
function bakeAO(geo: THREE.BufferGeometry) {
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox!, p = geo.attributes.position
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) col.fill(0.45 + 0.55 * ((p.getY(i) - min.y) / (max.y - min.y)), i * 3, i * 3 + 3)
  return geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
}
// Speed blur + colour grade in a single pass
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, blur: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float blur; varying vec2 vUv;
    void main() { vec2 d = vUv - vec2(0.5, 0.55); float edge = smoothstep(0.15, 0.6, length(d)); vec3 c = vec3(0.0);
      for (int i = 0; i < 8; i++) c += texture2D(tDiffuse, vUv - d * blur * edge * float(i) / 8.0).rgb;
      c /= 8.0;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.12);
      c *= mix(vec3(0.9, 1.0, 1.1), vec3(1.08, 1.0, 0.92), smoothstep(0.15, 0.75, l));
      c = (c - 0.5) * 1.07 + 0.5;
      c *= 1.0 - 0.35 * smoothstep(0.35, 0.8, length(vUv - 0.5));
      gl_FragColor = vec4(c, 1.0); }`,
}

// Procedural evening sky: atmosphere gradient, sun with halo, drifting clouds, early stars
export function makeSky() {
  const uniforms = { sunDir: { value: new THREE.Vector3() }, uTime: { value: 0 } }
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 sunDir; uniform float uTime; varying vec3 v;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(v);
        float h = max(d.y, 0.0), mu = max(dot(d, sunDir), 0.0);
        vec3 sky = mix(vec3(0.22, 0.2, 0.3), vec3(0.015, 0.05, 0.17), pow(h, 0.45));
        sky = mix(sky, vec3(0.95, 0.36, 0.1), exp(-h * 7.0) * (0.35 + 0.65 * pow(mu, 3.0)));
        sky += vec3(1.0, 0.55, 0.2) * (pow(mu, 12.0) * 0.25 + pow(mu, 300.0) * 1.2);
        sky += step(0.9975, hash(floor(d.xz / (d.y + 0.3) * 260.0))) * smoothstep(0.35, 0.8, h) * 0.6;
        float disc = smoothstep(0.99925, 0.99955, mu);
        sky = mix(sky, vec3(9.0, 5.5, 2.5), disc);
        vec2 uv = d.xz / (h + 0.12) * 1.3 + vec2(uTime * 0.008, 0.0);
        float c = smoothstep(0.48, 0.78, fbm(uv)) * smoothstep(0.02, 0.15, h);
        vec3 cloud = mix(vec3(0.09, 0.07, 0.14), vec3(1.1, 0.5, 0.25), pow(mu, 4.0) * 0.8 + exp(-h * 5.0) * 0.4);
        cloud += vec3(1.2, 0.7, 0.35) * pow(mu, 40.0) * (1.0 - smoothstep(0.55, 0.85, fbm(uv)));
        gl_FragColor = vec4(mix(sky, cloud, c * 0.85), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  return { mesh, uniforms }
}
/** Direction of the sun; swings as the road heading changes. */
export function sunAt(out: THREE.Vector3, heading: number) {
  const az = -0.28 - heading, el = 0.21
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
}

function makeCarFactory(envMap: THREE.Texture | null) {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
  const flake = canvasTex(128, (c, n) => {
    speckle('#e8e8e8', 900, 0.18)(c, n)
    c.fillStyle = '#777'
    c.fillRect(0, 62, n, 2) // panel seam
  })
  const tread = canvasTex(64, (c) => {
    speckle('#1b1d22', 200, 0.2)(c, 64)
    c.fillStyle = '#050506'
    for (let x = 0; x < 64; x += 8) c.fillRect(x, 0, 3, 64)
  })
  tread.repeat.set(3, 1)

  const profile = new THREE.Shape()
  profile.moveTo(-2.15, 0.22)
  profile.lineTo(-2.1, 0.44)
  profile.quadraticCurveTo(-1.55, 0.62, -0.9, 0.66)
  profile.quadraticCurveTo(0, 0.78, 1.85, 0.76)
  profile.lineTo(2.12, 0.24)
  profile.closePath()
  const body = new THREE.ExtrudeGeometry(profile, { depth: 1.56, bevelThickness: 0.16, bevelSize: 0.12, bevelSegments: 2, curveSegments: 10 })
  body.center()
  body.rotateY(Math.PI / 2)

  const box = new THREE.BoxGeometry(1, 1, 1)
  const cabin = new THREE.SphereGeometry(0.76, 20, 12).scale(0.95, 0.5, 1.4)
  const tire = new THREE.CylinderGeometry(0.39, 0.39, 0.32, 18).rotateZ(Math.PI / 2)
  const rim = new THREE.CylinderGeometry(0.23, 0.23, 0.34, 10).rotateZ(Math.PI / 2)

  const glass = std({ color: '#0b1526', roughness: 0.2, metalness: 0.3, envMap, envMapIntensity: 0.5 })
  const trim = std({ color: '#161a22', roughness: 0.7 })
  const alloy = std({ color: '#aab4c3', roughness: 0.4, metalness: 0.6, envMap, envMapIntensity: 0.4 })
  const rubber = std({ map: tread, roughness: 0.9 })
  const head = std({ color: '#fff7ed', emissive: '#fed7aa', emissiveIntensity: 0.8 })
  const tail = std({ color: '#f43f5e', emissive: '#f43f5e', emissiveIntensity: 0.8 })
  const paints = new Map<string, THREE.Material>()

  const buildVehicle = (kind: 'sport' | 'sedan' | 'truck' | 'bike', color: string) => {
    let paint = paints.get(color)
    if (!paint) paints.set(color, (paint = std({ color, map: flake, roughness: 0.42, metalness: 0.25, envMap, envMapIntensity: 0.35 })))
    const car = new THREE.Group()
    car.rotation.order = 'YXZ'
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
      const mesh = new THREE.Mesh(g, m)
      mesh.position.set(x, y, z)
      mesh.scale.set(sx, sy, sz)
      mesh.castShadow = true
      car.add(mesh)
      return mesh
    }
    const makeWheel = (x: number, y: number, z: number, rScale = 1, wScale = 1) => {
      const w = new THREE.Group()
      w.position.set(x, y, z)
      w.scale.set(wScale, rScale, rScale)
      w.add(new THREE.Mesh(tire, rubber), new THREE.Mesh(rim, alloy))
      const spoke = new THREE.Mesh(box, trim)
      spoke.scale.set(0.36, 0.06, 0.4)
      w.add(spoke)
      car.add(w)
      return w
    }

    if (kind === 'truck') {
      // Heavy 6-wheel cargo truck
      add(box, paint, 0, 1.35, -1.75, 2.15, 1.65, 1.75) // cab
      add(box, glass, 0, 1.62, -2.6, 1.85, 0.65, 0.08) // windshield
      add(box, alloy, 0, 0.85, -2.65, 1.5, 0.55, 0.08) // chrome grille
      add(box, std({ color: '#e2e8f0', roughness: 0.55 }), 0, 1.85, 0.85, 2.28, 2.35, 3.4) // cargo trailer
      add(box, paint, 0, 1.85, 0.85, 2.31, 0.35, 3.42) // side stripe
      for (const x of [-0.95, 0.95]) {
        add(box, alloy, x, 2.35, -0.95, 0.1, 1.3, 0.1) // exhaust stacks
        add(box, head, x * 0.85, 0.72, -2.66, 0.32, 0.16, 0.05)
        add(box, tail, x * 0.95, 0.85, 2.58, 0.38, 0.16, 0.05)
      }
      const wheels = [
        [-1.08, 0.44, -1.8], [1.08, 0.44, -1.8],
        [-1.08, 0.44, 0.35], [1.08, 0.44, 0.35],
        [-1.08, 0.44, 1.75], [1.08, 0.44, 1.75],
      ].map(([x, y, z]) => makeWheel(x, y, z, 1.12, 1.1))
      return { car, wheels, halfW: 1.25, halfL: 2.7 }
    }

    if (kind === 'bike') {
      // Sculpted bicycle / street cycle with rider
      const frame = add(box, paint, 0, 0.65, 0, 0.14, 0.35, 1.45)
      frame.rotation.x = 0.08
      const fork = add(box, alloy, 0, 0.72, -0.62, 0.18, 0.78, 0.09)
      fork.rotation.x = -0.32
      add(box, trim, 0, 1.08, -0.5, 0.72, 0.06, 0.08) // handlebars
      add(box, trim, 0, 0.88, 0.2, 0.22, 0.09, 0.38) // saddle
      add(box, head, 0, 0.88, -0.7, 0.16, 0.14, 0.08)
      add(box, tail, 0, 0.82, 0.75, 0.14, 0.1, 0.06)
      // Rider torso & helmet
      const torso = add(box, std({ color: '#1e293b', roughness: 0.7 }), 0, 1.24, 0.05, 0.38, 0.52, 0.28)
      torso.rotation.x = 0.35
      add(new THREE.SphereGeometry(0.18, 12, 10), paint, 0, 1.6, -0.08)
      const wheels = [makeWheel(0, 0.36, -0.78, 0.9, 0.32), makeWheel(0, 0.36, 0.76, 0.9, 0.32)]
      return { car, wheels, halfW: 0.65, halfL: 1.15 }
    }

    // Sport or Sedan car
    const isSport = kind === 'sport'
    add(body, paint, 0, 0.58, 0, isSport ? 1 : 0.98, isSport ? 1 : 1.12, 1)
    add(cabin, glass, 0, isSport ? 0.9 : 0.98, 0.15, 1, isSport ? 1 : 1.15, isSport ? 1 : 1.1)
    add(box, paint, 0, isSport ? 1.24 : 1.34, 0.25, 0.95, 0.07, isSport ? 0.9 : 1.15)
    add(box, trim, 0, 0.27, -2.02, 1.94, 0.1, 0.5)
    if (isSport) {
      add(box, trim, 0, 1.12, 1.95, 1.98, 0.06, 0.38)
      for (const x of [-0.55, 0.55]) add(box, trim, x, 0.97, 1.92, 0.07, 0.3, 0.2)
    }
    for (const x of [-1.02, 1.02]) add(box, paint, x, 0.95, -0.55, 0.22, 0.13, 0.2)
    for (const x of [-0.6, 0.6]) {
      add(box, head, x, 0.55, -2.2, 0.42, 0.11, 0.05)
      add(box, tail, x, 0.66, 2.19, 0.48, 0.1, 0.05)
    }
    const wheels = [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.34], [0.96, 1.34]].map(([x, z]) => makeWheel(x, 0.39, z))
    return { car, wheels, halfW: 1.05, halfL: 2.15 }
  }
  return buildVehicle
}

/** GPU particles: motion is computed in the vertex shader, CPU only writes at spawn. */
export function makeParticles(count = 500) {
  const geo = new THREE.BufferGeometry()
  const attr = (n: number) => new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage)
  const pos = attr(3), vel = attr(3), col = attr(3), birth = attr(2)
  for (let i = 0; i < count; i++) birth.setXY(i, -99, 1)
  geo.setAttribute('position', pos).setAttribute('vel', vel).setAttribute('tint', col).setAttribute('birth', birth)
  const uTime = { value: 0 }, uScale = { value: 800 }
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uTime, uScale },
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float uTime, uScale; attribute vec3 vel, tint; attribute vec2 birth; varying vec3 vC; varying float vA;
      void main() { float age = (uTime - birth.x) / birth.y; vA = (age < 0.0 || age > 1.0) ? 0.0 : 1.0 - age; vC = tint;
        vec4 mv = modelViewMatrix * vec4(position + vel * (uTime - birth.x), 1.0);
        gl_Position = projectionMatrix * mv; gl_PointSize = min(128.0, uScale * (0.3 + age * 0.6) / -mv.z); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { float d = length(gl_PointCoord - 0.5);
      if (d > 0.5 || vA <= 0.0) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.15, d)); }`,
  }))
  points.frustumCulled = false
  let next = 0
  const c = new THREE.Color()
  return {
    points,
    uTime,
    uScale,
    emit(x: number, y: number, z: number, color: string, life: number, vz: number) {
      const i = next++ % count
      c.set(color)
      pos.setXYZ(i, x, y, z)
      vel.setXYZ(i, (Math.random() - 0.5) * 1.5, Math.random() * 1.2, vz)
      col.setXYZ(i, c.r, c.g, c.b)
      birth.setXY(i, uTime.value, life)
      pos.needsUpdate = vel.needsUpdate = col.needsUpdate = birth.needsUpdate = true
    },
  }
}

const TRAFFIC_COLORS = ['#2563eb', '#10b981', '#94a3b8', '#eab308', '#8b5cf6', '#f97316']
const LANES = [-4.6, -1.55, 1.55, 4.6]

export function NeonHyperdriveGame({ quality, sound }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => getBestScore('neon-hyperdrive'))
  const [lives, setLives] = useState(3)
  const [speedKmh, setSpeedKmh] = useState(130)
  const [nitro, setNitro] = useState(100)
  const [boostState, setBoostState] = useState<'ready' | 'active' | 'empty'>('ready')
  const [drifting, setDrifting] = useState(false)
  const [camMode, setCamMode] = useState<CamMode>('chase')

  const phaseRef = useRef<'ready' | 'playing' | 'over'>('ready')
  const soundRef = useRef(sound)
  soundRef.current = sound
  const camModeRef = useRef<CamMode>('chase')
  camModeRef.current = camMode

  const audioRef = useRef<RaceAudioEngine | null>(null)
  useEffect(() => {
    audioRef.current?.setEnabled(sound)
  }, [sound])

  const startFnRef = useRef<() => void>(() => {})
  const leftRef = useRef(false)
  const rightRef = useRef(false)
  const gasRef = useRef(false)
  const brakeRef = useRef(false)
  const driftBtnRef = useRef(false)
  const nitroBtnRef = useRef(false)
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  const [settings, setSettings] = useState(() => loadSettings(touch))
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  useEffect(() => {
    try { localStorage.setItem('zk:game:racer', JSON.stringify(settings)) } catch {}
  }, [settings])
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  pausedRef.current = paused

  useEffect(() => {
    const el = mountRef.current
    if (!el) return
    const audio = new RaceAudioEngine()
    audio.setEnabled(soundRef.current)
    audioRef.current = audio

    const ctx = createPbrContext(el, quality, 60)
    const { scene, camera, renderer } = ctx
    scene.environment = null // reflections on car parts only
    renderer.toneMappingExposure = 1
    scene.fog = new THREE.FogExp2('#8a4f55', 0.0085)
    const high = quality === 'ultra'
    const sky = makeSky()
    sunAt(sky.uniforms.sunDir.value, 0)
    scene.add(sky.mesh)
    // Car reflections come from the same sky
    const skyScene = new THREE.Scene()
    skyScene.add(sky.mesh.clone())
    const skyEnv = ctx.pmrem.fromScene(skyScene, 0.02, 0.1, 500)
    const envMap = skyEnv.texture

    // One sun, plus a faint ambient fill so shadowed sides are not black
    scene.add(new THREE.AmbientLight('#8c9ccf', 0.85))
    const sun = new THREE.DirectionalLight('#ffb470', 2.6)
    sun.position.copy(sky.uniforms.sunDir.value).multiplyScalar(60)
    sun.castShadow = high
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 30, bottom: -20 })
    sun.shadow.bias = -0.0005
    scene.add(sun)


    // Road, kerbs, rails and ground are ribbons bent to the track every frame
    const ROWS = 110, STEP = 1.7, BACK = 14
    let dist = 0
    const tmpColor = new THREE.Color()
    const ribbons: (() => void)[] = []
    const ribbon = (x0: number, x1: number, y0: number, y1: number, mat: THREE.MeshStandardMaterial, tint: (s: number) => string) => {
      const geo = new THREE.BufferGeometry()
      const p = new THREE.BufferAttribute(new Float32Array(ROWS * 6), 3)
      const uv = new THREE.BufferAttribute(new Float32Array(ROWS * 4), 2)
      const col = new THREE.BufferAttribute(new Float32Array(ROWS * 6), 3)
      const index: number[] = []
      for (let i = 0; i < ROWS - 1; i++) {
        const a = i * 2
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
      geo.setIndex(index)
      geo.setAttribute('position', p).setAttribute('uv', uv).setAttribute('color', col)
      mat.vertexColors = true
      mat.side = THREE.DoubleSide
      const mesh = new THREE.Mesh(geo, mat)
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      scene.add(mesh)
      ribbons.push(() => {
        const first = Math.floor((dist - BACK) / STEP) * STEP // fixed samples, so no shimmer
        const base = roadX(dist), slope = roadDX(dist), y = roadY(dist)
        for (let i = 0; i < ROWS; i++) {
          const s = first + i * STEP
          const x = roadX(s) - base - slope * (s - dist)
          const h = roadY(s) - y
          p.setXYZ(i * 2, x + x0, h + y0, dist - s)
          p.setXYZ(i * 2 + 1, x + x1, h + y1, dist - s)
          uv.setXY(i * 2, 0, (s % 1200) / 12)
          uv.setXY(i * 2 + 1, 1, (s % 1200) / 12)
          tmpColor.set(tint(s))
          col.setXYZ(i * 2, tmpColor.r, tmpColor.g, tmpColor.b)
          col.setXYZ(i * 2 + 1, tmpColor.r, tmpColor.g, tmpColor.b)
        }
        p.needsUpdate = uv.needsUpdate = col.needsUpdate = true
        geo.computeVertexNormals()
      })
    }
    const asphalt = canvasTex(256, (c, n) => {
      speckle('#4a4d55', 5000, 0.35)(c, n)
      c.fillStyle = '#e8d9b0'
      for (const u of [0.29, 0.5, 0.71]) c.fillRect(u * n - 2, 0, 4, n * 0.5)
      c.fillRect(6, 0, 4, n)
      c.fillRect(n - 10, 0, 4, n)
    })
    const surface = (map?: THREE.Texture, roughness = 0.9, bump = 0) => new THREE.MeshStandardMaterial({
      map: map ?? null,
      normalMap: map && bump ? normalFrom(map as THREE.CanvasTexture, bump) : null,
      roughness,
    })
    ribbon(-7.5, 7.5, 0, 0, surface(asphalt, 0.85, 0.5), () => '#ffffff')
    const kerbTint = (s: number) => (Math.floor(s / 3.4) % 2 ? '#dc2626' : '#e2e8f0')
    ribbon(-8.2, -7.5, 0.06, 0.06, surface(undefined, 0.6), kerbTint)
    ribbon(7.5, 8.2, 0.06, 0.06, surface(undefined, 0.6), kerbTint)
    ribbon(-8.4, -8.4, 0, 0.7, surface(undefined, 0.45), () => '#64748b')
    ribbon(8.4, 8.4, 0, 0.7, surface(undefined, 0.45), () => '#64748b')
    const grass = canvasTex(128, speckle('#2f4a37', 2500, 0.3))
    grass.repeat.set(6, 1)
    ribbon(-30, -8.4, -0.05, -0.05, surface(grass, 1, 1), () => '#ffffff')
    ribbon(-42, -30, -9, -0.05, surface(grass.clone(), 1, 1), () => '#ffffff') // bank down to the lake
    ribbon(8.4, 90, -0.05, -0.05, surface(grass.clone(), 1, 1), () => '#ffffff')

    // Lake: a real planar reflection needs a flat surface, so it is water, not the hilly road
    const waterGeo = new THREE.PlaneGeometry(130, 260)
    const water: THREE.Mesh = high
      ? new Reflector(waterGeo, { textureWidth: 512, textureHeight: 256, color: 0x5f6f80, clipBias: 0.003 })
      : new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({ color: '#14283a', roughness: 0.35 }))
    water.rotation.x = -Math.PI / 2
    water.position.set(-80, 0, -100)
    scene.add(water)

    // Place any object on the track
    const place = (o: THREE.Object3D, s: number, x: number, lift = 0) => {
      const d = s - dist
      o.position.set(roadX(s) - roadX(dist) - roadDX(dist) * d + x, roadY(s) - roadY(dist) + lift, -d)
    }

    // Procedural scenery, all GPU instanced
    const COUNT = 28
    const dummy = new THREE.Object3D()
    const windows = canvasTex(128, (c) => {
      c.fillStyle = '#000'
      c.fillRect(0, 0, 128, 128)
      for (let y = 8; y < 120; y += 16)
        for (let x = 8; x < 120; x += 16)
          if ((x * 7 + y * 3) % 5 > 2) {
            c.fillStyle = (x + y) % 3 ? '#fbbf24' : '#38bdf8'
            c.fillRect(x, y, 9, 9)
          }
    })
    const instanced = (geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, n: number) => {
      const m = new THREE.InstancedMesh(geo, mat, n)
      m.frustumCulled = false
      m.castShadow = true
      scene.add(m)
      return m
    }
    // Pine: stacked cones with jagged branch tips
    const tiers = [0, 1, 2, 3].map((t) => {
      const cone = new THREE.ConeGeometry(1.8 - t * 0.36, 1.9, 11)
      const p = cone.attributes.position
      for (let i = 0; i < p.count; i++)
        if (p.getY(i) < 0) {
          const k = 1 + 0.22 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 5 + t)
          p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k)
        }
      cone.computeVertexNormals()
      return cone.translate(0, 2.7 + t * 0.95, 0)
    })
    const rockGeo = new THREE.IcosahedronGeometry(0.8, 1)
    const rp = rockGeo.attributes.position
    for (let i = 0; i < rp.count; i++) {
      const k = 1 + 0.3 * Math.sin(rp.getX(i) * 9 + rp.getY(i) * 7 + rp.getZ(i) * 5)
      rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.7, rp.getZ(i) * k)
    }
    rockGeo.computeVertexNormals()
    const bark = canvasTex(64, speckle('#6b4630', 700, 0.4))
    const leaves = canvasTex(64, speckle('#2c6b42', 900, 0.45))
    const concrete = canvasTex(128, speckle('#39435c', 1800, 0.25))
    const trunks = instanced(new THREE.CylinderGeometry(0.2, 0.36, 2.4, 8).translate(0, 1.2, 0), surface(bark, 1, 4), COUNT * 2)
    const crowns = instanced(bakeAO(mergeGeometries(tiers)), Object.assign(surface(leaves, 0.95, 3), { vertexColors: true }), COUNT * 2)
    const rocks = instanced(rockGeo, surface(concrete, 0.95, 5), COUNT)
    const towers = instanced(bakeAO(new THREE.BoxGeometry(6, 1, 6).translate(0, 0.5, 0)), Object.assign(surface(concrete, 0.8, 2), {
      vertexColors: true, emissive: new THREE.Color('#ffffff'), emissiveMap: windows, emissiveIntensity: 1.4,
    }), COUNT)
    const poles = instanced(mergeGeometries([
      new THREE.CylinderGeometry(0.08, 0.12, 5, 6).translate(0, 2.5, 0),
      new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(-0.65, 5, 0),
    ]), surface(undefined, 0.5), COUNT / 2)
    const lamps = instanced(new THREE.BoxGeometry(0.5, 0.14, 0.28).translate(-1.3, 4.92, 0),
      new THREE.MeshStandardMaterial({ emissive: '#ffd9a0', emissiveIntensity: 3 }), COUNT / 2)
    const setInstance = (m: THREE.InstancedMesh, i: number, s: number, x: number, sy: number, y?: number) => {
      place(dummy, s, x)
      if (y !== undefined) dummy.position.y = y
      dummy.scale.set(1, sy, 1)
      dummy.rotation.y = m === rocks ? s + i : 0
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    }
    const all = [trunks, crowns, rocks, towers, poles, lamps]
    const updateScenery = () => {
      water.position.y = -5 - roadY(dist)
      const first = Math.floor((dist - BACK) / 13)
      for (let j = 0; j < COUNT; j++) {
        const k = first + j, id = ((k % COUNT) + COUNT) % COUNT, a = Math.abs(k)
        const sy = 0.85 + (a % 4) * 0.13
        setInstance(trunks, id, k * 13, 11 + (a % 3), sy)
        setInstance(crowns, id, k * 13, 11 + (a % 3), sy)
        setInstance(trunks, id + COUNT, k * 13 + 5, -12 - ((a * 7) % 15), sy)
        setInstance(crowns, id + COUNT, k * 13 + 5, -12 - ((a * 7) % 15), sy)
        setInstance(rocks, id, k * 13 + 6, 15 + (a % 5), sy)
        const left = id % 2 === 0
        setInstance(towers, id, k * 13, left ? -48 - (a % 7) : 27, 9 + ((a * 5) % 17), left ? water.position.y : undefined)
        if (left) {
          setInstance(poles, id / 2, k * 13, 9, 1)
          setInstance(lamps, id / 2, k * 13, 9, 1)
        }
      }
      for (const m of all) m.instanceMatrix.needsUpdate = true
    }

    const buildCar = makeCarFactory(envMap)
    const { car, wheels } = buildCar('sport', '#d9163c')
    scene.add(car)
    const fx = makeParticles()
    scene.add(fx.points)

    // Pickups: sculpted 3D Jerrycan Fuel Tank & Neon Turbo Booster Gate
    const canPaint = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#7f1d1d', emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.25 })
    const metalMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.85 })
    const capMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#d97706', emissiveIntensity: 0.5, roughness: 0.3 })
    const makeCan = () => {
      const g = new THREE.Group()
      const addPart = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
        const mesh = new THREE.Mesh(geo, m)
        mesh.position.set(x, y, z)
        mesh.rotation.z = rz
        mesh.castShadow = true
        g.add(mesh)
        return mesh
      }
      addPart(new THREE.BoxGeometry(0.86, 1.05, 0.44), canPaint, 0, 0.1, 0) // tank body
      addPart(new THREE.BoxGeometry(0.55, 0.12, 0.16), canPaint, -0.1, 0.72, 0) // top handle
      addPart(new THREE.BoxGeometry(0.14, 0.18, 0.16), canPaint, -0.32, 0.62, 0)
      const spout = addPart(new THREE.CylinderGeometry(0.06, 0.08, 0.36, 10), metalMat, 0.32, 0.72, 0, -0.45) // angled nozzle
      spout.position.y = 0.72
      addPart(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10), capMat, 0.42, 0.86, 0, -0.45)
      // X-emboss ribs on front/back
      for (const z of [-0.23, 0.23]) {
        addPart(new THREE.BoxGeometry(0.56, 0.07, 0.04), metalMat, 0, 0.1, z, 0.65)
        addPart(new THREE.BoxGeometry(0.56, 0.07, 0.04), metalMat, 0, 0.1, z, -0.65)
      }
      return g
    }

    const chevrons = canvasTex(64, (c) => {
      c.fillStyle = '#3b0764'
      c.fillRect(0, 0, 64, 64)
      c.strokeStyle = '#22d3ee'
      c.lineWidth = 8
      for (const y of [8, 32]) {
        c.beginPath()
        c.moveTo(8, y + 20)
        c.lineTo(32, y)
        c.lineTo(56, y + 20)
        c.stroke()
      }
    })
    const padGeo = new THREE.PlaneGeometry(2.5, 4.4).rotateX(-Math.PI / 2)
    const padMat = new THREE.MeshBasicMaterial({ map: chevrons })
    const railGlow = new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 2.2 })
    const makeBoosterPad = () => {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(padGeo, padMat))
      for (const x of [-1.25, 1.25]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 4.4), railGlow)
        rail.position.set(x, 0.11, 0)
        g.add(rail)
      }
      return g
    }

    interface Traffic {
      obj: THREE.Group
      wheels: THREE.Group[]
      s: number
      lane: number
      x: number
      open: number[]
      timer: number
      baseSpeed: number
      phase: number
      halfW: number
      halfL: number
      hit: boolean
    }
    interface Pickup { obj: THREE.Object3D; s: number; x: number; kind: 'can' | 'pad' }
    let traffic: Traffic[] = []
    let pickups: Pickup[] = []
    let nextSpawn = 0
    let free = 1 // the lane guaranteed to stay open
    const MAX_TRAFFIC = 10
    const VEHICLE_POOL: ('sport' | 'sedan' | 'truck' | 'bike')[] = ['sport', 'sedan', 'truck', 'bike', 'sedan', 'sport']
    const spawn = (s: number, hardness: number) => {
      if (traffic.length >= MAX_TRAFFIC) return
      const prev = free
      if (Math.random() < 0.65) free = THREE.MathUtils.clamp(free + (Math.random() < 0.5 ? -1 : 1), 0, 3)
      const open = [prev, free]
      const lanes = [0, 1, 2, 3]
        .filter((l) => !open.includes(l) && !traffic.some((t) => t.lane === l && Math.abs(t.s - s) < 22))
        .sort(() => Math.random() - 0.5)
      // Lock max car density: never clutter/flood lanes; difficulty comes from car movement instead
      const n = Math.min(lanes.length, 1 + (Math.random() < Math.min(0.42, hardness * 0.45) ? 1 : 0))
      for (const lane of lanes.slice(0, n)) {
        if (traffic.length >= MAX_TRAFFIC) break
        const kind = VEHICLE_POOL[Math.floor(Math.random() * VEHICLE_POOL.length)]
        const col = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)]
        const { car: obj, wheels, halfW, halfL } = buildCar(kind, col)
        scene.add(obj)
        const baseSpeed = kind === 'truck' ? 13 + Math.random() * 4 : kind === 'bike' ? 17 + Math.random() * 8 : 17 + Math.random() * 10
        traffic.push({
          obj, wheels, s, lane, x: LANES[lane], open,
          timer: 3.2 + Math.random() * 2.5,
          baseSpeed,
          phase: Math.random() * Math.PI * 2,
          halfW,
          halfL,
          hit: false,
        })
      }
      if (Math.random() < 0.45) {
        const kind = Math.random() < 0.62 ? 'can' : 'pad'
        const item = kind === 'can' ? makeCan() : makeBoosterPad()
        scene.add(item)
        pickups.push({ obj: item, s: s + 12, x: LANES[free], kind })
      }
    }

    let carX = 0, speed = 34, score = 0, fuel = 100, empty = false
    let pad = 0, lifeCount = 3, invuln = 0, shake = 0, vx = 0, hudAt = 0
    const keys = new Set<string>()

    const reset = () => {
      traffic.forEach((t) => scene.remove(t.obj))
      pickups.forEach((b) => scene.remove(b.obj))
      traffic = []
      pickups = []
      newTrack()
      dist = 0
      nextSpawn = 45
      free = 1
      carX = 0; speed = 34; score = 0; fuel = 100; empty = false
      pad = 0; lifeCount = 3; invuln = 0; shake = 0; vx = 0
      setPaused(false)
      setScore(0); setLives(3); setNitro(100); setBoostState('ready'); setDrifting(false)
    }
    startFnRef.current = () => {
      try {
        audio.start()
        if (soundRef.current) playTone(520, 0.12, 'sawtooth', 0.07)
      } catch {}
      reset()
      phaseRef.current = 'playing'
      setPhase('playing')
    }

    const release = () => {
      keys.clear()
      for (const r of [leftRef, rightRef, gasRef, brakeRef, nitroBtnRef, driftBtnRef]) r.current = false
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      keys.add(e.code)
      if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat && phaseRef.current === 'playing') setPaused((v) => !v)
      if (e.code === 'KeyR' && !e.repeat) startFnRef.current()
      if (e.code === 'KeyC' && !e.repeat) setCamMode((m) => CAM_ORDER[(CAM_ORDER.indexOf(m) + 1) % CAM_ORDER.length])
      if (e.code === 'Enter' && phaseRef.current !== 'playing') startFnRef.current()
    }
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', release)

    const ro = new ResizeObserver(() => {
      const w = Math.max(el.clientWidth, 320), h = Math.max(el.clientHeight, 240)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      composer?.setSize(w, h)
    })
    ro.observe(el)

    // High only: bloom, speed blur and colour grade
    const size = renderer.getSize(new THREE.Vector2())
    const composer = high ? new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 2 })) : null
    const grade = new ShaderPass(GradeShader)
    const bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.45, 0.4, 0.85)
    if (composer) {
      composer.addPass(new RenderPass(scene, camera))
      composer.addPass(bloom)
      composer.addPass(new OutputPass())
      composer.addPass(grade)
    }

    const camTarget = new THREE.Vector3()
    let last = performance.now(), raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.05)
      last = now
      if (pausedRef.current) {
        audio.update(false, 0, false, false)
        return
      }
      fx.uScale.value = renderer.domElement.height
      fx.uTime.value += dt
      const playing = phaseRef.current === 'playing'
      const down = (...k: string[]) => k.some((c) => keys.has(c))
      const dir = !playing ? 0 :
        (down('ArrowRight', 'KeyD') || rightRef.current ? 1 : 0) - (down('ArrowLeft', 'KeyA') || leftRef.current ? 1 : 0)
      const car_ = HANDLING[settingsRef.current.handling]
      const drift = playing && dir !== 0 && speed > 12 && (down('Space') || driftBtnRef.current)

      // Boost: hold to burn gas; an empty tank must reach 20 before it fires again
      const held = playing && (down('ShiftLeft', 'ShiftRight') || nitroBtnRef.current)
      if (fuel <= 0) empty = true
      if (fuel >= 20) empty = false
      const burning = held && !empty
      if (burning) {
        fuel = Math.max(0, fuel - 30 * dt)
      } else if (playing) {
        fuel = Math.min(100, fuel + (drift ? 18 : 7) * dt)
      }
      const boosting = burning || pad > 0
      pad = Math.max(0, pad - dt)

      // Physics: engine, drag, brakes, gravity on slopes, tyre grip and rails
      const braking = playing && (down('ArrowDown', 'KeyS') || brakeRef.current)
      const gas = playing && !braking && (settingsRef.current.autoGas || down('ArrowUp', 'KeyW') || gasRef.current)
      const slope = (roadY(dist + 1) - roadY(dist - 1)) / 2
      if (!playing) speed = 10
      else {
        if (gas || boosting) speed += (boosting ? 30 : 20) * (1 - speed / (car_.top + (boosting ? 20 : 0))) * dt
        else speed -= (3 + speed * 0.08) * dt
        if (braking) speed -= 28 * dt
        speed = Math.max(0, speed - 9.8 * slope * dt)
      }
      dist += speed * dt
      const ground = roadY(dist)
      const curve = roadCurve(dist)
      const want = dir * car_.steer * Math.min(1, speed / 12) * (drift ? 1.25 : 1)
      vx += (want - vx) * Math.min(1, car_.grip * (drift ? 0.5 : 1) * dt)
      carX += (vx - (playing ? curve * speed * speed * car_.push : 0)) * dt
      if (Math.abs(carX) > 6.3) {
        const side = Math.sign(carX)
        carX = side * 6.3
        vx = -side * 3
        speed -= speed * 0.5 * dt
        fx.emit(side * 7.4, 0.5, 0, '#fbbf24', 0.35, 10)
      }
      if (!playing) carX *= 0.95
      const lift = 0
      car.position.set(carX, lift, 0)
      car.rotation.y += (-vx * (drift ? 0.035 : 0.012) - car.rotation.y) * 0.2
      car.rotation.z += (vx * 0.008 + curve * speed * speed * 0.004 - car.rotation.z) * 0.1 // body roll
      car.rotation.x += (Math.atan(slope) - car.rotation.x) * 0.2
      for (const w of wheels) w.rotation.x -= speed * dt * 2

      invuln = Math.max(0, invuln - dt)
      shake = Math.max(0, shake - dt)
      car.visible = invuln <= 0 || Math.floor(now / 80) % 2 === 0

      if (playing && gas && Math.random() < 0.5) fx.emit(carX - 0.5, 0.4, 2.3, '#9ca3af', 0.45, 6)
      if (boosting)
        for (const x of [-0.45, 0.45])
          fx.emit(carX + x, lift + 0.45, 2.3, Math.random() < 0.5 ? '#38bdf8' : '#e0f2fe', 0.3, 7)
      if (drift)
        for (const x of [-0.9, 0.9]) fx.emit(carX + x, lift + 0.2, 1.5, '#cbd5e1', 0.6, 8)

      const intensity = Math.min(1, score / 4500)
      while (playing && dist + 165 > nextSpawn) {
        spawn(nextSpawn, Math.min(0.45, intensity))
        // Keep a consistent spawn spacing (locked max density) so cars never form clutters
        nextSpawn += 36
      }
      traffic = traffic.filter((t) => {
        const aheadCar = traffic.find((o) => o !== t && o.lane === t.lane && o.s > t.s && o.s - t.s < 16)
        const dynSpeed = Math.max(10, t.baseSpeed + intensity * 8 + Math.sin(now * 0.002 + t.phase) * (1.2 + intensity * 4))
        const behind = dist - t.s
        const cappedSpeed = aheadCar ? Math.min(dynSpeed, aheadCar.baseSpeed) : dynSpeed
        const v = behind > 0 && behind < 9 && Math.abs(t.x - carX) < 1.9 ? Math.min(cappedSpeed, speed) : cappedSpeed
        t.s += v * dt
        t.timer -= dt
        // Calm at start; lane switches and overtakes ramp up smoothly with intensity
        if ((t.timer <= 0 || (aheadCar && intensity > 0.25)) && t.s - dist > 28) {
          t.timer = Math.max(0.85, 3.6 - intensity * 2.4) + Math.random() * 1.8
          const dirChoices = [t.lane - 1, t.lane + 1].filter((c) => c >= 0 && c <= 3)
          const clearLane = dirChoices
            .sort(() => Math.random() - 0.5)
            .find((c) => !traffic.some((o) => o !== t && o.lane === c && Math.abs(o.s - t.s) < 18))
          if (clearLane !== undefined) t.lane = clearLane
        }
        // Subtle weave at start, snappier lateral movement as intensity climbs
        const weave = Math.sin(now * (0.0014 + intensity * 0.0016) + t.phase) * (0.12 + intensity * 0.42)
        const maxShift = (2.0 + intensity * 3.8) * dt
        const shift = THREE.MathUtils.clamp(LANES[t.lane] + weave - t.x, -maxShift, maxShift)
        t.x += shift
        place(t.obj, t.s, t.x)
        t.obj.rotation.y = -Math.atan(roadDX(t.s) - roadDX(dist)) - (dt ? shift / dt : 0) * 0.08
        t.obj.rotation.x = Math.atan((roadY(t.s + 2) - roadY(t.s - 2)) / 4)
        for (const w of t.wheels) w.rotation.x -= dynSpeed * dt * 2
        const near = Math.abs(t.s - dist) < (1.8 + t.halfL) && Math.abs(t.x - carX) < (0.9 + t.halfW) && lift < 1.2
        if (playing && near && !t.hit && invuln <= 0) {
          t.hit = true
          audio.crash()
          setLives(--lifeCount)
          invuln = 1.6
          shake = 0.4
          speed *= 0.5
          vx = Math.sign(carX - t.x || 1) * 9
          for (let i = 0; i < 40; i++) fx.emit((carX + t.x) / 2, 0.7, -1, i % 2 ? '#fbbf24' : '#f97316', 0.5, 4 + Math.random() * 12)
          if (lifeCount <= 0) {
            phaseRef.current = 'over'
            setPhase('over')
            setDrifting(false)
            setScore(Math.floor(score))
            setBest(saveBestScore('neon-hyperdrive', score))
            void (async () => {
              const ev = await fetchNyGauntletEvent()
              const now = Date.now()
              if (!ev || ev.status !== 'active' || !ev.ends_at) return
              if (ev.starts_at && now < new Date(ev.starts_at).getTime()) return
              if (now >= new Date(ev.ends_at).getTime()) return
              const { data: { session } } = await supabase.auth.getSession()
              const uid = session?.user?.id
              if (!uid || ev.excluded_user_ids?.includes(uid)) return
              await addCumulativeGameScore(ev.game_id, Math.floor(score))
            })()
          }
        }
        if (t.s - dist > -14 && t.s - dist < 230) return true
        scene.remove(t.obj)
        return false
      })
      pickups = pickups.filter((b) => {
        place(b.obj, b.s, b.x, b.kind === 'can' ? 1 : 0.08)
        if (b.kind === 'can') b.obj.rotation.y += dt * 2
        else b.obj.rotation.x = Math.atan((roadY(b.s + 2) - roadY(b.s - 2)) / 4)
        const got = playing && Math.abs(b.s - dist) < 2.5 && Math.abs(b.x - carX) < 1.6 && lift < 1.5
        if (got) {
          if (b.kind === 'can') {
            fuel = Math.min(100, fuel + 35)
          } else pad = 1.6
          score += 25
          audio.boost()
        }
        if (!got && b.s - dist > -14) return true
        scene.remove(b.obj)
        return false
      })

      if (playing) {
        score += speed * dt * 0.5
        if (now - hudAt > 100) { // React updates 10x/s, not every frame
          hudAt = now
          setScore(Math.floor(score))
          setSpeedKmh(Math.round(speed * 3.6))
          setNitro(Math.round(fuel))
          setBoostState(empty ? 'empty' : boosting ? 'active' : 'ready')
          setDrifting(drift)
        }
      }
      audio.update(playing, speed, boosting, drift)

      for (const update of ribbons) update()
      updateScenery()
      sunAt(sky.uniforms.sunDir.value, Math.atan(roadDX(dist)))
      sun.position.copy(sky.uniforms.sunDir.value).multiplyScalar(60)
      sky.uniforms.uTime.value += dt

      const mode = camModeRef.current
      const jitter = shake > 0 ? (Math.random() - 0.5) * 0.3 : 0
      if (mode === 'bumper') camera.position.set(carX + jitter, lift + 0.8, -2.4)
      else if (mode === 'hood') camera.position.set(carX + jitter, lift + 1.45, -0.4)
      else if (mode === 'chase') camera.position.lerp(camTarget.set(carX * 0.7 + jitter, 3.1 + lift * 0.6, 7), 0.15)
      else camera.position.set(carX + Math.sin(now * 0.0005) * 5.5, 2.6 + lift, 6)
      sky.mesh.position.copy(camera.position)
      const ahead = mode === 'cinematic' ? 3 : 16
      camera.lookAt(carX + (roadX(dist + ahead) - roadX(dist) - roadDX(dist) * ahead) * 0.6, lift * 0.5 + 0.8 + (roadY(dist + ahead) - ground) * 0.6, -ahead)
      camera.fov += ((boosting ? 72 : 60) - camera.fov) * 0.08
      camera.updateProjectionMatrix()
      if (composer) {
        const want = playing ? (boosting ? 0.11 : Math.max(0, speed - 36) * 0.002) : 0
        grade.uniforms.blur.value += (want - grade.uniforms.blur.value) * 0.1
        composer.render()
      } else renderer.render(scene, camera)
    }

    reset()
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      audio.dispose()
      fx.points.geometry.dispose()
      ;(fx.points.material as THREE.Material).dispose()
      bloom.dispose()
      grade.dispose()
      composer?.dispose()
      if (water instanceof Reflector) water.dispose()
      skyEnv.dispose()
      ctx.dispose()
    }
  }, [quality])

  const hold = (ref: { current: boolean }) => ({
    onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      ref.current = true
    },
    onPointerUp: () => (ref.current = false),
    onPointerCancel: () => (ref.current = false),
    onLostPointerCapture: () => (ref.current = false),
  })
  const pad = 'rounded-2xl border border-white/25 bg-black/55 font-bold text-white active:scale-95'

  return (
    <div style={{ touchAction: 'none' }} className="relative h-full w-full max-w-full select-none overflow-hidden rounded-2xl bg-black">
      <div ref={mountRef} className="h-full w-full max-w-full overflow-hidden [&_canvas]:!h-full [&_canvas]:!w-full [&_canvas]:max-w-full" />

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-1.5 text-white sm:inset-x-4 sm:top-4 sm:gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="rounded-xl border border-white/15 bg-black/55 px-2.5 py-1.5 backdrop-blur-md sm:px-3.5 sm:py-2">
            <div className="text-[9px] font-bold uppercase tracking-widest text-amber-300 sm:text-[10px]">Score</div>
            <div className="font-display text-lg font-black leading-none sm:text-2xl">{score}</div>
          </div>
          {/* 3 Animated Lives */}
          <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/55 px-2 py-2 backdrop-blur-md sm:gap-1.5 sm:px-3 sm:py-2.5">
            {[0, 1, 2].map((i) => {
              const alive = i < lives
              return (
                <Heart
                  key={i}
                  className={cn(
                    'size-3.5 transition-all duration-300 sm:size-4',
                    alive ? 'fill-rose-500 text-rose-400 scale-100 animate-pulse' : 'text-white/20 scale-75',
                  )}
                />
              )
            })}
          </div>
          {drifting && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/20 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300 backdrop-blur-md sm:px-3 sm:py-1.5 sm:text-xs">
              Drifting
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {phase === 'playing' && (
            <button
              type="button"
              onClick={() => setPaused(true)}
              className="pointer-events-auto rounded-xl border border-white/15 bg-black/55 px-2.5 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md sm:px-3 sm:py-2 sm:text-xs"
            >
              ⚙
            </button>
          )}
          <button
            type="button"
            onClick={() => setCamMode((m) => CAM_ORDER[(CAM_ORDER.indexOf(m) + 1) % CAM_ORDER.length])}
            className="pointer-events-auto rounded-xl border border-white/15 bg-black/55 px-2.5 py-1.5 text-[11px] font-semibold text-white/90 backdrop-blur-md transition hover:border-amber-400 sm:px-3 sm:py-2 sm:text-xs"
            title="Switch camera angle (C)"
          >
            {CAM_LABEL[camMode]}
          </button>
          <div className="rounded-xl border border-white/15 bg-black/55 px-2.5 py-1.5 text-right backdrop-blur-md sm:px-3.5 sm:py-2">
            <div className="text-[9px] font-bold uppercase tracking-widest text-rose-400 sm:text-[10px]">Speed</div>
            <div className="font-mono text-xs font-bold sm:text-sm">{speedKmh} <span className="hidden sm:inline">km/h</span></div>
          </div>
          <div className="hidden rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 text-right backdrop-blur-md sm:block">
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/60">Best</div>
            <div className="font-mono text-sm font-bold">{best}</div>
          </div>
        </div>
      </div>

      {/* Centered Booster Gauge (Desktop bottom-center; Mobile above center Boost button) */}
      {phase === 'playing' && !touch && (
        <div className="pointer-events-none absolute bottom-9 left-1/2 w-72 -translate-x-1/2 text-center">
          <div className={cn('mb-1 text-[11px] font-black uppercase tracking-widest drop-shadow', boostState === 'empty' ? 'text-rose-400' : boostState === 'active' ? 'text-white' : 'text-cyan-300')}>
            {boostState === 'empty' ? 'Recharging' : boostState === 'active' ? 'Boosting' : 'Hold Shift to boost'} · {nitro}%
          </div>
          <div className="flex gap-1">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className={cn('h-3 flex-1 -skew-x-12 rounded-sm', nitro <= i * 10 ? 'bg-black/55' : boostState === 'empty' ? 'bg-rose-500' : boostState === 'active' ? 'bg-white shadow-[0_0_8px_#22d3ee]' : 'bg-cyan-400')} />
            ))}
          </div>
        </div>
      )}

      {phase === 'playing' && !touch && (
        <div className="pointer-events-none absolute inset-x-4 bottom-3 text-center text-[11px] text-white/70">
          Auto gas {settings.autoGas ? 'ON' : 'OFF'} · W gas · S brake · A/D steer · Shift boost · Space drift · C camera · P pause · R restart
        </div>
      )}

      {/* Mobile Controls: Left steer on left, Booster in center, Right steer on right (works in landscape & portrait) */}
      {phase === 'playing' && touch && (
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-end justify-between gap-2 sm:inset-x-4 sm:bottom-3">
          <div className="pointer-events-auto flex items-end gap-2">
            <button type="button" {...hold(leftRef)} className={cn(pad, 'size-14 text-xl sm:size-16 sm:text-2xl')}>◀</button>
            <button type="button" {...hold(driftBtnRef)} className={cn(pad, 'h-12 px-3 text-[11px] sm:h-14 sm:px-3.5 sm:text-xs')}>Drift</button>
          </div>

          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            <div className="w-28 text-center sm:w-36">
              <div className={cn('mb-0.5 text-[9px] font-black uppercase tracking-wider drop-shadow', boostState === 'empty' ? 'text-rose-400' : boostState === 'active' ? 'text-white' : 'text-cyan-300')}>
                {boostState === 'empty' ? 'Recharge' : boostState === 'active' ? 'Boosting' : 'Boost'} · {nitro}%
              </div>
              <div className="flex gap-0.5">
                {Array.from({ length: 10 }, (_, i) => (
                  <div key={i} className={cn('h-1.5 flex-1 -skew-x-12 rounded-sm', nitro <= i * 10 ? 'bg-black/55' : boostState === 'empty' ? 'bg-rose-500' : boostState === 'active' ? 'bg-white shadow-[0_0_8px_#22d3ee]' : 'bg-cyan-400')} />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" {...hold(nitroBtnRef)} className={cn(pad, 'h-12 min-w-[84px] bg-cyan-500/40 px-4 text-xs sm:h-14 sm:min-w-[96px]')}>
                {nitro > 0 ? '⚡ Boost' : 'Empty'}
              </button>
              {!settings.autoGas && (
                <button type="button" {...hold(gasRef)} className={cn(pad, 'h-12 bg-emerald-500/35 px-3 text-xs sm:h-14')}>Gas</button>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex items-end gap-2">
            <button type="button" {...hold(brakeRef)} className={cn(pad, 'h-12 bg-rose-500/35 px-3 text-[11px] sm:h-14 sm:px-3.5 sm:text-xs')}>Brake</button>
            <button type="button" {...hold(rightRef)} className={cn(pad, 'size-14 text-xl sm:size-16 sm:text-2xl')}>▶</button>
          </div>
        </div>
      )}

      {(phase !== 'playing' || paused) && (
        <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-black/65 p-3 text-center text-white backdrop-blur-sm sm:p-4">
          <div className="mx-auto w-full max-w-md space-y-2.5 sm:space-y-3">
            <h3 className="font-display text-2xl font-black">{paused ? 'PAUSED' : phase === 'ready' ? 'NEON HYPERDRIVE' : 'RACE OVER'}</h3>
            {phase === 'over' && <p className="text-xs">Score: {score} · Best: {best}</p>}
            <div className="flex justify-center gap-2">
              {(Object.keys(HANDLING) as Handling[]).map((h) => (
                <button key={h} type="button" onClick={() => setSettings({ ...settings, handling: h })} className={cn(pad, 'px-4 py-2 text-xs', settings.handling === h && 'bg-amber-500/60')}>
                  {HANDLING[h].label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setSettings({ ...settings, autoGas: !settings.autoGas })} className={cn(pad, 'px-4 py-2 text-xs')}>
              Auto gas: {settings.autoGas ? 'On' : 'Off'}
            </button>
            {touch ? (
              <p className="text-xs text-white/80">Left thumb: steer. Right thumb: brake, drift (with steering), hold Boost. Red cans refill boost.</p>
            ) : (
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-left text-xs">
                {KEYS.map(([k, what]) => (
                  <div key={k} className="flex justify-between gap-2"><kbd className="font-mono text-amber-300">{k}</kbd><span>{what}</span></div>
                ))}
              </div>
            )}
            <button type="button" onClick={() => (paused ? setPaused(false) : startFnRef.current())} className="rounded-full bg-white px-7 py-2.5 text-sm font-bold text-black">
              {paused ? 'Resume' : phase === 'ready' ? 'Start Race' : 'Race Again'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
