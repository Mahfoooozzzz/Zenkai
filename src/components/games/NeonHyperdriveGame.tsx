import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  createPbrContext,
  getBestScore,
  makeBrushedMetalTextures,
  makeGridPbrTextures,
  playTone,
  saveBestScore,
  type PbrQuality,
} from '../../lib/games/pbrEngine'

interface Props {
  quality: PbrQuality
  sound: boolean
}

export function NeonHyperdriveGame({ quality, sound }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => getBestScore('neon-hyperdrive'))
  const [speedKmh, setSpeedKmh] = useState(210)
  const phaseRef = useRef<'ready' | 'playing' | 'over'>('ready')
  const soundRef = useRef(sound)
  soundRef.current = sound

  const startFnRef = useRef<() => void>(() => {})
  const steerRef = useRef(0)

  useEffect(() => {
    const el = mountRef.current
    if (!el) return

    const ctx = createPbrContext(el, quality, 60)
    const { scene, camera, renderer } = ctx
    scene.background = new THREE.Color('#040711')
    scene.fog = new THREE.FogExp2('#040711', 0.017)

    camera.position.set(0, 3.2, 7.2)
    camera.lookAt(0, 0.9, -10)

    // Lighting for PBR + specular reflections
    scene.add(new THREE.HemisphereLight('#7dd3fc', '#0f172a', 0.85))
    const sun = new THREE.DirectionalLight('#ffffff', 2.2)
    sun.position.set(10, 18, 12)
    if (quality === 'ultra') {
      sun.castShadow = true
      sun.shadow.mapSize.set(1024, 1024)
      sun.shadow.camera.near = 1
      sun.shadow.camera.far = 65
      sun.shadow.camera.left = -12
      sun.shadow.camera.right = 12
      sun.shadow.camera.top = 12
      sun.shadow.camera.bottom = -12
    }
    scene.add(sun)

    // Reflective PBR Highway
    const roadTex = makeGridPbrTextures({ baseHex: '#0a0f1d', lineHex: '#22d3ee', repeatX: 3, repeatY: 28 })
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadTex.map,
      roughnessMap: roadTex.roughnessMap,
      normalMap: roadTex.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      metalness: 0.45,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.5,
    })
    const road = new THREE.Mesh(new THREE.PlaneGeometry(14, 180), roadMat)
    road.rotation.x = -Math.PI / 2
    road.position.z = -70
    road.receiveShadow = true
    scene.add(road)

    // Neon guardrails
    const railMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#e11d48',
      emissiveIntensity: 1.6,
      metalness: 0.85,
      roughness: 0.2,
    })
    for (const side of [-7.1, 7.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.55, 180), railMat)
      rail.position.set(side, 0.28, -70)
      scene.add(rail)
    }

    // Articulated 3D PBR Cyber-Racer Model
    const car = new THREE.Group()
    const metalTex = makeBrushedMetalTextures('#111827', '#334155')
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#e11d48',
      metalness: 0.78,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.8,
    })
    const trimMat = new THREE.MeshStandardMaterial({
      map: metalTex.map,
      roughnessMap: metalTex.roughnessMap,
      metalness: 0.9,
      roughness: 0.28,
      envMapIntensity: 1.4,
    })
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#020617',
      metalness: 0.2,
      roughness: 0.05,
      clearcoat: 1.0,
      transmission: 0.35,
      ior: 1.5,
      envMapIntensity: 2.2,
    })
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 2.8,
    })

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.48, 3.8), bodyMat)
    chassis.position.y = 0.48
    chassis.castShadow = true
    car.add(chassis)

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.28, 1.1), bodyMat)
    nose.position.set(0, 0.36, -2.1)
    nose.rotation.x = 0.12
    nose.castShadow = true
    car.add(nose)

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.42, 1.75), glassMat)
    canopy.position.set(0, 0.86, -0.15)
    canopy.castShadow = true
    car.add(canopy)

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.08, 0.45), trimMat)
    spoiler.position.set(0, 0.96, 1.65)
    spoiler.castShadow = true
    car.add(spoiler)

    // Wheels
    const wheels: THREE.Mesh[] = []
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 20)
    wheelGeo.rotateZ(Math.PI / 2)
    for (const [wx, wz] of [[-0.92, -1.2], [0.92, -1.2], [-0.92, 1.2], [0.92, 1.2]]) {
      const w = new THREE.Mesh(wheelGeo, trimMat)
      w.position.set(wx, 0.36, wz)
      w.castShadow = true
      car.add(w)
      wheels.push(w)
    }

    // Twin thrusters + underglow
    for (const tx of [-0.42, 0.42]) {
      const thr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.25, 16), glowMat)
      thr.rotation.x = Math.PI / 2
      thr.position.set(tx, 0.45, 1.95)
      car.add(thr)
    }
    const underLight = new THREE.PointLight('#38bdf8', 2.6, 8)
    underLight.position.set(0, 0.5, 1.6)
    car.add(underLight)
    scene.add(car)

    // Obstacles & Boost Rings
    interface Prop {
      mesh: THREE.Object3D
      kind: 'block' | 'ring'
      laneX: number
      hit?: boolean
    }
    const props: Prop[] = []
    const blockMat = new THREE.MeshPhysicalMaterial({
      color: '#f97316',
      emissive: '#9a3412',
      emissiveIntensity: 0.45,
      metalness: 0.75,
      roughness: 0.2,
      clearcoat: 0.9,
      envMapIntensity: 1.5,
    })
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: '#06b6d4',
      emissiveIntensity: 2.2,
      metalness: 0.9,
      roughness: 0.1,
    })

    const lanes = [-4.2, -1.4, 1.4, 4.2]
    const spawnProp = (zPos: number) => {
      const isRing = Math.random() < 0.28
      const laneX = lanes[Math.floor(Math.random() * lanes.length)]
      if (isRing) {
        const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.13, 14, 28), ringMat)
        mesh.position.set(laneX, 1.05, zPos)
        scene.add(mesh)
        props.push({ mesh, kind: 'ring', laneX })
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 1.9), blockMat)
        mesh.position.set(laneX, 0.68, zPos)
        mesh.castShadow = true
        mesh.receiveShadow = true
        scene.add(mesh)
        props.push({ mesh, kind: 'block', laneX })
      }
    }

    let carX = 0
    let speed = 34
    let distScore = 0
    let boostTimer = 0
    const keys = new Set<string>()

    const resetWorld = () => {
      for (const p of props) scene.remove(p.mesh)
      props.length = 0
      carX = 0
      car.position.set(0, 0, 0)
      car.rotation.set(0, 0, 0)
      speed = 34
      distScore = 0
      boostTimer = 0
      setScore(0)
      setSpeedKmh(210)
      for (let z = -34; z >= -150; z -= 18) spawnProp(z)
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
    })
    ro.observe(el)

    let last = performance.now()
    let raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now

      if (phaseRef.current === 'playing') {
        const left = keys.has('ArrowLeft') || keys.has('KeyA') || steerRef.current < 0
        const right = keys.has('ArrowRight') || keys.has('KeyD') || steerRef.current > 0
        const dir = (right ? 1 : 0) - (left ? 1 : 0)

        carX = THREE.MathUtils.clamp(carX + dir * 13.5 * dt, -5.2, 5.2)
        car.position.x = THREE.MathUtils.lerp(car.position.x, carX, 0.22)
        car.rotation.z = THREE.MathUtils.lerp(car.rotation.z, -dir * 0.14, 0.16)
        car.rotation.y = THREE.MathUtils.lerp(car.rotation.y, -dir * 0.08, 0.16)

        if (boostTimer > 0) boostTimer -= dt
        const targetSpeed = Math.min(72, 34 + distScore * 0.018 + (boostTimer > 0 ? 18 : 0))
        speed = THREE.MathUtils.lerp(speed, targetSpeed, 0.06)

        roadTex.map.offset.y -= speed * dt * 0.14
        roadTex.normalMap.offset.y = roadTex.map.offset.y
        roadTex.roughnessMap.offset.y = roadTex.map.offset.y

        for (const w of wheels) w.rotation.x -= speed * dt * 0.6
        camera.fov = THREE.MathUtils.lerp(camera.fov, boostTimer > 0 ? 70 : 60, 0.08)
        camera.updateProjectionMatrix()

        distScore += speed * dt * 0.5
        setScore(Math.floor(distScore))
        setSpeedKmh(Math.round(speed * 6.1))

        for (let i = props.length - 1; i >= 0; i--) {
          const p = props[i]
          p.mesh.position.z += speed * dt
          if (p.kind === 'ring') p.mesh.rotation.z += dt * 2.4

          const dz = Math.abs(p.mesh.position.z - car.position.z)
          const dx = Math.abs(p.mesh.position.x - car.position.x)
          if (!p.hit && dz < 1.9 && dx < 1.35) {
            p.hit = true
            if (p.kind === 'ring') {
              boostTimer = 2.0
              distScore += 25
              scene.remove(p.mesh)
              props.splice(i, 1)
              spawnProp(-145 - Math.random() * 20)
              if (soundRef.current) playTone(880, 0.14, 'sine', 0.08)
              continue
            } else {
              phaseRef.current = 'over'
              setPhase('over')
              setBest(saveBestScore('neon-hyperdrive', distScore))
              if (soundRef.current) playTone(140, 0.25, 'sawtooth', 0.1)
              break
            }
          }

          if (p.mesh.position.z > 10) {
            scene.remove(p.mesh)
            props.splice(i, 1)
            spawnProp(-145 - Math.random() * 22)
          }
        }
      } else {
        // Showcase idle orbit
        car.position.y = Math.sin(now * 0.003) * 0.06
        roadTex.map.offset.y -= 8 * dt * 0.14
        roadTex.normalMap.offset.y = roadTex.map.offset.y
        roadTex.roughnessMap.offset.y = roadTex.map.offset.y
      }

      renderer.render(scene, camera)
    }

    resetWorld()
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      ctx.dispose()
    }
  }, [quality])

  return (
    <div className="relative h-full w-full select-none overflow-hidden rounded-2xl bg-black">
      <div ref={mountRef} className="h-full w-full" />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between text-white">
        <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 backdrop-blur-md">
          <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-400">Score</div>
          <div className="font-display text-2xl font-black leading-none">{score}</div>
        </div>
        <div className="flex items-center gap-2">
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

      {/* Touch Steer Controls */}
      {phase === 'playing' && (
        <div className="absolute inset-x-4 bottom-4 flex justify-between md:hidden">
          <button
            type="button"
            onPointerDown={() => (steerRef.current = -1)}
            onPointerUp={() => (steerRef.current = 0)}
            onPointerLeave={() => (steerRef.current = 0)}
            className="rounded-2xl border border-white/20 bg-black/60 px-7 py-4 text-sm font-bold text-white backdrop-blur active:scale-95"
          >
            ◀ Left
          </button>
          <button
            type="button"
            onPointerDown={() => (steerRef.current = 1)}
            onPointerUp={() => (steerRef.current = 0)}
            onPointerLeave={() => (steerRef.current = 0)}
            className="rounded-2xl border border-white/20 bg-black/60 px-7 py-4 text-sm font-bold text-white backdrop-blur active:scale-95"
          >
            Right ▶
          </button>
        </div>
      )}

      {/* Ready / Game Over Overlay */}
      {phase !== 'playing' && (
        <div className="absolute inset-0 grid place-items-center bg-black/55 p-6 text-center backdrop-blur-sm">
          <div className="max-w-sm space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-400">3D PBR Arcade Racer</p>
            <h3 className="font-display text-3xl font-black text-white">
              {phase === 'ready' ? 'NEON HYPERDRIVE' : 'CRASHED'}
            </h3>
            <p className="text-xs text-white/75">
              {phase === 'ready'
                ? 'Steer with A/D or Left/Right arrows. Hit cyan boost rings and dodge orange barriers.'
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
