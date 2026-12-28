import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Heart } from 'lucide-react'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import {
  createPbrContext,
  getBestScore,
  makeAsphaltPbrMaps,
  makeBrushedMetalTextures,
  makeBuildingPbrMaps,
  makeOrganicPbrMaps,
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

/** Build 3 distinct, multi-part 3D tree styles (0: Layered Pine, 1: Branched Broad Oak, 2: Curved Sunset Palm). */
function buildStyledTree(
  style: number,
  trunkMat: THREE.Material,
  pineMat: THREE.Material,
  oakMat: THREE.Material,
  palmMat: THREE.Material,
) {
  const tree = new THREE.Group()
  if (style === 0) {
    // Layered 4-tier Alpine Pine
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.4, 12), trunkMat)
    trunk.position.y = 1.2
    trunk.castShadow = true
    tree.add(trunk)
    for (let t = 0; t < 4; t++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.75 - t * 0.34, 2.2 - t * 0.25, 14), pineMat)
      cone.position.y = 2.4 + t * 1.15
      cone.rotation.y = t * 0.45
      cone.castShadow = true
      tree.add(cone)
    }
  } else if (style === 1) {
    // Branched Broad Oak with clustered Icosahedron canopy
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 3.0, 12), trunkMat)
    trunk.position.y = 1.5
    trunk.castShadow = true
    tree.add(trunk)
    const clusters: [number, number, number, number][] = [
      [0, 4.1, 0, 1.45],
      [-0.85, 3.55, 0.45, 1.05],
      [0.85, 3.65, -0.35, 1.1],
      [0.15, 3.7, 0.85, 0.95],
    ]
    for (const [cx, cy, cz, r] of clusters) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), oakMat)
      puff.position.set(cx, cy, cz)
      puff.castShadow = true
      tree.add(puff)
    }
  } else {
    // Curved segmented Sunset Palm
    let px = 0
    for (let s = 0; s < 5; s++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - s * 0.025, 0.26 - s * 0.025, 1.15, 10), trunkMat)
      px += s * 0.09
      seg.position.set(px, 0.55 + s * 1.05, 0)
      seg.rotation.z = -0.06 * s
      seg.castShadow = true
      tree.add(seg)
    }
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 2.3), palmMat)
      frond.position.set(px + Math.sin(ang) * 0.95, 5.45, Math.cos(ang) * 0.95)
      frond.rotation.y = ang
      frond.rotation.x = 0.28
      frond.castShadow = true
      tree.add(frond)
    }
  }
  return tree
}

function makeKerbTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const ctx = c.getContext('2d')!
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#dc2626' : '#e2e8f0'
    ctx.fillRect(0, y, 64, 64)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 32)
  return tex
}

/** Build a sculpted high-poly 3D car (used for both player supercar and traffic cars). */
function buildSculptedCar(quality: PbrQuality, paintColor: string, isPlayer: boolean) {
  const car = new THREE.Group()

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: 0.72,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
    envMapIntensity: 1.6,
  })
  const carbonTex = makeBrushedMetalTextures('#0d111a', '#242c3d')
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: carbonTex.map,
    roughnessMap: carbonTex.roughnessMap,
    metalness: 0.65,
    roughness: 0.3,
    clearcoat: 0.7,
    envMapIntensity: 1.2,
  })
  const alloyMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.94,
    roughness: 0.18,
    envMapIntensity: 1.6,
  })
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111318', metalness: 0.08, roughness: 0.88 })
  const caliperMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.7, roughness: 0.25 })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#030712',
    metalness: 0.15,
    roughness: 0.05,
    clearcoat: 1.0,
    transmission: 0.3,
    ior: 1.52,
    envMapIntensity: 1.8,
  })
  const headGlow = new THREE.MeshStandardMaterial({ color: '#fff7ed', emissive: '#fed7aa', emissiveIntensity: 0.9 })
  const tailGlow = new THREE.MeshStandardMaterial({ color: '#fb7185', emissive: '#f43f5e', emissiveIntensity: 1.05 })

  const profile = new THREE.Shape()
  profile.moveTo(-2.15, 0.22)
  profile.lineTo(-2.1, 0.44)
  profile.quadraticCurveTo(-1.55, 0.62, -0.9, 0.66)
  profile.quadraticCurveTo(-0.35, 1.02, 0.25, 1.03)
  profile.quadraticCurveTo(1.05, 0.92, 1.85, 0.76)
  profile.lineTo(2.1, 0.56)
  profile.lineTo(2.12, 0.24)
  profile.closePath()

  const segs = isPlayer && quality === 'ultra' ? 6 : 3
  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.12,
    bevelSegments: segs,
    curveSegments: isPlayer && quality === 'ultra' ? 24 : 10,
  })
  bodyGeo.center()
  bodyGeo.rotateY(Math.PI / 2)
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat)
  bodyMesh.position.y = 0.58
  bodyMesh.castShadow = true
  bodyMesh.receiveShadow = true
  car.add(bodyMesh)

  const canopyGeo = new THREE.SphereGeometry(0.76, isPlayer ? 32 : 16, 18)
  canopyGeo.scale(0.95, 0.42, 1.45)
  const canopy = new THREE.Mesh(canopyGeo, glassMat)
  canopy.position.set(0, 0.88, -0.08)
  canopy.castShadow = true
  car.add(canopy)

  if (isPlayer) {
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 0.55), carbonMat)
    splitter.position.set(0, 0.22, -2.02)
    splitter.castShadow = true
    car.add(splitter)

    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.38), carbonMat)
    wing.position.set(0, 1.12, 1.88)
    wing.rotation.x = 0.08
    wing.castShadow = true
    car.add(wing)
    for (const sx of [-0.55, 0.55]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.22), carbonMat)
      strut.position.set(sx, 0.96, 1.84)
      car.add(strut)
    }
  }

  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.06), headGlow)
  frontBar.position.set(0, 0.48, -2.18)
  car.add(frontBar)
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 0.06), tailGlow)
  rearBar.position.set(0, 0.66, 2.14)
  car.add(rearBar)

  const wheels: THREE.Group[] = []
  const tireGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.3, isPlayer ? 28 : 14)
  tireGeo.rotateZ(Math.PI / 2)
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.31, 16)
  rimGeo.rotateZ(Math.PI / 2)

  for (const [wx, wz] of [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.34], [0.96, 1.34]]) {
    const wg = new THREE.Group()
    wg.position.set(wx, 0.37, wz)
    const tire = new THREE.Mesh(tireGeo, tireMat)
    tire.castShadow = true
    wg.add(tire)
    wg.add(new THREE.Mesh(rimGeo, alloyMat))
    if (isPlayer) {
      for (let s = 0; s < 5; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.045, 0.42), alloyMat)
        spoke.rotation.x = (s * Math.PI) / 5
        wg.add(spoke)
      }
      wg.add(new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.12, 12).rotateZ(Math.PI / 2), caliperMat))
    }
    car.add(wg)
    wheels.push(wg)
  }

  const flames: THREE.Mesh[] = []
  let nitroLight: THREE.PointLight | null = null
  if (isPlayer) {
    const flameMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9 })
    for (const fx of [-0.42, 0.42]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.25, 16), flameMat)
      cone.rotation.x = Math.PI / 2
      cone.position.set(fx, 0.42, 2.75)
      cone.visible = false
      car.add(cone)
      flames.push(cone)
    }
    nitroLight = new THREE.PointLight('#38bdf8', 0, 10)
    nitroLight.position.set(0, 0.45, 2.5)
    car.add(nitroLight)
  }

  return { car, wheels, flames, nitroLight }
}

const TRAFFIC_COLORS = ['#2563eb', '#10b981', '#94a3b8', '#eab308', '#8b5cf6', '#f97316']
const LANES = [-4.6, -1.55, 1.55, 4.6]

export function NeonHyperdriveGame({ quality, sound }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => getBestScore('neon-hyperdrive'))
  const [lives, setLives] = useState(3)
  const [speedKmh, setSpeedKmh] = useState(195)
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

    const ctx = createPbrContext(el, quality, 58)
    const { scene, camera, renderer } = ctx
    renderer.toneMappingExposure = 0.78
    scene.background = new THREE.Color('#120c16')
    scene.fog = new THREE.FogExp2('#170f1c', 0.0115)

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#070b1a') },
        midColor: { value: new THREE.Color('#2c162b') },
        horizonColor: { value: new THREE.Color('#d97706') },
      },
      vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 topColor, midColor, horizonColor;
        varying vec3 vPos;
        void main() {
          float h = clamp(normalize(vPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.22, h));
          col = mix(col, topColor, smoothstep(0.22, 0.78, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(220, 32, 20), skyMat))

    scene.add(new THREE.HemisphereLight('#fdba74', '#111827', 0.17))
    const sun = new THREE.DirectionalLight('#ffb36b', 0.6)
    sun.position.set(-22, 11, -26)
    if (quality === 'ultra') {
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      sun.shadow.camera.near = 2
      sun.shadow.camera.far = 135
      sun.shadow.camera.left = -26
      sun.shadow.camera.right = 26
      sun.shadow.camera.top = 24
      sun.shadow.camera.bottom = -20
      sun.shadow.bias = -0.0004
    }
    scene.add(sun)

    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(7.5, 32),
      new THREE.MeshBasicMaterial({ color: '#fdba74', fog: false, transparent: true, opacity: 0.78 }),
    )
    sunDisc.position.set(-34, 14, -155)
    scene.add(sunDisc)

    const soilMaps = makeOrganicPbrMaps([14, 18, 26], [24, 30, 42], 225, 24)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({
        map: soilMaps.map,
        normalMap: soilMaps.normalMap,
        roughnessMap: soilMaps.roughnessMap,
        roughness: 0.95,
        metalness: 0.04,
      }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -0.06, -80)
    ground.receiveShadow = true
    scene.add(ground)

    const w0 = Math.max(el.clientWidth, 320)
    const h0 = Math.max(el.clientHeight, 240)
    if (quality === 'ultra') {
      const reflector = new Reflector(new THREE.PlaneGeometry(15, 190), {
        clipBias: 0.003,
        textureWidth: Math.floor(w0 * 0.55),
        textureHeight: Math.floor(h0 * 0.55),
        color: 0x222630,
      })
      reflector.rotation.x = -Math.PI / 2
      reflector.position.set(0, -0.02, -75)
      scene.add(reflector)
    }

    const roadMaps = makeAsphaltPbrMaps(2, 24, 512)
    const roadGeo = new THREE.PlaneGeometry(15, 190, 4, 48)
    roadGeo.setAttribute('uv2', roadGeo.attributes.uv)
    const roadBaseX = new Float32Array(roadGeo.attributes.position.count)
    for (let i = 0; i < roadBaseX.length; i++) roadBaseX[i] = roadGeo.attributes.position.getX(i)
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadMaps.map,
      normalMap: roadMaps.normalMap,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughnessMap: roadMaps.roughnessMap,
      aoMap: roadMaps.aoMap,
      aoMapIntensity: 1.2,
      clearcoat: 1.0,
      clearcoatMap: roadMaps.clearcoatMap,
      clearcoatRoughness: 0.06,
      metalness: 0.06,
      roughness: 0.96,
      envMapIntensity: 0.45,
      transparent: quality === 'ultra',
      opacity: quality === 'ultra' ? 0.9 : 1.0,
    })
    const road = new THREE.Mesh(roadGeo, roadMat)
    road.rotation.x = -Math.PI / 2
    road.position.set(0, 0, -75)
    road.receiveShadow = true
    scene.add(road)

    const kerbTex = makeKerbTexture()
    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.65, metalness: 0.15 })
    const railMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.85, roughness: 0.28 })
    const curveMeshes: { geo: THREE.BufferGeometry; baseX: Float32Array; offsetX: number }[] = [
      { geo: roadGeo, baseX: roadBaseX, offsetX: 0 },
    ]
    for (const side of [-7.85, 7.85]) {
      const kerbGeo = new THREE.BoxGeometry(0.7, 0.1, 190, 1, 48)
      const kBase = new Float32Array(kerbGeo.attributes.position.count)
      for (let i = 0; i < kBase.length; i++) kBase[i] = kerbGeo.attributes.position.getX(i)
      const kerb = new THREE.Mesh(kerbGeo, kerbMat)
      kerb.position.set(side, 0.05, -75)
      kerb.receiveShadow = true
      scene.add(kerb)
      curveMeshes.push({ geo: kerbGeo, baseX: kBase, offsetX: side })

      const railGeo = new THREE.BoxGeometry(0.24, 0.62, 190, 1, 48)
      const rBase = new Float32Array(railGeo.attributes.position.count)
      for (let i = 0; i < rBase.length; i++) rBase[i] = railGeo.attributes.position.getX(i)
      const rSide = side + (side < 0 ? -0.5 : 0.5)
      const rail = new THREE.Mesh(railGeo, railMat)
      rail.position.set(rSide, 0.31, -75)
      rail.castShadow = true
      rail.receiveShadow = true
      scene.add(rail)
      curveMeshes.push({ geo: railGeo, baseX: rBase, offsetX: rSide })
    }

    // Scenery: PBR Buildings & Trees (procedural noise, normal maps, roughness maps)
    const bMaps = makeBuildingPbrMaps(256)
    const buildingMat = new THREE.MeshStandardMaterial({
      map: bMaps.map,
      normalMap: bMaps.normalMap,
      roughnessMap: bMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.35,
      emissive: '#ffffff',
      emissiveMap: bMaps.emissiveMap,
      emissiveIntensity: 0.75,
    })
    const barkMaps = makeOrganicPbrMaps([58, 38, 26], [82, 56, 38], 210, 2)
    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkMaps.map,
      normalMap: barkMaps.normalMap,
      roughnessMap: barkMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    })
    const leafMaps = makeOrganicPbrMaps([16, 68, 36], [30, 102, 52], 185, 2)
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafMaps.map,
      normalMap: leafMaps.normalMap,
      roughnessMap: leafMaps.roughnessMap,
      roughness: 0.86,
      metalness: 0.04,
    })
    const oakMaps = makeOrganicPbrMaps([34, 82, 32], [58, 118, 44], 190, 2)
    const oakMat = new THREE.MeshStandardMaterial({
      map: oakMaps.map,
      normalMap: oakMaps.normalMap,
      roughnessMap: oakMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.03,
    })
    const palmMaps = makeOrganicPbrMaps([42, 92, 38], [76, 128, 48], 180, 2)
    const palmMat = new THREE.MeshStandardMaterial({
      map: palmMaps.map,
      normalMap: palmMaps.normalMap,
      roughnessMap: palmMaps.roughnessMap,
      roughness: 0.82,
      metalness: 0.04,
    })
    const sceneryItems: { obj: THREE.Object3D; baseX: number }[] = []

    // Traffic Light Gantries
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.85, roughness: 0.3 })
    const redBulbMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', emissive: '#ef4444', emissiveIntensity: 0.2 })
    const amberBulbMat = new THREE.MeshStandardMaterial({ color: '#78350f', emissive: '#f59e0b', emissiveIntensity: 0.2 })
    const greenBulbMat = new THREE.MeshStandardMaterial({ color: '#14532d', emissive: '#22c55e', emissiveIntensity: 2.2 })

    for (const tz of [-55, -135]) {
      const gantry = new THREE.Group()
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7.2, 10), poleMat)
      post.position.set(8.6, 3.6, 0)
      post.castShadow = true
      const arm = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.22, 0.24), poleMat)
      arm.position.set(2.9, 6.9, 0)
      arm.castShadow = true
      gantry.add(post, arm)
      for (const lx of [-2.0, 2.0]) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.65, 0.45), poleMat)
        box.position.set(lx, 6.2, 0)
        gantry.add(box)
        const rBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), redBulbMat)
        rBulb.position.set(lx, 6.68, 0.22)
        const aBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), amberBulbMat)
        aBulb.position.set(lx, 6.2, 0.22)
        const gBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), greenBulbMat)
        gBulb.position.set(lx, 5.72, 0.22)
        gantry.add(rBulb, aBulb, gBulb)
      }
      gantry.position.set(0, 0, tz)
      scene.add(gantry)
      sceneryItems.push({ obj: gantry, baseX: 0 })
    }

    for (let z = 0; z >= -170; z -= 14) {
      for (const side of [-1, 1]) {
        const style = Math.abs(Math.floor(z / 14) + (side > 0 ? 1 : 0)) % 3
        const tree = buildStyledTree(style, trunkMat, leafMat, oakMat, palmMat)
        const sc = 0.85 + ((Math.abs(z) * 7) % 5) * 0.08
        tree.scale.setScalar(sc)
        tree.rotation.y = (z * 0.7 + side) % (Math.PI * 2)
        const tx = side * (10.5 + (Math.abs(z) % 3))
        tree.position.set(tx, 0, z)
        scene.add(tree)
        sceneryItems.push({ obj: tree, baseX: tx })

        if (Math.abs(z) % 28 === 0) {
          const bh = 12 + ((Math.abs(z) * (side > 0 ? 3 : 5)) % 18)
          const bw = 5 + ((Math.abs(z) + 2) % 4)
          const bx = side * (18 + bw * 0.5)
          const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), buildingMat)
          bMesh.position.set(bx, bh / 2, z - 4)
          bMesh.castShadow = true
          bMesh.receiveShadow = true
          scene.add(bMesh)
          sceneryItems.push({ obj: bMesh, baseX: bx })
        }
      }
    }

    const { car, wheels, flames, nitroLight } = buildSculptedCar(quality, '#d9163c', true)
    scene.add(car)

    const smokeMat = new THREE.MeshBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.38 })
    const smokeGeo = new THREE.SphereGeometry(0.28, 8, 8)
    const smokes: { mesh: THREE.Mesh; life: number }[] = []
    const skidMat = new THREE.MeshBasicMaterial({ color: '#090a0f', transparent: true, opacity: 0.55 })
    const skidGeo = new THREE.PlaneGeometry(0.22, 1.1)
    skidGeo.rotateX(-Math.PI / 2)
    const skids: THREE.Mesh[] = []

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w0, h0), quality === 'ultra' ? 0.28 : 0.16, 0.45, 1.15))
    const motionBlurPass = new AfterimagePass(0.0)
    composer.addPass(motionBlurPass)
    composer.addPass(new OutputPass())

    // Traffic Cars & Boosters (NO orange blocks!)
    interface TrafficCar {
      group: THREE.Group
      wheels: THREE.Group[]
      laneIdx: number
      targetLaneIdx: number
      x: number
      fwdSpeed: number
      laneTimer: number
      hitCooldown: number
    }
    interface Booster {
      mesh: THREE.Object3D
      kind: 'ring' | 'pad'
      baseX: number
      hit?: boolean
    }
    const traffic: TrafficCar[] = []
    const boosters: Booster[] = []

    const ringMat = new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 2.2, metalness: 0.9, roughness: 0.1 })
    const padMat = new THREE.MeshStandardMaterial({ color: '#a855f7', emissive: '#9333ea', emissiveIntensity: 2.4, metalness: 0.85, roughness: 0.15 })

    // Guarantee at least 2 open lanes in any 24-unit Z-band so a move is always possible
    const pickSafeLane = (zPos: number): number | null => {
      const blocked = new Set<number>()
      for (const tc of traffic) {
        if (Math.abs(tc.group.position.z - zPos) < 24) {
          blocked.add(tc.laneIdx)
          blocked.add(tc.targetLaneIdx)
        }
      }
      const open = [0, 1, 2, 3].filter((i) => !blocked.has(i))
      if (open.length <= 2) return null
      return open[Math.floor(Math.random() * open.length)]
    }

    const spawnWave = (zPos: number, curScore: number) => {
      const lane = pickSafeLane(zPos)
      if (lane !== null) {
        const col = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)]
        const built = buildSculptedCar(quality, col, false)
        const x = LANES[lane]
        built.car.position.set(x, 0, zPos)
        scene.add(built.car)
        const intensity = Math.min(1, curScore / 1500)
        traffic.push({
          group: built.car,
          wheels: built.wheels,
          laneIdx: lane,
          targetLaneIdx: lane,
          x,
          fwdSpeed: 12 + Math.random() * (10 + intensity * 12),
          laneTimer: 1.2 + Math.random() * (2.6 - intensity * 1.4),
          hitCooldown: 0,
        })
      }

      if (Math.random() < 0.42) {
        const bLane = Math.floor(Math.random() * 4)
        const isRing = Math.random() < 0.55
        const mesh = isRing
          ? new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.14, 16, 32), ringMat)
          : new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 3.2), padMat)
        mesh.position.set(LANES[bLane], isRing ? 1.1 : 0.05, zPos - 7)
        scene.add(mesh)
        boosters.push({ mesh, kind: isRing ? 'ring' : 'pad', baseX: LANES[bLane] })
      }
    }

    let carX = 0
    let speed = 34
    let distScore = 0
    let nitroFuel = 100
    let nitroLimit = 100 // Booster limit scales down to min 35% when overused, refills while driving
    let padBoost = 0
    let smokeAccum = 0
    let curLives = 3
    let invulnTimer = 0
    let shakeTimer = 0
    const keys = new Set<string>()

    const resetWorld = () => {
      for (const tc of traffic) scene.remove(tc.group)
      traffic.length = 0
      for (const b of boosters) scene.remove(b.mesh)
      boosters.length = 0
      for (const s of smokes) scene.remove(s.mesh)
      smokes.length = 0
      for (const sk of skids) scene.remove(sk)
      skids.length = 0
      carX = 0
      car.position.set(0, 0, 0)
      car.rotation.set(0, 0, 0)
      car.visible = true
      speed = 34
      distScore = 0
      nitroFuel = 100
      nitroLimit = 100
      padBoost = 0
      curLives = 3
      invulnTimer = 0
      shakeTimer = 0
      setScore(0)
      setLives(3)
      setNitro(100)
      setNitroCap(100)
      setDrifting(false)
      setSpeedKmh(195)
      for (let z = -42; z >= -165; z -= 20) spawnWave(z, 0)
    }

    const startGame = () => {
      audio.start()
      resetWorld()
      phaseRef.current = 'playing'
      setPhase('playing')
      if (soundRef.current) playTone(520, 0.12, 'sawtooth', 0.07)
    }
    startFnRef.current = startGame

    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code)
      if (e.code === 'KeyC') setCamMode((m) => CAM_ORDER[(CAM_ORDER.indexOf(m) + 1) % CAM_ORDER.length])
      if (e.code === 'Enter' && phaseRef.current !== 'playing') {
        e.preventDefault()
        startGame()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    const ro = new ResizeObserver(() => {
      const w = Math.max(el.clientWidth, 320)
      const h = Math.max(el.clientHeight, 240)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      composer.setSize(w, h)
    })
    ro.observe(el)

    let last = performance.now()
    let raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now

      const isPlaying = phaseRef.current === 'playing'
      const usingNitro =
        isPlaying &&
        nitroFuel > 2 &&
        (keys.has('ShiftLeft') || keys.has('ShiftRight') || nitroBtnRef.current)

      if (isPlaying) {
        const left = keys.has('ArrowLeft') || keys.has('KeyA') || steerRef.current < 0
        const right = keys.has('ArrowRight') || keys.has('KeyD') || steerRef.current > 0
        const dir = (right ? 1 : 0) - (left ? 1 : 0)
        const accel = keys.has('ArrowUp') || keys.has('KeyW') || throttleRef.current > 0
        const brake = keys.has('ArrowDown') || keys.has('KeyS') || throttleRef.current < 0
        const isDrift = (keys.has('Space') || driftBtnRef.current) && Math.abs(dir) > 0
        setDrifting(isDrift)

        const steerSpeed = isDrift ? 19.5 : 13.5
        carX = THREE.MathUtils.clamp(carX + dir * steerSpeed * dt, -5.7, 5.7)
        car.position.x = THREE.MathUtils.lerp(car.position.x, carX, 0.2)
        car.rotation.y = THREE.MathUtils.lerp(car.rotation.y, isDrift ? -dir * 0.42 : -dir * 0.08, 0.18)
        car.rotation.z = THREE.MathUtils.lerp(car.rotation.z, isDrift ? -dir * 0.19 : -dir * 0.12, 0.16)

        // Booster limit increases/decreases down to min (35%) and refills while driving!
        if (usingNitro) {
          nitroFuel = Math.max(0, nitroFuel - dt * 36)
          nitroLimit = Math.max(35, nitroLimit - dt * 7.5)
        } else {
          nitroLimit = Math.min(100, nitroLimit + dt * 4.5)
          const refillRate = isDrift ? 22 : 9.5
          nitroFuel = Math.min(nitroLimit, nitroFuel + dt * refillRate)
        }
        if (padBoost > 0) padBoost -= dt
        setNitro(Math.round(nitroFuel))
        setNitroCap(Math.round(nitroLimit))

        const boosting = usingNitro || padBoost > 0
        const intensity = Math.min(1, distScore / 1500)
        let baseSpeed = 32 + intensity * 16
        if (accel) baseSpeed += 10
        if (brake) baseSpeed -= 14
        if (isDrift) baseSpeed -= 4
        const targetSpeed = THREE.MathUtils.clamp(baseSpeed + (usingNitro ? 26 : 0) + (padBoost > 0 ? 18 : 0), 20, 90)
        speed = THREE.MathUtils.lerp(speed, targetSpeed, 0.07)

        for (const f of flames) {
          f.visible = boosting
          if (boosting) f.scale.y = 0.8 + Math.random() * 0.55
        }
        if (nitroLight) nitroLight.intensity = boosting ? 3.8 : 0

        audio.update(true, speed, boosting, isDrift)

        if (invulnTimer > 0) {
          invulnTimer = Math.max(0, invulnTimer - dt)
          car.visible = Math.floor(now / 80) % 2 === 0
        } else {
          car.visible = true
        }
        if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt)

        // Drift smoke & skid marks
        if (isDrift) {
          smokeAccum += dt
          if (smokeAccum > 0.04) {
            smokeAccum = 0
            for (const wx of [-0.9, 0.9]) {
              const sm = new THREE.Mesh(smokeGeo, smokeMat)
              sm.position.set(car.position.x + wx, 0.25, 1.45)
              scene.add(sm)
              smokes.push({ mesh: sm, life: 0.45 })

              const sk = new THREE.Mesh(skidGeo, skidMat)
              sk.position.set(car.position.x + wx, 0.02, 1.35)
              sk.rotation.y = car.rotation.y
              scene.add(sk)
              skids.push(sk)
              if (skids.length > 70) scene.remove(skids.shift()!)
            }
          }
          distScore += dt * 18
        }

        for (let i = smokes.length - 1; i >= 0; i--) {
          const s = smokes[i]
          s.life -= dt
          s.mesh.position.z += speed * dt
          s.mesh.position.y += dt * 1.4
          s.mesh.scale.multiplyScalar(1 + dt * 2.5)
          if (s.life <= 0) {
            scene.remove(s.mesh)
            smokes.splice(i, 1)
          }
        }
        for (let i = skids.length - 1; i >= 0; i--) {
          skids[i].position.z += speed * dt
          if (skids[i].position.z > 12) {
            scene.remove(skids[i])
            skids.splice(i, 1)
          }
        }

        // Traffic Light cycle (Green -> Amber -> Red) + Sweeping Road Turns
        const sigPhase = (now * 0.00025) % 3
        redBulbMat.emissiveIntensity = sigPhase >= 2.2 ? 2.4 : 0.15
        amberBulbMat.emissiveIntensity = sigPhase >= 1.8 && sigPhase < 2.2 ? 2.4 : 0.15
        greenBulbMat.emissiveIntensity = sigPhase < 1.8 ? 2.2 : 0.15

        const bend = Math.sin(now * 0.00032) * 18
        const curveXAtZ = (zVal: number) => {
          const d = Math.max(0, -zVal)
          return bend * (d / 95) * (d / 95)
        }
        for (const cm of curveMeshes) {
          const pos = cm.geo.attributes.position
          for (let v = 0; v < pos.count; v++) {
            const worldZ = pos.getZ(v) - 75
            pos.setX(v, cm.baseX[v] + curveXAtZ(worldZ))
          }
          pos.needsUpdate = true
        }

        // Gentle curve drift force pushes car slightly outward on turns
        carX = THREE.MathUtils.clamp(carX - bend * 0.055 * dt, -5.7, 5.7)

        for (const item of sceneryItems) {
          item.obj.position.z += speed * dt
          if (item.obj.position.z > 14) item.obj.position.z -= 182
          item.obj.position.x = item.baseX + curveXAtZ(item.obj.position.z)
        }
        soilMaps.map.offset.y -= speed * dt * 0.06
        soilMaps.normalMap.offset.y = soilMaps.map.offset.y
        soilMaps.roughnessMap.offset.y = soilMaps.map.offset.y
        kerbTex.offset.y -= speed * dt * 0.17
        roadMaps.map.offset.y -= speed * dt * 0.13
        roadMaps.normalMap.offset.y = roadMaps.map.offset.y
        roadMaps.roughnessMap.offset.y = roadMaps.map.offset.y
        roadMaps.aoMap.offset.y = roadMaps.map.offset.y
        roadMaps.clearcoatMap.offset.y = roadMaps.map.offset.y
        motionBlurPass.uniforms['damp'].value = boosting ? 0.62 : THREE.MathUtils.clamp((speed - 34) * 0.01, 0.08, 0.4)
        for (const w of wheels) w.rotation.x -= speed * dt * 0.55

        distScore += speed * dt * 0.52
        setScore(Math.floor(distScore))
        setSpeedKmh(Math.round(speed * 6.1))

        // Update Traffic Cars (varying speeds + lane-changing angles + guaranteed open lanes)
        for (let i = traffic.length - 1; i >= 0; i--) {
          const tc = traffic[i]
          // Prevent faster cars from stacking onto slower cars in the same lane
          let effFwd = tc.fwdSpeed
          for (const o of traffic) {
            if (o !== tc && (o.laneIdx === tc.laneIdx || o.targetLaneIdx === tc.laneIdx)) {
              const gapAhead = tc.group.position.z - o.group.position.z
              if (gapAhead > 0 && gapAhead < 11) effFwd = Math.min(effFwd, o.fwdSpeed)
            }
          }
          const relSpeed = speed - effFwd
          tc.group.position.z += relSpeed * dt
          for (const tw of tc.wheels) tw.rotation.x -= effFwd * dt * 0.55
          if (tc.hitCooldown > 0) tc.hitCooldown -= dt

          // Dynamic lane changing only well ahead of the player and never blocking all lanes
          tc.laneTimer -= dt
          if (tc.laneTimer <= 0 && tc.group.position.z < -38) {
            tc.laneTimer = 1.6 + Math.random() * (2.5 - intensity * 1.2)
            const candidate = tc.laneIdx + (Math.random() < 0.5 ? -1 : 1)
            if (candidate >= 0 && candidate <= 3) {
              const nearbyBlocked = new Set<number>([tc.laneIdx, candidate])
              let laneOccupied = false
              for (const o of traffic) {
                if (o === tc || Math.abs(o.group.position.z - tc.group.position.z) >= 22) continue
                nearbyBlocked.add(o.laneIdx)
                nearbyBlocked.add(o.targetLaneIdx)
                if (o.laneIdx === candidate || o.targetLaneIdx === candidate) laneOccupied = true
              }
              if (!laneOccupied && nearbyBlocked.size <= 2) tc.targetLaneIdx = candidate
            }
          }

          const targetX = LANES[tc.targetLaneIdx]
          const dxLane = targetX - tc.x
          tc.x = THREE.MathUtils.lerp(tc.x, targetX, 0.06)
          tc.group.position.x = tc.x + curveXAtZ(tc.group.position.z)
          tc.group.rotation.y = THREE.MathUtils.clamp(-dxLane * 0.12, -0.28, 0.28)
          if (Math.abs(dxLane) < 0.12) tc.laneIdx = tc.targetLaneIdx

          // Collision check with 3 lives
          const dz = Math.abs(tc.group.position.z - car.position.z)
          const dx = Math.abs(tc.x - car.position.x)
          if (invulnTimer <= 0 && tc.hitCooldown <= 0 && dz < 3.6 && dx < 1.65) {
            tc.hitCooldown = 1.5
            audio.crash()
            curLives--
            setLives(curLives)
            shakeTimer = 0.45
            if (curLives <= 0) {
              phaseRef.current = 'over'
              setPhase('over')
              setDrifting(false)
              car.visible = true
              audio.update(false, 0, false, false)
              setBest(saveBestScore('neon-hyperdrive', distScore))
              break
            } else {
              invulnTimer = 1.6
              speed = Math.max(22, speed * 0.65)
            }
          }

          if (tc.group.position.z > 14 || tc.group.position.z < -200) {
            scene.remove(tc.group)
            traffic.splice(i, 1)
            const gap = Math.max(13, 21 - intensity * 7)
            spawnWave(-155 - Math.random() * gap, distScore)
          }
        }

        // Update Boosters
        for (let i = boosters.length - 1; i >= 0; i--) {
          const b = boosters[i]
          b.mesh.position.z += speed * dt
          b.mesh.position.x = b.baseX + curveXAtZ(b.mesh.position.z)
          if (b.kind === 'ring') b.mesh.rotation.z += dt * 2.5
          if (!b.hit && Math.abs(b.mesh.position.z - car.position.z) < 2.2 && Math.abs(b.baseX - car.position.x) < 1.45) {
            b.hit = true
            padBoost = b.kind === 'pad' ? 2.2 : 1.5
            nitroLimit = Math.min(100, nitroLimit + 12)
            nitroFuel = Math.min(nitroLimit, nitroFuel + 30)
            distScore += b.kind === 'ring' ? 30 : 20
            scene.remove(b.mesh)
            boosters.splice(i, 1)
            audio.boost()
            continue
          }
          if (b.mesh.position.z > 12) {
            scene.remove(b.mesh)
            boosters.splice(i, 1)
          }
        }

        // Maintain healthy traffic count scaled by score intensity
        const targetTraffic = Math.min(10, 5 + Math.floor(intensity * 5))
        if (traffic.length < targetTraffic) {
          spawnWave(-155 - Math.random() * 18, distScore)
        }
      } else {
        audio.update(false, 0, false, false)
        motionBlurPass.uniforms['damp'].value = 0.0
        for (const f of flames) f.visible = false
        if (nitroLight) nitroLight.intensity = 0
        car.position.y = Math.sin(now * 0.003) * 0.03
        for (const item of sceneryItems) {
          item.obj.position.z += 7 * dt
          if (item.obj.position.z > 14) item.obj.position.z -= 182
        }
        kerbTex.offset.y -= 7 * dt * 0.17
        roadMaps.map.offset.y -= 7 * dt * 0.13
        roadMaps.normalMap.offset.y = roadMaps.map.offset.y
        roadMaps.roughnessMap.offset.y = roadMaps.map.offset.y
      }

      const mode = camModeRef.current
      const shakeX = shakeTimer > 0 ? (Math.random() - 0.5) * 0.35 : 0
      const shakeY = shakeTimer > 0 ? (Math.random() - 0.5) * 0.25 : 0
      if (mode === 'chase') {
        camera.position.lerp(new THREE.Vector3(car.position.x * 0.45 + shakeX, 2.75 + shakeY, 6.6), 0.14)
        camera.lookAt(car.position.x * 0.7, 0.9, -12)
      } else if (mode === 'bumper') {
        camera.position.lerp(new THREE.Vector3(car.position.x + shakeX, 0.72 + shakeY, -2.35), 0.4)
        camera.lookAt(car.position.x, 0.65, -24)
      } else if (mode === 'hood') {
        camera.position.lerp(new THREE.Vector3(car.position.x + shakeX, 1.32 + shakeY, -0.3), 0.45)
        camera.lookAt(car.position.x, 0.95, -22)
      } else {
        const ang = now * 0.00045
        camera.position.set(car.position.x + Math.sin(ang) * 5.2, 2.35, 5.2 + Math.cos(ang) * 1.8)
        camera.lookAt(car.position.x, 0.7, -4)
      }
      const targetFov = usingNitro || padBoost > 0 ? 70 : 58
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.09)
        camera.updateProjectionMatrix()
      }

      composer.render()
    }

    resetWorld()
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      audio.dispose()
      composer.dispose()
      ctx.dispose()
    }
  }, [quality])

  return (
    <div className="relative h-full w-full select-none overflow-hidden rounded-2xl bg-black">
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
              onPointerDown={() => (steerRef.current = -1)}
              onPointerUp={() => (steerRef.current = 0)}
              onPointerLeave={() => (steerRef.current = 0)}
              className="rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-xs font-bold text-white backdrop-blur active:scale-95"
            >
              ◀ Left
            </button>
            <button
              type="button"
              onPointerDown={() => (steerRef.current = 1)}
              onPointerUp={() => (steerRef.current = 0)}
              onPointerLeave={() => (steerRef.current = 0)}
              className="rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-xs font-bold text-white backdrop-blur active:scale-95"
            >
              Right ▶
            </button>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onPointerDown={() => (throttleRef.current = -1)}
              onPointerUp={() => (throttleRef.current = 0)}
              onPointerLeave={() => (throttleRef.current = 0)}
              className="rounded-xl border border-rose-400/35 bg-rose-500/20 px-3.5 py-3 text-xs font-bold text-rose-200 backdrop-blur active:scale-95"
            >
              Brake
            </button>
            <button
              type="button"
              onPointerDown={() => (throttleRef.current = 1)}
              onPointerUp={() => (throttleRef.current = 0)}
              onPointerLeave={() => (throttleRef.current = 0)}
              className="rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3.5 py-3 text-xs font-bold text-emerald-200 backdrop-blur active:scale-95"
            >
              Gas
            </button>
            <button
              type="button"
              onPointerDown={() => (driftBtnRef.current = true)}
              onPointerUp={() => (driftBtnRef.current = false)}
              onPointerLeave={() => (driftBtnRef.current = false)}
              className="rounded-xl border border-amber-400/40 bg-amber-500/25 px-4 py-3 text-xs font-bold text-amber-200 backdrop-blur active:scale-95"
            >
              Drift
            </button>
            <button
              type="button"
              onPointerDown={() => (nitroBtnRef.current = true)}
              onPointerUp={() => (nitroBtnRef.current = false)}
              onPointerLeave={() => (nitroBtnRef.current = false)}
              className="rounded-xl border border-cyan-400/40 bg-cyan-500/25 px-4 py-3 text-xs font-bold text-cyan-200 backdrop-blur active:scale-95"
            >
              Nitro
            </button>
          </div>
        </div>
      )}

      {phase !== 'playing' && (
        <div className="absolute inset-0 grid place-items-center bg-black/55 p-6 text-center backdrop-blur-sm">
          <div className="max-w-md space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">PBR Traffic · Drift · Nitro</p>
            <h3 className="font-display text-3xl font-black text-white">
              {phase === 'ready' ? 'NEON HYPERDRIVE' : 'RACE OVER'}
            </h3>
            <p className="text-xs text-white/80">
              {phase === 'ready'
                ? 'Steer: A/D · Gas/Brake: W/S · Drift: Space · Nitro: Shift · Camera: C'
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
