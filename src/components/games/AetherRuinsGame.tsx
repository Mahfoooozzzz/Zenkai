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

export function AetherRuinsGame({ quality, sound }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [relics, setRelics] = useState(0)
  const [best, setBest] = useState(() => getBestScore('aether-ruins'))

  const phaseRef = useRef<'ready' | 'playing' | 'over'>('ready')
  const soundRef = useRef(sound)
  soundRef.current = sound
  const startFnRef = useRef<() => void>(() => {})
  const jumpFnRef = useRef<() => void>(() => {})
  const laneRef = useRef(0) // -1, 0, 1

  useEffect(() => {
    const el = mountRef.current
    if (!el) return

    const ctx = createPbrContext(el, quality, 54)
    const { scene, camera, renderer } = ctx
    scene.background = new THREE.Color('#090d16')
    scene.fog = new THREE.FogExp2('#090d16', 0.022)

    camera.position.set(0, 4.4, 8.2)
    camera.lookAt(0, 1.2, -8)

    scene.add(new THREE.HemisphereLight('#fde68a', '#1e1b4b', 0.9))
    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.1)
    keyLight.position.set(9, 16, 10)
    if (quality === 'ultra') {
      keyLight.castShadow = true
      keyLight.shadow.mapSize.set(1024, 1024)
      keyLight.shadow.camera.near = 1
      keyLight.shadow.camera.far = 55
    }
    scene.add(keyLight)

    // Reflective obsidian water below the temple
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#071324',
      metalness: 0.8,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.0,
    })
    const water = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), waterMat)
    water.rotation.x = -Math.PI / 2
    water.position.y = -2.2
    scene.add(water)

    // Temple Stone PBR Floor
    const stoneTex = makeGridPbrTextures({ baseHex: '#1c1f2b', lineHex: '#f59e0b', repeatX: 3, repeatY: 24 })
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneTex.map,
      roughnessMap: stoneTex.roughnessMap,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      metalness: 0.3,
      roughness: 0.45,
      envMapIntensity: 1.2,
    })
    const pathMesh = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.0, 150), stoneMat)
    pathMesh.position.set(0, -0.5, -60)
    pathMesh.receiveShadow = true
    scene.add(pathMesh)

    // Articulated 3D Explorer Knight-Bot Model
    const player = new THREE.Group()
    const armorTex = makeBrushedMetalTextures('#334155', '#64748b')
    const armorMat = new THREE.MeshPhysicalMaterial({
      map: armorTex.map,
      roughnessMap: armorTex.roughnessMap,
      metalness: 0.85,
      roughness: 0.24,
      clearcoat: 0.8,
      envMapIntensity: 1.7,
    })
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: '#fbbf24',
      metalness: 0.95,
      roughness: 0.14,
      clearcoat: 1.0,
      envMapIntensity: 2.0,
    })
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 2.5,
    })

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.92, 0.46), armorMat)
    torso.position.y = 1.18
    torso.castShadow = true
    player.add(torso)

    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), coreMat)
    chestCore.position.set(0, 1.24, -0.25)
    player.add(chestCore)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.5, 0.52), armorMat)
    head.position.y = 1.96
    head.castShadow = true
    player.add(head)

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), goldMat)
    visor.position.set(0, 1.98, -0.26)
    player.add(visor)

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), armorMat)
    armL.position.set(-0.54, 1.16, 0)
    armL.castShadow = true
    player.add(armL)
    const armR = armL.clone()
    armR.position.x = 0.54
    player.add(armR)

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.74, 0.28), goldMat)
    legL.position.set(-0.22, 0.37, 0)
    legL.castShadow = true
    player.add(legL)
    const legR = legL.clone()
    legR.position.x = 0.22
    player.add(legR)

    const lantern = new THREE.PointLight('#fbbf24', 2.2, 10)
    lantern.position.set(0, 1.7, -0.6)
    player.add(lantern)
    scene.add(player)

    // Relics & Temple Traps
    interface Item {
      mesh: THREE.Object3D
      kind: 'relic' | 'trap'
      hit?: boolean
    }
    const items: Item[] = []
    const trapMat = new THREE.MeshPhysicalMaterial({
      color: '#ef4444',
      emissive: '#7f1d1d',
      emissiveIntensity: 0.7,
      metalness: 0.85,
      roughness: 0.2,
      clearcoat: 0.8,
    })

    const lanePositions = [-2.5, 0, 2.5]
    const spawnItem = (zPos: number) => {
      const isRelic = Math.random() < 0.45
      const lx = lanePositions[Math.floor(Math.random() * lanePositions.length)]
      if (isRelic) {
        const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), goldMat)
        mesh.position.set(lx, 1.15, zPos)
        mesh.castShadow = true
        scene.add(mesh)
        items.push({ mesh, kind: 'relic' })
      } else {
        const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.35, 4), trapMat)
        mesh.position.set(lx, 0.68, zPos)
        mesh.castShadow = true
        scene.add(mesh)
        items.push({ mesh, kind: 'trap' })
      }
    }

    let velY = 0
    let jumpsLeft = 2
    let runDist = 0
    let relicCount = 0
    let runTime = 0

    const resetWorld = () => {
      for (const it of items) scene.remove(it.mesh)
      items.length = 0
      laneRef.current = 0
      player.position.set(0, 0, 0)
      velY = 0
      jumpsLeft = 2
      runDist = 0
      relicCount = 0
      setScore(0)
      setRelics(0)
      for (let z = -24; z >= -130; z -= 14) spawnItem(z)
    }

    const doJump = () => {
      if (phaseRef.current !== 'playing') return
      if (jumpsLeft > 0) {
        velY = jumpsLeft === 2 ? 11.5 : 10.2
        jumpsLeft--
        if (soundRef.current) playTone(jumpsLeft === 1 ? 420 : 580, 0.1, 'sine', 0.08)
      }
    }
    jumpFnRef.current = doJump

    const startGame = () => {
      resetWorld()
      phaseRef.current = 'playing'
      setPhase('playing')
      if (soundRef.current) playTone(480, 0.12, 'triangle', 0.07)
    }
    startFnRef.current = startGame

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') laneRef.current = Math.max(-1, laneRef.current - 1)
      if (e.code === 'ArrowRight' || e.code === 'KeyD') laneRef.current = Math.min(1, laneRef.current + 1)
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault()
        if (phaseRef.current !== 'playing') startGame()
        else doJump()
      }
    }
    window.addEventListener('keydown', onKeyDown)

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
        runTime += dt
        const speed = Math.min(28, 13.5 + runDist * 0.015)

        // Lane smooth glide + jump physics
        const targetX = lanePositions[laneRef.current + 1]
        player.position.x = THREE.MathUtils.lerp(player.position.x, targetX, 0.2)
        velY -= 29 * dt
        player.position.y += velY * dt
        if (player.position.y <= 0) {
          player.position.y = 0
          velY = 0
          jumpsLeft = 2
        }

        // Running limb articulation
        const swing = Math.sin(runTime * 14) * 0.65
        legL.rotation.x = player.position.y > 0.1 ? 0.35 : swing
        legR.rotation.x = player.position.y > 0.1 ? -0.35 : -swing
        armL.rotation.x = -swing * 0.8
        armR.rotation.x = swing * 0.8

        stoneTex.map.offset.y -= speed * dt * 0.16
        stoneTex.normalMap.offset.y = stoneTex.map.offset.y
        stoneTex.roughnessMap.offset.y = stoneTex.map.offset.y

        runDist += speed * dt * 0.8
        const total = Math.floor(runDist + relicCount * 20)
        setScore(total)

        for (let i = items.length - 1; i >= 0; i--) {
          const it = items[i]
          it.mesh.position.z += speed * dt
          if (it.kind === 'relic') it.mesh.rotation.y += dt * 3.0

          const dz = Math.abs(it.mesh.position.z - player.position.z)
          const dx = Math.abs(it.mesh.position.x - player.position.x)
          const dy = Math.abs(it.mesh.position.y - (player.position.y + 0.9))

          if (!it.hit && dz < 0.95 && dx < 0.9 && dy < 1.1) {
            it.hit = true
            if (it.kind === 'relic') {
              relicCount++
              setRelics(relicCount)
              scene.remove(it.mesh)
              items.splice(i, 1)
              spawnItem(-125 - Math.random() * 15)
              if (soundRef.current) playTone(920, 0.12, 'sine', 0.08)
              continue
            } else {
              phaseRef.current = 'over'
              setPhase('over')
              setBest(saveBestScore('aether-ruins', total))
              if (soundRef.current) playTone(160, 0.25, 'sawtooth', 0.1)
              break
            }
          }

          if (it.mesh.position.z > 9) {
            scene.remove(it.mesh)
            items.splice(i, 1)
            spawnItem(-125 - Math.random() * 15)
          }
        }
      } else {
        player.rotation.y = Math.sin(now * 0.0012) * 0.35
      }

      renderer.render(scene, camera)
    }

    resetWorld()
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      ctx.dispose()
    }
  }, [quality])

  return (
    <div className="relative h-full w-full select-none overflow-hidden rounded-2xl bg-black">
      <div ref={mountRef} className="h-full w-full" />

      <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between text-white">
        <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 backdrop-blur-md">
          <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">Score</div>
          <div className="font-display text-2xl font-black leading-none">{score}</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 text-right backdrop-blur-md">
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Relics</div>
            <div className="font-mono text-sm font-bold">{relics}</div>
          </div>
          <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 text-right backdrop-blur-md">
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/60">Best</div>
            <div className="font-mono text-sm font-bold">{best}</div>
          </div>
        </div>
      </div>

      {phase === 'playing' && (
        <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 md:hidden">
          <button
            type="button"
            onClick={() => (laneRef.current = Math.max(-1, laneRef.current - 1))}
            className="rounded-2xl border border-white/20 bg-black/60 px-6 py-3.5 text-sm font-bold text-white backdrop-blur active:scale-95"
          >
            ◀
          </button>
          <button
            type="button"
            onClick={() => jumpFnRef.current()}
            className="flex-1 rounded-2xl border border-amber-400/40 bg-amber-500/20 py-3.5 text-sm font-bold text-amber-200 backdrop-blur active:scale-95"
          >
            Jump (2x)
          </button>
          <button
            type="button"
            onClick={() => (laneRef.current = Math.min(1, laneRef.current + 1))}
            className="rounded-2xl border border-white/20 bg-black/60 px-6 py-3.5 text-sm font-bold text-white backdrop-blur active:scale-95"
          >
            ▶
          </button>
        </div>
      )}

      {phase !== 'playing' && (
        <div className="absolute inset-0 grid place-items-center bg-black/55 p-6 text-center backdrop-blur-sm">
          <div className="max-w-sm space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">3D PBR Adventure Runner</p>
            <h3 className="font-display text-3xl font-black text-white">
              {phase === 'ready' ? 'AETHER RUINS' : 'FALLEN IN THE RUINS'}
            </h3>
            <p className="text-xs text-white/75">
              {phase === 'ready'
                ? 'Move with A/D or Left/Right, Jump & Double-Jump with Space/W. Collect gold relics and leap over traps.'
                : `Final Score: ${score} · Relics: ${relics} · Best: ${best}`}
            </p>
            <button
              type="button"
              onClick={() => startFnRef.current()}
              className="rounded-full bg-amber-400 px-7 py-2.5 text-sm font-bold text-black transition hover:brightness-110 active:scale-95"
            >
              {phase === 'ready' ? 'Enter Temple' : 'Run Again'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
