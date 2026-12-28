import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  createPbrContext,
  getBestScore,
  makeBrushedMetalTextures,
  playTone,
  saveBestScore,
  type PbrQuality,
} from '../../lib/games/pbrEngine'
import { makeStage } from './gameStage'

interface Props {
  quality: PbrQuality
  sound: boolean
}

export function SkyFlap3DGame({ quality, sound }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => getBestScore('sky-flap-3d'))

  const phaseRef = useRef<'ready' | 'playing' | 'over'>('ready')
  const soundRef = useRef(sound)
  soundRef.current = sound
  const flapFnRef = useRef<() => void>(() => {})

  useEffect(() => {
    const el = mountRef.current
    if (!el) return

    const ctx = createPbrContext(el, quality, 50)
    const { scene, camera, renderer } = ctx
    scene.fog = new THREE.FogExp2('#8a4f55', 0.012)
    const stage = makeStage(ctx, quality === 'ultra')
    stage.addWater(-4.5)

    camera.position.set(0, 1.2, 13.5)
    camera.lookAt(1.5, 0.5, 0)

    // Articulated 3D Cyber-Bird Model
    const bird = new THREE.Group()
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      metalness: 0.45,
      roughness: 0.16,
      envMapIntensity: 0.5,
    })
    const visorMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 2.2,
      metalness: 0.45,
      roughness: 0.1,
    })
    const beakMat = new THREE.MeshStandardMaterial({
      color: '#f97316',
      metalness: 0.5,
      roughness: 0.25,
    })

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 24), goldMat)
    body.scale.set(1.18, 0.95, 0.95)
    body.castShadow = true
    bird.add(body)

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 16), beakMat)
    beak.rotation.z = -Math.PI / 2
    beak.position.set(0.62, -0.02, 0)
    bird.add(beak)

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.52), visorMat)
    visor.position.set(0.32, 0.14, 0)
    bird.add(visor)

    const wingGeo = new THREE.BoxGeometry(0.42, 0.08, 0.55)
    const wingL = new THREE.Mesh(wingGeo, goldMat)
    wingL.position.set(-0.08, 0.08, 0.48)
    const wingR = wingL.clone()
    wingR.position.z = -0.48
    bird.add(wingL, wingR)

    bird.position.set(-2.5, 0.5, 0)
    scene.add(bird)

    // Brushed-Emerald PBR Pillars
    const pipeTex = makeBrushedMetalTextures('#15803d', '#22c55e')
    const pipeMat = new THREE.MeshStandardMaterial({
      map: pipeTex.map,
      roughnessMap: pipeTex.roughnessMap,
      metalness: 0.45,
      roughness: 0.2,
      envMapIntensity: 0.5,
    })

    interface PipePair {
      group: THREE.Group
      gapY: number
      half: number
      passed: boolean
    }
    const pipes: PipePair[] = []

    const spawnPipe = (xPos: number) => {
      const gapY = (Math.random() - 0.5) * 3.8
      const half = Math.max(1.3, 1.75 - curScore * 0.00015) // gap narrows as you score
      const group = new THREE.Group()
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 11, 24), pipeMat)
      top.position.y = gapY + half + 5.5
      top.castShadow = true
      const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 11, 24), pipeMat)
      bot.position.y = gapY - half - 5.5
      bot.castShadow = true
      group.add(top, bot)
      group.position.x = xPos
      scene.add(group)
      pipes.push({ group, gapY, half, passed: false })
    }

    let velY = 0
    let curScore = 0
    let flapAnim = 0
    let overAt = 0

    const resetWorld = () => {
      curScore = 0
      for (const p of pipes) scene.remove(p.group)
      pipes.length = 0
      bird.position.set(-2.5, 0.5, 0)
      bird.rotation.z = 0
      velY = 0
      curScore = 0
      setScore(0)
      for (let x = 7; x <= 29; x += 6.5) spawnPipe(x)
    }

    const doFlap = () => {
      if (phaseRef.current === 'over' && performance.now() - overAt < 600) return // no accidental retry
      if (phaseRef.current !== 'playing') {
        resetWorld()
        phaseRef.current = 'playing'
        setPhase('playing')
      }
      velY = 7.4
      flapAnim = 1
      stage.burst(bird.position.x - 0.5, bird.position.y - 0.2, 0, '#fde68a', 10)
      if (soundRef.current) playTone(540, 0.08, 'sine', 0.07)
    }
    flapFnRef.current = doFlap

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault()
        doFlap()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    const ro = new ResizeObserver(() => {
      const w = Math.max(el.clientWidth, 320)
      const h = Math.max(el.clientHeight, 240)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      stage.resize(w, h)
    })
    ro.observe(el)

    const crash = () => {
      phaseRef.current = 'over'
      overAt = performance.now()
      setPhase('over')
      setBest(saveBestScore('sky-flap-3d', curScore))
      stage.burst(bird.position.x, bird.position.y, 0, '#f97316', 60)
      if (soundRef.current) playTone(220, 0.4, 'sawtooth', 0.14, 0, 45)
    }

    let last = performance.now()
    let raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.05)
      last = now

      if (phaseRef.current === 'playing') {
        velY -= 19.5 * dt
        bird.position.y += velY * dt
        bird.rotation.z = THREE.MathUtils.clamp(velY * 0.09, -0.7, 0.55)

        if (flapAnim > 0) flapAnim = Math.max(0, flapAnim - dt * 5)
        const wingAngle = Math.sin((1 - flapAnim) * Math.PI) * 0.8
        wingL.rotation.x = wingAngle
        wingR.rotation.x = -wingAngle

        for (let i = pipes.length - 1; i >= 0; i--) {
          const p = pipes[i]
          p.group.position.x -= Math.min(8, 4.8 + curScore * 0.0008) * dt
          if (!p.passed && p.group.position.x < bird.position.x) {
            p.passed = true
            curScore += 100
            setScore(curScore)
            if (soundRef.current) playTone(760, 0.09, 'triangle', 0.07)
          }
          if (Math.abs(p.group.position.x - bird.position.x) < 1.02) {
            if (bird.position.y + 0.38 > p.gapY + p.half || bird.position.y - 0.38 < p.gapY - p.half) {
              crash()
              break
            }
          }
          if (p.group.position.x < -12) {
            const maxX = Math.max(...pipes.map((x) => x.group.position.x))
            scene.remove(p.group)
            pipes.splice(i, 1)
            spawnPipe(maxX + 6.5)
          }
        }

        if (phaseRef.current === 'playing' && (bird.position.y < -4.0 || bird.position.y > 5.8)) crash()
      } else if (phaseRef.current === 'ready') {
        bird.position.y = 0.5 + Math.sin(now * 0.004) * 0.35
        wingL.rotation.x = Math.sin(now * 0.012) * 0.45
        wingR.rotation.x = -wingL.rotation.x
      }

      stage.render(dt)
    }

    resetWorld()
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      stage.dispose()
      ctx.dispose()
    }
  }, [quality])

  return (
    <div
      className="relative h-full w-full cursor-pointer select-none overflow-hidden rounded-2xl bg-black"
      onPointerDown={() => flapFnRef.current()}
    >
      <div ref={mountRef} className="h-full w-full" />

      <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between text-white">
        <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 backdrop-blur-md">
          <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">Score</div>
          <div className="font-display text-2xl font-black leading-none">{score}</div>
        </div>
        <div className="rounded-xl border border-white/15 bg-black/55 px-3.5 py-2 text-right backdrop-blur-md">
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/60">Best</div>
          <div className="font-mono text-sm font-bold">{best}</div>
        </div>
      </div>

      {phase !== 'playing' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/45 p-6 text-center backdrop-blur-[2px]">
          <div className="max-w-sm space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">3D Arcade Classic</p>
            <h3 className="font-display text-3xl font-black text-white">
              {phase === 'ready' ? 'SKY FLAP 3D' : 'GAME OVER'}
            </h3>
            <p className="text-xs text-white/80">
              {phase === 'ready'
                ? 'Desktop: Space, W, ↑ or click to flap. Mobile: tap. Pillars speed up as you score.'
                : `Score: ${score} · Best: ${best} · Click or press Space to retry`}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
