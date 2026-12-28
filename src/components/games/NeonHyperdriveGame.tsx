import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Heart } from 'lucide-react'
import {
  createPbrContext,
  getBestScore,
  playTone,
  RaceAudioEngine,
  saveBestScore,
  type PbrQuality,
} from '../../lib/games/pbrEngine'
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
const roadX = (s: number) => 14 * Math.sin(s / 90) + 7 * Math.sin(s / 41 + 1.7)
const roadDX = (s: number) => (14 / 90) * Math.cos(s / 90) + (7 / 41) * Math.cos(s / 41 + 1.7)
const roadCurve = (s: number) => -(14 / 8100) * Math.sin(s / 90) - (7 / 1681) * Math.sin(s / 41 + 1.7)
const isRamp = (s: number) => s % 220 > 180 && s % 220 < 192
const roadY = (s: number) =>
  2.4 * Math.sin(s / 47) + 0.9 * Math.sin(s / 19) +
  0.07 * Math.sin(s * 1.3) * Math.max(0, Math.sin(s / 31)) + // rough patches
  (isRamp(s) ? ((s % 220) - 180) * 0.19 : 0)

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

  return (color: string) => {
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
    add(body, paint, 0, 0.58, 0)
    add(cabin, glass, 0, 0.9, 0.15)
    add(box, paint, 0, 1.24, 0.25, 0.95, 0.07, 0.9) // roof
    add(box, trim, 0, 0.27, -2.02, 1.94, 0.1, 0.5) // splitter
    add(box, trim, 0, 1.12, 1.95, 1.98, 0.06, 0.38) // wing
    for (const x of [-0.55, 0.55]) add(box, trim, x, 0.97, 1.92, 0.07, 0.3, 0.2)
    for (const x of [-1.02, 1.02]) add(box, paint, x, 0.95, -0.55, 0.22, 0.13, 0.2) // mirrors
    for (const x of [-0.6, 0.6]) {
      add(box, head, x, 0.55, -2.2, 0.42, 0.11, 0.05)
      add(box, tail, x, 0.66, 2.19, 0.48, 0.1, 0.05)
    }
    const wheels = [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.34], [0.96, 1.34]].map(([x, z]) => {
      const w = new THREE.Group()
      w.position.set(x, 0.39, z)
      w.add(new THREE.Mesh(tire, rubber), new THREE.Mesh(rim, alloy))
      const spoke = new THREE.Mesh(box, trim)
      spoke.scale.set(0.36, 0.06, 0.4)
      w.add(spoke)
      car.add(w)
      return w
    })
    return { car, wheels }
  }
}

/** GPU particles: motion is computed in the vertex shader, CPU only writes at spawn. */
function makeParticles(count = 500) {
  const geo = new THREE.BufferGeometry()
  const attr = (n: number) => new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage)
  const pos = attr(3), vel = attr(3), col = attr(3), birth = attr(2)
  for (let i = 0; i < count; i++) birth.setXY(i, -99, 1)
  geo.setAttribute('position', pos).setAttribute('vel', vel).setAttribute('tint', col).setAttribute('birth', birth)
  const uTime = { value: 0 }
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uTime },
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float uTime; attribute vec3 vel, tint; attribute vec2 birth; varying vec3 vC; varying float vA;
      void main() { float age = (uTime - birth.x) / birth.y; vA = (age < 0.0 || age > 1.0) ? 0.0 : 1.0 - age; vC = tint;
        vec4 mv = modelViewMatrix * vec4(position + vel * (uTime - birth.x), 1.0);
        gl_Position = projectionMatrix * mv; gl_PointSize = min(64.0, (90.0 + age * 220.0) / -mv.z); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { float d = length(gl_PointCoord - 0.5);
      if (d > 0.5 || vA <= 0.0) discard; gl_FragColor = vec4(vC, vA * (1.0 - d * 2.0)); }`,
  }))
  points.frustumCulled = false
  let next = 0
  const c = new THREE.Color()
  return {
    points,
    uTime,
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
  const [nitroCap, setNitroCap] = useState(100)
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
  const steerRef = useRef(0)
  const throttleRef = useRef(0)
  const driftBtnRef = useRef(false)
  const nitroBtnRef = useRef(false)

  useEffect(() => {
    const el = mountRef.current
    if (!el) return
    const audio = new RaceAudioEngine()
    audio.setEnabled(soundRef.current)
    audioRef.current = audio

    const ctx = createPbrContext(el, quality, 60)
    const { scene, camera, renderer } = ctx
    const envMap = scene.environment
    scene.environment = null // reflections on car parts only
    renderer.toneMappingExposure = 1
    scene.background = new THREE.Color('#2b1b33')
    scene.fog = new THREE.Fog('#2b1b33', 60, 175)

    // One sun, plus a faint ambient fill so shadowed sides are not black
    scene.add(new THREE.AmbientLight('#8c9ccf', 0.55))
    const sun = new THREE.DirectionalLight('#ffd2a1', 2.4)
    sun.position.set(-18, 24, 12)
    sun.castShadow = quality === 'ultra'
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 30, bottom: -20 })
    sun.shadow.bias = -0.0005
    scene.add(sun)
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshBasicMaterial({ color: '#fdba74', fog: false }))
    sunDisc.position.set(-30, 26, -200)
    scene.add(sunDisc)

    // Road, kerbs, rails and ground are ribbons bent to the track every frame
    const ROWS = 110, STEP = 1.7, BACK = 14
    let dist = 0
    const tmpColor = new THREE.Color()
    const ribbons: (() => void)[] = []
    const ribbon = (x0: number, x1: number, y0: number, y1: number, mat: THREE.MeshLambertMaterial, tint: (s: number) => string) => {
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
    const lambert = (map?: THREE.Texture) => new THREE.MeshLambertMaterial(map ? { map } : {})
    ribbon(-7.5, 7.5, 0, 0, lambert(asphalt), (s) => (isRamp(s) ? '#ffb347' : '#ffffff'))
    const kerbTint = (s: number) => (Math.floor(s / 3.4) % 2 ? '#dc2626' : '#e2e8f0')
    ribbon(-8.2, -7.5, 0.06, 0.06, lambert(), kerbTint)
    ribbon(7.5, 8.2, 0.06, 0.06, lambert(), kerbTint)
    ribbon(-8.4, -8.4, 0, 0.7, lambert(), () => '#64748b')
    ribbon(8.4, 8.4, 0, 0.7, lambert(), () => '#64748b')
    const grass = canvasTex(128, speckle('#2f4a37', 2500, 0.3))
    grass.repeat.set(6, 1)
    ribbon(-60, -8.4, -0.05, -0.05, lambert(grass), () => '#ffffff')
    ribbon(8.4, 60, -0.05, -0.05, lambert(grass.clone()), () => '#ffffff')

    // Place any object on the track
    const place = (o: THREE.Object3D, s: number, x: number, lift = 0) => {
      const d = s - dist
      o.position.set(roadX(s) - roadX(dist) - roadDX(dist) * d + x, roadY(s) - roadY(dist) + lift, -d)
    }

    // Scenery: instanced, 3 draw calls in total
    const COUNT = 28
    const dummy = new THREE.Object3D()
    const windows = canvasTex(128, (c) => {
      c.fillStyle = '#242c3f'
      c.fillRect(0, 0, 128, 128)
      for (let y = 8; y < 120; y += 16)
        for (let x = 8; x < 120; x += 16) {
          c.fillStyle = (x * 7 + y * 3) % 5 > 2 ? '#fbbf24' : '#0b1322'
          c.fillRect(x, y, 9, 9)
        }
    })
    const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const m = new THREE.InstancedMesh(geo, mat, n)
      m.frustumCulled = false
      m.castShadow = true
      scene.add(m)
      return m
    }
    const trunks = instanced(new THREE.CylinderGeometry(0.2, 0.34, 2.4, 7).translate(0, 1.2, 0), new THREE.MeshLambertMaterial({ color: '#6b4630' }), COUNT)
    const crowns = instanced(new THREE.ConeGeometry(1.7, 4.2, 9).translate(0, 4.2, 0), new THREE.MeshLambertMaterial({ map: canvasTex(64, speckle('#2c6b42', 600, 0.4)) }), COUNT)
    const towers = instanced(new THREE.BoxGeometry(6, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ map: windows }), COUNT / 2)
    const setInstance = (m: THREE.InstancedMesh, i: number, s: number, x: number, sy: number) => {
      place(dummy, s, x)
      dummy.scale.set(1, sy, 1)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    }
    const updateScenery = () => {
      const first = Math.floor((dist - BACK) / 13)
      for (let i = 0; i < COUNT; i++) {
        const k = first + Math.floor(i / 2), side = i % 2 ? 1 : -1, slot = ((k % (COUNT / 2)) + COUNT / 2) % (COUNT / 2)
        const id = slot * 2 + (i % 2)
        const x = side * (11 + (Math.abs(k * 7) % 3)), sy = 0.85 + (Math.abs(k) % 4) * 0.12
        setInstance(trunks, id, k * 13, x, sy)
        setInstance(crowns, id, k * 13, x, sy)
        if (i % 2 === 0) setInstance(towers, slot, k * 13 + 6, (slot % 2 ? 1 : -1) * 22, 8 + (Math.abs(k * 5) % 14))
      }
      trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = towers.instanceMatrix.needsUpdate = true
    }

    const buildCar = makeCarFactory(envMap)
    const { car, wheels } = buildCar('#d9163c')
    scene.add(car)
    const fx = makeParticles()
    scene.add(fx.points)

    // Pickups: fuel can (boost gas) and chevron speed pad
    const red = new THREE.MeshLambertMaterial({ color: '#ef4444', emissive: '#7f1d1d' })
    const metal = new THREE.MeshLambertMaterial({ color: '#e2e8f0' })
    const makeCan = () => {
      const g = new THREE.Group()
      const part = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
        mesh.position.set(x, y, 0)
        g.add(mesh)
      }
      part(0.9, 1.1, 0.45, red, 0, 0)
      part(0.45, 0.12, 0.18, red, -0.15, 0.72)
      part(0.22, 0.28, 0.22, metal, 0.3, 0.68)
      part(0.92, 0.18, 0.47, metal, 0, 0)
      return g
    }
    const chevrons = canvasTex(64, (c) => {
      c.fillStyle = '#4c1d95'
      c.fillRect(0, 0, 64, 64)
      c.strokeStyle = '#67e8f9'
      c.lineWidth = 8
      for (const y of [8, 32]) {
        c.beginPath()
        c.moveTo(8, y + 20)
        c.lineTo(32, y)
        c.lineTo(56, y + 20)
        c.stroke()
      }
    })
    const padGeo = new THREE.PlaneGeometry(2.4, 4).rotateX(-Math.PI / 2)
    const padMat = new THREE.MeshBasicMaterial({ map: chevrons })

    interface Traffic { obj: THREE.Group; wheels: THREE.Group[]; s: number; lane: number; speed: number; hit: boolean }
    interface Pickup { obj: THREE.Object3D; s: number; x: number; kind: 'can' | 'pad' }
    let traffic: Traffic[] = []
    let pickups: Pickup[] = []
    let nextSpawn = 0
    const spawn = (s: number) => {
      const lane = Math.floor(Math.random() * 4)
      const { car: obj, wheels } = buildCar(TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)])
      scene.add(obj)
      traffic.push({ obj, wheels, s, lane, speed: 18, hit: false }) // same speed: never a 4-lane wall
      if (Math.random() < 0.5) {
        const kind = Math.random() < 0.65 ? 'can' : 'pad'
        const item = kind === 'can' ? makeCan() : new THREE.Mesh(padGeo, padMat)
        scene.add(item)
        pickups.push({ obj: item, s: s + 14, x: LANES[(lane + 2) % 4], kind })
      }
    }

    let carX = 0, speed = 34, score = 0, fuel = 100, limit = 100, empty = false
    let pad = 0, lifeCount = 3, invuln = 0, shake = 0, y = roadY(0), vy = 0, hudAt = 0
    const keys = new Set<string>()

    const reset = () => {
      traffic.forEach((t) => scene.remove(t.obj))
      pickups.forEach((b) => scene.remove(b.obj))
      traffic = []
      pickups = []
      dist = 0
      nextSpawn = 45
      carX = 0; speed = 34; score = 0; fuel = 100; limit = 100; empty = false
      pad = 0; lifeCount = 3; invuln = 0; shake = 0; y = roadY(0); vy = 0
      setScore(0); setLives(3); setNitro(100); setNitroCap(100); setDrifting(false)
    }
    startFnRef.current = () => {
      audio.start()
      if (soundRef.current) playTone(520, 0.12, 'sawtooth', 0.07)
      reset()
      phaseRef.current = 'playing'
      setPhase('playing')
    }

    const release = () => {
      keys.clear()
      steerRef.current = throttleRef.current = 0
      nitroBtnRef.current = driftBtnRef.current = false
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      keys.add(e.code)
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
    })
    ro.observe(el)

    const camTarget = new THREE.Vector3()
    let last = performance.now(), raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      fx.uTime.value += dt
      const playing = phaseRef.current === 'playing'
      const down = (...k: string[]) => k.some((c) => keys.has(c))
      const dir = !playing ? 0 :
        (down('ArrowRight', 'KeyD') || steerRef.current > 0 ? 1 : 0) - (down('ArrowLeft', 'KeyA') || steerRef.current < 0 ? 1 : 0)
      const air = y - roadY(dist)
      const drift = playing && dir !== 0 && air < 0.1 && (down('Space') || driftBtnRef.current)

      // Boost: hold to burn gas; an empty tank must reach 20 before it fires again
      const held = playing && (down('ShiftLeft', 'ShiftRight') || nitroBtnRef.current)
      if (fuel <= 0) empty = true
      if (fuel >= 20) empty = false
      const burning = held && !empty
      if (burning) {
        fuel = Math.max(0, fuel - 30 * dt)
        limit = Math.max(35, limit - 6 * dt)
      } else if (playing) {
        limit = Math.min(100, limit + 4 * dt)
        fuel = Math.min(limit, fuel + (drift ? 18 : 7) * dt)
      }
      const boosting = burning || pad > 0
      pad = Math.max(0, pad - dt)

      let target = playing ? 32 + Math.min(16, score / 100) : 8
      if (playing && (down('ArrowUp', 'KeyW') || throttleRef.current > 0)) target += 10
      if (playing && (down('ArrowDown', 'KeyS') || throttleRef.current < 0)) target -= 16
      if (boosting) target += 24
      speed += (target - speed) * Math.min(1, dt * 3)
      dist += speed * dt

      // Jumps: the car follows the road until the road drops away
      const ground = roadY(dist)
      vy -= 28 * dt
      y += vy * dt
      if (y <= ground) {
        const climb = (ground - roadY(dist - speed * dt)) / Math.max(dt, 0.001)
        if (vy < -12) shake = 0.25
        y = ground
        vy = climb
      }

      // Curves push the car outward, so it has to be steered
      const curve = roadCurve(dist)
      const push = playing ? curve * speed * speed * 0.4 : 0
      carX = THREE.MathUtils.clamp(carX + (dir * (drift ? 17 : 12) - push) * dt, -6.3, 6.3)
      if (!playing) carX *= 0.95
      const lift = y - ground
      car.position.set(carX, lift, 0)
      car.rotation.y += (-dir * (drift ? 0.4 : 0.1) - curve * 25 - car.rotation.y) * 0.15
      car.rotation.z += (-dir * (drift ? 0.14 : 0.07) - car.rotation.z) * 0.12
      const pitch = lift > 0.1 ? vy * 0.02 : Math.atan((roadY(dist + 2) - roadY(dist - 2)) / 4)
      car.rotation.x += (pitch - car.rotation.x) * 0.2
      for (const w of wheels) w.rotation.x -= speed * dt * 2

      invuln = Math.max(0, invuln - dt)
      shake = Math.max(0, shake - dt)
      car.visible = invuln <= 0 || Math.floor(now / 80) % 2 === 0

      if (boosting)
        for (const x of [-0.45, 0.45])
          fx.emit(carX + x, lift + 0.45, 2.3, Math.random() < 0.5 ? '#38bdf8' : '#e0f2fe', 0.25, 14)
      if (drift)
        for (const x of [-0.9, 0.9]) fx.emit(carX + x, lift + 0.2, 1.5, '#cbd5e1', 0.6, 8)

      while (playing && dist + 165 > nextSpawn) {
        spawn(nextSpawn)
        nextSpawn += Math.max(20, 32 - score / 150)
      }
      traffic = traffic.filter((t) => {
        t.s += t.speed * dt
        place(t.obj, t.s, LANES[t.lane])
        t.obj.rotation.y = -Math.atan(roadDX(t.s) - roadDX(dist))
        t.obj.rotation.x = Math.atan((roadY(t.s + 2) - roadY(t.s - 2)) / 4)
        for (const w of t.wheels) w.rotation.x -= t.speed * dt * 2
        const near = Math.abs(t.s - dist) < 3.8 && Math.abs(LANES[t.lane] - carX) < 1.9 && lift < 1.2
        if (playing && near && !t.hit && invuln <= 0) {
          t.hit = true
          audio.crash()
          setLives(--lifeCount)
          invuln = 1.6
          shake = 0.4
          speed *= 0.6
          if (lifeCount <= 0) {
            phaseRef.current = 'over'
            setPhase('over')
            setDrifting(false)
            setScore(Math.floor(score))
            setBest(saveBestScore('neon-hyperdrive', score))
          }
        }
        if (t.s - dist > -14) return true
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
            limit = 100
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
          setSpeedKmh(Math.round(speed * 4))
          setNitro(Math.round(fuel))
          setNitroCap(Math.round(limit))
          setDrifting(drift)
        }
      }
      audio.update(playing, speed, boosting, drift)

      for (const update of ribbons) update()
      updateScenery()
      sunDisc.position.x += (-30 - roadDX(dist) * 180 - sunDisc.position.x) * 0.1 // sky swings in turns

      const mode = camModeRef.current
      const jitter = shake > 0 ? (Math.random() - 0.5) * 0.3 : 0
      if (mode === 'bumper') camera.position.set(carX + jitter, lift + 0.8, -2.4)
      else if (mode === 'hood') camera.position.set(carX + jitter, lift + 1.45, -0.4)
      else if (mode === 'chase') camera.position.lerp(camTarget.set(carX * 0.7 + jitter, 3.1 + lift * 0.6, 7), 0.15)
      else camera.position.set(carX + Math.sin(now * 0.0005) * 5.5, 2.6 + lift, 6)
      const ahead = mode === 'cinematic' ? 3 : 16
      camera.lookAt(carX + (roadX(dist + ahead) - roadX(dist) - roadDX(dist) * ahead) * 0.6, lift * 0.5 + 0.8 + (roadY(dist + ahead) - ground) * 0.6, -ahead)
      camera.fov += ((boosting ? 72 : 60) - camera.fov) * 0.08
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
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
      ctx.dispose()
    }
  }, [quality])

  return (
    <div style={{ touchAction: 'none' }} className="relative h-full w-full select-none overflow-hidden rounded-2xl bg-black">
      <div ref={mountRef} className="h-full w-full" />

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-4 top-4 flex items-start justify-between gap-2 text-white">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 backdrop-blur-md">
              <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Score</div>
              <div className="font-display text-2xl font-black leading-none">{score}</div>
            </div>
            {/* 3 Animated Lives */}
            <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/55 px-3 py-2.5 backdrop-blur-md">
              {[0, 1, 2].map((i) => {
                const alive = i < lives
                return (
                  <Heart
                    key={i}
                    className={cn(
                      'size-4 transition-all duration-300',
                      alive ? 'fill-rose-500 text-rose-400 scale-100 animate-pulse' : 'text-white/20 scale-75',
                    )}
                  />
                )
              })}
            </div>
            {drifting && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-amber-300 backdrop-blur-md">
                Drifting
              </div>
            )}
          </div>

          {/* Booster Gauge with Dynamic Limit Marker */}
          <div className="w-40 rounded-xl border border-white/15 bg-black/55 px-3 py-1.5 backdrop-blur-md">
            <div className="mb-1 flex justify-between text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              <span>Boost</span>
              <span>{nitro}/{nitroCap}%</span>
            </div>
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className="absolute inset-y-0 left-0 bg-white/20" style={{ width: `${nitroCap}%` }} />
              <div className="relative h-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 transition-all duration-75" style={{ width: `${nitro}%` }} />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCamMode((m) => CAM_ORDER[(CAM_ORDER.indexOf(m) + 1) % CAM_ORDER.length])}
            className="pointer-events-auto rounded-xl border border-white/15 bg-black/55 px-3 py-2 text-xs font-semibold text-white/90 backdrop-blur-md transition hover:border-amber-400"
            title="Switch camera angle (C)"
          >
            Cam: {CAM_LABEL[camMode]}
          </button>
          <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 text-right backdrop-blur-md">
            <div className="text-[10px] font-bold uppercase tracking-widest text-rose-400">Speed</div>
            <div className="font-mono text-sm font-bold">{speedKmh} km/h</div>
          </div>
          <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 text-right backdrop-blur-md">
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/60">Best</div>
            <div className="font-mono text-sm font-bold">{best}</div>
          </div>
        </div>
      </div>

      {/* Usable On-Screen Controls */}
      {phase === 'playing' && (
        <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); steerRef.current = -1 }}
              onPointerUp={() => (steerRef.current = 0)}
              onPointerCancel={() => (steerRef.current = 0)}
              onLostPointerCapture={() => (steerRef.current = 0)}
              className="rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-xs font-bold text-white backdrop-blur active:scale-95"
            >
              ◀ Left
            </button>
            <button
              type="button"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); steerRef.current = 1 }}
              onPointerUp={() => (steerRef.current = 0)}
              onPointerCancel={() => (steerRef.current = 0)}
              onLostPointerCapture={() => (steerRef.current = 0)}
              className="rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-xs font-bold text-white backdrop-blur active:scale-95"
            >
              Right ▶
            </button>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); throttleRef.current = -1 }}
              onPointerUp={() => (throttleRef.current = 0)}
              onPointerCancel={() => (throttleRef.current = 0)}
              onLostPointerCapture={() => (throttleRef.current = 0)}
              className="rounded-xl border border-rose-400/35 bg-rose-500/20 px-3.5 py-3 text-xs font-bold text-rose-200 backdrop-blur active:scale-95"
            >
              Brake
            </button>
            <button
              type="button"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); throttleRef.current = 1 }}
              onPointerUp={() => (throttleRef.current = 0)}
              onPointerCancel={() => (throttleRef.current = 0)}
              onLostPointerCapture={() => (throttleRef.current = 0)}
              className="rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3.5 py-3 text-xs font-bold text-emerald-200 backdrop-blur active:scale-95"
            >
              Gas
            </button>
            <button
              type="button"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); driftBtnRef.current = true }}
              onPointerUp={() => (driftBtnRef.current = false)}
              onPointerCancel={() => (driftBtnRef.current = false)}
              onLostPointerCapture={() => (driftBtnRef.current = false)}
              className="rounded-xl border border-amber-400/40 bg-amber-500/25 px-4 py-3 text-xs font-bold text-amber-200 backdrop-blur active:scale-95"
            >
              Drift
            </button>
            <button
              type="button"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); nitroBtnRef.current = true }}
              onPointerUp={() => (nitroBtnRef.current = false)}
              onPointerCancel={() => (nitroBtnRef.current = false)}
              onLostPointerCapture={() => (nitroBtnRef.current = false)}
              className="rounded-xl border border-cyan-400/40 bg-cyan-500/25 px-4 py-3 text-xs font-bold text-cyan-200 backdrop-blur active:scale-95"
            >
              {nitro > 0 ? 'Boost' : 'Empty'}
            </button>
          </div>
        </div>
      )}

      {phase !== 'playing' && (
        <div className="absolute inset-0 grid place-items-center bg-black/55 p-6 text-center backdrop-blur-sm">
          <div className="max-w-md space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">Curves · Jumps · Boost</p>
            <h3 className="font-display text-3xl font-black text-white">
              {phase === 'ready' ? 'NEON HYPERDRIVE' : 'RACE OVER'}
            </h3>
            <p className="text-xs text-white/80">
              {phase === 'ready'
                ? 'Steer: A/D · Gas/Brake: W/S · Drift: Space · Boost: hold Shift · Camera: C'
                : `Final Score: ${score} · Best: ${best}`}
            </p>
            <button
              type="button"
              onClick={() => startFnRef.current()}
              className="rounded-full bg-white px-7 py-2.5 text-sm font-bold text-black transition hover:brightness-90 active:scale-95"
            >
              {phase === 'ready' ? 'Start Race' : 'Race Again'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
