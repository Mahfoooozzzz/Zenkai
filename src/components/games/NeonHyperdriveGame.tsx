import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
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
  playTone,
  saveBestScore,
  type PbrQuality,
} from '../../lib/games/pbrEngine'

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

/** Build a sculpted high-poly 3D supercar with wheel arches, 5-spoke rims, brake calipers, clearcoat paint & twin nitro flames. */
function buildSculptedSupercar(quality: PbrQuality) {
  const car = new THREE.Group()

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: '#d9163c',
    metalness: 0.72,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMapIntensity: 2.1,
  })
  const carbonTex = makeBrushedMetalTextures('#0d111a', '#242c3d')
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: carbonTex.map,
    roughnessMap: carbonTex.roughnessMap,
    metalness: 0.65,
    roughness: 0.28,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.5,
  })
  const alloyMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.96,
    roughness: 0.14,
    envMapIntensity: 2.0,
  })
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#111318',
    metalness: 0.08,
    roughness: 0.86,
  })
  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#b45309',
    emissiveIntensity: 0.4,
    metalness: 0.7,
    roughness: 0.25,
  })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#030712',
    metalness: 0.15,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transmission: 0.35,
    ior: 1.52,
    envMapIntensity: 2.4,
  })
  const headGlow = new THREE.MeshStandardMaterial({
    color: '#fff7ed',
    emissive: '#fed7aa',
    emissiveIntensity: 3.2,
  })
  const tailGlow = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    emissive: '#f43f5e',
    emissiveIntensity: 3.4,
  })

  // Sculpted side-profile extruded fuselage (high bevel segments for smooth curves)
  const profile = new THREE.Shape()
  profile.moveTo(-2.15, 0.22)
  profile.lineTo(-2.1, 0.44)
  profile.quadraticCurveTo(-1.55, 0.62, -0.9, 0.66)
  profile.quadraticCurveTo(-0.35, 1.02, 0.25, 1.03)
  profile.quadraticCurveTo(1.05, 0.92, 1.85, 0.76)
  profile.lineTo(2.1, 0.56)
  profile.lineTo(2.12, 0.24)
  profile.closePath()

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.12,
    bevelSegments: quality === 'ultra' ? 6 : 3,
    curveSegments: quality === 'ultra' ? 24 : 12,
  })
  bodyGeo.center()
  bodyGeo.rotateY(Math.PI / 2)
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat)
  bodyMesh.position.y = 0.58
  bodyMesh.castShadow = true
  bodyMesh.receiveShadow = true
  car.add(bodyMesh)

  // Curved glass canopy
  const canopyGeo = new THREE.SphereGeometry(0.76, quality === 'ultra' ? 36 : 18, 24)
  canopyGeo.scale(0.95, 0.42, 1.45)
  const canopy = new THREE.Mesh(canopyGeo, glassMat)
  canopy.position.set(0, 0.88, -0.08)
  canopy.castShadow = true
  car.add(canopy)

  // Carbon front splitter, side skirts & rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 0.55), carbonMat)
  splitter.position.set(0, 0.22, -2.02)
  splitter.castShadow = true
  car.add(splitter)

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 0.42), carbonMat)
  diffuser.position.set(0, 0.24, 2.02)
  car.add(diffuser)

  // Sculpted GT wing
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

  // LED light bars
  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.06), headGlow)
  frontBar.position.set(0, 0.48, -2.18)
  car.add(frontBar)
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 0.06), tailGlow)
  rearBar.position.set(0, 0.66, 2.14)
  car.add(rearBar)

  // High-poly 5-spoke alloy wheels + tires + brake rotors & calipers
  const wheels: THREE.Group[] = []
  const tireGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.3, quality === 'ultra' ? 32 : 18)
  tireGeo.rotateZ(Math.PI / 2)
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.31, 20)
  rimGeo.rotateZ(Math.PI / 2)
  const rotorGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.12, 16)
  rotorGeo.rotateZ(Math.PI / 2)

  for (const [wx, wz] of [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.34], [0.96, 1.34]]) {
    const wg = new THREE.Group()
    wg.position.set(wx, 0.37, wz)
    const tire = new THREE.Mesh(tireGeo, tireMat)
    tire.castShadow = true
    wg.add(tire)
    const rim = new THREE.Mesh(rimGeo, alloyMat)
    wg.add(rim)
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.045, 0.42), alloyMat)
      spoke.rotation.x = (s * Math.PI) / 5
      wg.add(spoke)
    }
    const rotor = new THREE.Mesh(rotorGeo, caliperMat)
    wg.add(rotor)
    car.add(wg)
    wheels.push(wg)
  }

  // Twin Nitro Booster Flames + Lights
  const flameMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9 })
  const flames: THREE.Mesh[] = []
  for (const fx of [-0.42, 0.42]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.25, 16), flameMat)
    cone.rotation.x = Math.PI / 2
    cone.position.set(fx, 0.42, 2.75)
    cone.visible = false
    car.add(cone)
    flames.push(cone)
  }
  const nitroLight = new THREE.PointLight('#38bdf8', 0, 12)
  nitroLight.position.set(0, 0.45, 2.5)
  car.add(nitroLight)

  const headLight = new THREE.SpotLight('#ffedd5', 4.5, 42, Math.PI / 5, 0.55, 1.2)
  headLight.position.set(0, 0.55, -2.1)
  headLight.target.position.set(0, 0.1, -18)
  car.add(headLight, headLight.target)

  return { car, wheels, flames, nitroLight }
}

export function NeonHyperdriveGame({ quality, sound }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => getBestScore('neon-hyperdrive'))
  const [speedKmh, setSpeedKmh] = useState(215)
  const [nitro, setNitro] = useState(100)
  const [camMode, setCamMode] = useState<CamMode>('chase')

  const phaseRef = useRef<'ready' | 'playing' | 'over'>('ready')
  const soundRef = useRef(sound)
  soundRef.current = sound
  const camModeRef = useRef<CamMode>('chase')
  camModeRef.current = camMode

  const startFnRef = useRef<() => void>(() => {})
  const steerRef = useRef(0)
  const nitroBtnRef = useRef(false)

  useEffect(() => {
    const el = mountRef.current
    if (!el) return

    const ctx = createPbrContext(el, quality, 58)
    const { scene, camera, renderer } = ctx
    scene.background = new THREE.Color('#130b14')
    scene.fog = new THREE.FogExp2('#1c1018', 0.0145)

    // Sunset Sky Dome (non-flat procedural gradient)
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#070b1a') },
        midColor: { value: new THREE.Color('#2c162b') },
        horizonColor: { value: new THREE.Color('#f97316') },
      },
      vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 topColor, midColor, horizonColor;
        varying vec3 vPos;
        void main() {
          float h = clamp(normalize(vPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.24, 0.78, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(210, 32, 20), skyMat))

    // One Low Warm Sun + Soft Shadows
    scene.add(new THREE.HemisphereLight('#fdba74', '#0f172a', 0.62))
    const sun = new THREE.DirectionalLight('#ffb066', 3.1)
    sun.position.set(-16, 7.5, -42)
    if (quality === 'ultra') {
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      sun.shadow.camera.near = 2
      sun.shadow.camera.far = 115
      sun.shadow.camera.left = -16
      sun.shadow.camera.right = 16
      sun.shadow.camera.top = 18
      sun.shadow.camera.bottom = -12
      sun.shadow.bias = -0.0005
    }
    scene.add(sun)

    // Visible Sunset Sun Disc + Volumetric God-Ray Shafts
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(9, 32),
      new THREE.MeshBasicMaterial({ color: '#ffedd5', fog: false }),
    )
    sunDisc.position.set(-22, 11, -145)
    scene.add(sunDisc)

    const shaftMat = new THREE.MeshBasicMaterial({
      color: '#fb923c',
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    for (let i = 0; i < 4; i++) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(18, 95), shaftMat)
      shaft.position.set(-12 + i * 7, 14, -75 - i * 14)
      shaft.rotation.z = -0.42
      shaft.rotation.y = 0.22
      scene.add(shaft)
    }

    // Planar Reflection Mirror (Ultra) + Procedural Wet/Dry Asphalt PBR Surface
    const w0 = Math.max(el.clientWidth, 320)
    const h0 = Math.max(el.clientHeight, 240)
    if (quality === 'ultra') {
      const reflector = new Reflector(new THREE.PlaneGeometry(15, 190), {
        clipBias: 0.003,
        textureWidth: Math.floor(w0 * 0.75),
        textureHeight: Math.floor(h0 * 0.75),
        color: 0x555566,
      })
      reflector.rotation.x = -Math.PI / 2
      reflector.position.set(0, -0.02, -75)
      scene.add(reflector)
    }

    const roadMaps = makeAsphaltPbrMaps(2, 24, 512)
    const roadGeo = new THREE.PlaneGeometry(15, 190)
    roadGeo.setAttribute('uv2', roadGeo.attributes.uv)
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadMaps.map,
      normalMap: roadMaps.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: roadMaps.roughnessMap,
      aoMap: roadMaps.aoMap,
      aoMapIntensity: 1.1,
      metalness: 0.28,
      roughness: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.75,
      transparent: quality === 'ultra',
      opacity: quality === 'ultra' ? 0.76 : 1.0,
    })
    const road = new THREE.Mesh(roadGeo, roadMat)
    road.rotation.x = -Math.PI / 2
    road.position.set(0, 0, -75)
    road.receiveShadow = true
    scene.add(road)

    // Guardrails with warm metallic reflection
    const railMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      emissive: '#f43f5e',
      emissiveIntensity: 1.25,
      metalness: 0.88,
      roughness: 0.22,
    })
    for (const side of [-7.6, 7.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 190), railMat)
      rail.position.set(side, 0.31, -75)
      rail.castShadow = true
      scene.add(rail)
    }

    const { car, wheels, flames, nitroLight } = buildSculptedSupercar(quality)
    scene.add(car)

    // Post-processing: Bloom + Motion Blur (AfterimagePass) + ACES OutputPass
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(w0, h0), quality === 'ultra' ? 0.55 : 0.3, 0.55, 0.82)
    composer.addPass(bloomPass)
    const motionBlurPass = new AfterimagePass(0.0)
    composer.addPass(motionBlurPass)
    composer.addPass(new OutputPass())

    // Boosters, Turbo Rings & Barriers
    interface Prop {
      mesh: THREE.Object3D
      kind: 'block' | 'ring' | 'pad'
      hit?: boolean
    }
    const props: Prop[] = []
    const blockMat = new THREE.MeshPhysicalMaterial({
      color: '#fb923c',
      emissive: '#9a3412',
      emissiveIntensity: 0.55,
      metalness: 0.78,
      roughness: 0.18,
      clearcoat: 1.0,
    })
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#06b6d4',
      emissiveIntensity: 2.6,
      metalness: 0.9,
      roughness: 0.1,
    })
    const padMat = new THREE.MeshStandardMaterial({
      color: '#a855f7',
      emissive: '#9333ea',
      emissiveIntensity: 2.8,
      metalness: 0.85,
      roughness: 0.12,
    })

    const lanes = [-4.5, -1.5, 1.5, 4.5]
    const spawnProp = (zPos: number) => {
      const r = Math.random()
      const laneX = lanes[Math.floor(Math.random() * lanes.length)]
      if (r < 0.22) {
        const mesh = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.14, 18, 36), ringMat)
        mesh.position.set(laneX, 1.1, zPos)
        scene.add(mesh)
        props.push({ mesh, kind: 'ring' })
      } else if (r < 0.36) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 3.2), padMat)
        mesh.position.set(laneX, 0.05, zPos)
        scene.add(mesh)
        props.push({ mesh, kind: 'pad' })
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.35, 1.95), blockMat)
        mesh.position.set(laneX, 0.68, zPos)
        mesh.castShadow = true
        mesh.receiveShadow = true
        scene.add(mesh)
        props.push({ mesh, kind: 'block' })
      }
    }

    let carX = 0
    let speed = 35
    let distScore = 0
    let nitroFuel = 100
    let padBoost = 0
    const keys = new Set<string>()

    const resetWorld = () => {
      for (const p of props) scene.remove(p.mesh)
      props.length = 0
      carX = 0
      car.position.set(0, 0, 0)
      car.rotation.set(0, 0, 0)
      speed = 35
      distScore = 0
      nitroFuel = 100
      padBoost = 0
      setScore(0)
      setNitro(100)
      setSpeedKmh(215)
      for (let z = -34; z >= -160; z -= 17) spawnProp(z)
    }

    const startGame = () => {
      resetWorld()
      phaseRef.current = 'playing'
      setPhase('playing')
      if (soundRef.current) playTone(520, 0.12, 'sawtooth', 0.07)
    }
    startFnRef.current = startGame

    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code)
      if (e.code === 'KeyC') {
        setCamMode((m) => CAM_ORDER[(CAM_ORDER.indexOf(m) + 1) % CAM_ORDER.length])
      }
      if ((e.code === 'Space' || e.code === 'Enter') && phaseRef.current !== 'playing') {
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
        nitroFuel > 1 &&
        (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('ArrowUp') || keys.has('KeyW') || nitroBtnRef.current)

      if (isPlaying) {
        const left = keys.has('ArrowLeft') || keys.has('KeyA') || steerRef.current < 0
        const right = keys.has('ArrowRight') || keys.has('KeyD') || steerRef.current > 0
        const dir = (right ? 1 : 0) - (left ? 1 : 0)

        carX = THREE.MathUtils.clamp(carX + dir * 14 * dt, -5.5, 5.5)
        car.position.x = THREE.MathUtils.lerp(car.position.x, carX, 0.22)
        car.rotation.z = THREE.MathUtils.lerp(car.rotation.z, -dir * 0.14, 0.16)
        car.rotation.y = THREE.MathUtils.lerp(car.rotation.y, -dir * 0.08, 0.16)

        if (usingNitro) nitroFuel = Math.max(0, nitroFuel - dt * 34)
        else nitroFuel = Math.min(100, nitroFuel + dt * 5)
        if (padBoost > 0) padBoost -= dt
        setNitro(Math.round(nitroFuel))

        const boosting = usingNitro || padBoost > 0
        const targetSpeed = Math.min(86, 35 + distScore * 0.02 + (usingNitro ? 24 : 0) + (padBoost > 0 ? 18 : 0))
        speed = THREE.MathUtils.lerp(speed, targetSpeed, 0.07)

        for (const f of flames) {
          f.visible = boosting
          if (boosting) f.scale.y = 0.8 + Math.random() * 0.55
        }
        nitroLight.intensity = boosting ? 4.5 : 0

        // Motion Blur scales with speed + Nitro
        motionBlurPass.uniforms['damp'].value = boosting ? 0.68 : THREE.MathUtils.clamp((speed - 34) * 0.011, 0.12, 0.48)

        roadMaps.map.offset.y -= speed * dt * 0.13
        roadMaps.normalMap.offset.y = roadMaps.map.offset.y
        roadMaps.roughnessMap.offset.y = roadMaps.map.offset.y
        roadMaps.aoMap.offset.y = roadMaps.map.offset.y

        for (const w of wheels) w.rotation.x -= speed * dt * 0.55

        distScore += speed * dt * 0.52
        setScore(Math.floor(distScore))
        setSpeedKmh(Math.round(speed * 6.2))

        for (let i = props.length - 1; i >= 0; i--) {
          const p = props[i]
          p.mesh.position.z += speed * dt
          if (p.kind === 'ring') p.mesh.rotation.z += dt * 2.5

          const dz = Math.abs(p.mesh.position.z - car.position.z)
          const dx = Math.abs(p.mesh.position.x - car.position.x)
          if (!p.hit && dz < 2.0 && dx < 1.38) {
            p.hit = true
            if (p.kind === 'ring' || p.kind === 'pad') {
              padBoost = p.kind === 'pad' ? 2.2 : 1.5
              nitroFuel = Math.min(100, nitroFuel + 28)
              distScore += p.kind === 'ring' ? 30 : 20
              scene.remove(p.mesh)
              props.splice(i, 1)
              spawnProp(-155 - Math.random() * 20)
              if (soundRef.current) playTone(p.kind === 'ring' ? 880 : 720, 0.14, 'sine', 0.08)
              continue
            } else {
              phaseRef.current = 'over'
              setPhase('over')
              setBest(saveBestScore('neon-hyperdrive', distScore))
              if (soundRef.current) playTone(135, 0.28, 'sawtooth', 0.1)
              break
            }
          }

          if (p.mesh.position.z > 12) {
            scene.remove(p.mesh)
            props.splice(i, 1)
            spawnProp(-155 - Math.random() * 22)
          }
        }
      } else {
        motionBlurPass.uniforms['damp'].value = 0.0
        for (const f of flames) f.visible = false
        nitroLight.intensity = 0
        car.position.y = Math.sin(now * 0.003) * 0.04
        roadMaps.map.offset.y -= 7 * dt * 0.13
        roadMaps.normalMap.offset.y = roadMaps.map.offset.y
        roadMaps.roughnessMap.offset.y = roadMaps.map.offset.y
      }

      // Dynamic Camera Angles
      const mode = camModeRef.current
      if (mode === 'chase') {
        camera.position.lerp(new THREE.Vector3(car.position.x * 0.45, 2.75, 6.6), 0.14)
        camera.lookAt(car.position.x * 0.7, 0.9, -12)
      } else if (mode === 'bumper') {
        camera.position.lerp(new THREE.Vector3(car.position.x, 0.72, -2.35), 0.4)
        camera.lookAt(car.position.x, 0.65, -24)
      } else if (mode === 'hood') {
        camera.position.lerp(new THREE.Vector3(car.position.x, 1.32, -0.3), 0.45)
        camera.lookAt(car.position.x, 0.95, -22)
      } else {
        const ang = now * 0.00045
        camera.position.set(car.position.x + Math.sin(ang) * 5.2, 2.35, 5.2 + Math.cos(ang) * 1.8)
        camera.lookAt(car.position.x, 0.7, -4)
      }
      const targetFov = usingNitro || padBoost > 0 ? 72 : 58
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
          <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 backdrop-blur-md">
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Score</div>
            <div className="font-display text-2xl font-black leading-none">{score}</div>
          </div>
          <div className="w-36 rounded-xl border border-white/15 bg-black/55 px-3 py-1.5 backdrop-blur-md">
            <div className="mb-1 flex justify-between text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              <span>Nitro</span>
              <span>{nitro}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 transition-all duration-75" style={{ width: `${nitro}%` }} />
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

      {/* Touch & Nitro Controls */}
      {phase === 'playing' && (
        <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 md:hidden">
          <button
            type="button"
            onPointerDown={() => (steerRef.current = -1)}
            onPointerUp={() => (steerRef.current = 0)}
            onPointerLeave={() => (steerRef.current = 0)}
            className="rounded-2xl border border-white/20 bg-black/60 px-6 py-4 text-sm font-bold text-white backdrop-blur active:scale-95"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={() => (nitroBtnRef.current = true)}
            onPointerUp={() => (nitroBtnRef.current = false)}
            onPointerLeave={() => (nitroBtnRef.current = false)}
            className="flex-1 rounded-2xl border border-cyan-400/40 bg-cyan-500/20 py-4 text-sm font-bold text-cyan-200 backdrop-blur active:scale-95"
          >
            NITRO BOOST
          </button>
          <button
            type="button"
            onPointerDown={() => (steerRef.current = 1)}
            onPointerUp={() => (steerRef.current = 0)}
            onPointerLeave={() => (steerRef.current = 0)}
            className="rounded-2xl border border-white/20 bg-black/60 px-6 py-4 text-sm font-bold text-white backdrop-blur active:scale-95"
          >
            ▶
          </button>
        </div>
      )}

      {phase !== 'playing' && (
        <div className="absolute inset-0 grid place-items-center bg-black/55 p-6 text-center backdrop-blur-sm">
          <div className="max-w-md space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">PBR Planar Reflections · Bloom · Motion Blur</p>
            <h3 className="font-display text-3xl font-black text-white">
              {phase === 'ready' ? 'NEON HYPERDRIVE' : 'CRASHED'}
            </h3>
            <p className="text-xs text-white/80">
              {phase === 'ready'
                ? 'Steer: A/D or ←/→ · Nitro Boost: Shift or W/↑ · Camera Angle: C'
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
