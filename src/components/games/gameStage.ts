import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { makeParticles, makeSky, sunAt } from './NeonHyperdriveGame'
import type { PbrContext } from '../../lib/games/pbrEngine'

/** Shared look: procedural sky, one sun, particles, water and bloom. */
export function makeStage(ctx: PbrContext, high: boolean) {
  const { scene, camera, renderer, pmrem } = ctx
  const sky = makeSky()
  const sunDir = sunAt(sky.uniforms.sunDir.value, 0)
  scene.add(sky.mesh)
  const skyScene = new THREE.Scene()
  skyScene.add(sky.mesh.clone())
  const env = pmrem.fromScene(skyScene, 0.02, 0.1, 500)
  scene.environment = env.texture
  renderer.toneMappingExposure = 1

  scene.add(new THREE.AmbientLight('#8c9ccf', 0.7))
  const sun = new THREE.DirectionalLight('#ffb470', 2.4)
  sun.position.copy(sunDir).multiplyScalar(30).setY(16)
  sun.castShadow = high
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16 })
  scene.add(sun)

  const fx = makeParticles(300)
  scene.add(fx.points)

  const composer = high ? new EffectComposer(renderer) : null
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 256), 0.4, 0.4, 0.85)
  composer?.addPass(new RenderPass(scene, camera))
  composer?.addPass(bloom)
  composer?.addPass(new OutputPass())
  let water: Reflector | null = null

  return {
    fx,
    /** Flat water: a true planar reflection on High. */
    addWater(y: number) {
      const geo = new THREE.PlaneGeometry(300, 300)
      const mesh = high
        ? (water = new Reflector(geo, { textureWidth: 512, textureHeight: 256, color: 0x5f6f80, clipBias: 0.003 }))
        : new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#14283a', roughness: 0.3 }))
      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = y
      scene.add(mesh)
    },
    burst(x: number, y: number, z: number, color: string, n: number, vz = 0) {
      for (let i = 0; i < n; i++) fx.emit(x + (Math.random() - 0.5) * 0.5, y, z, color, 0.3 + Math.random() * 0.4, vz)
    },
    resize(w: number, h: number) {
      composer?.setSize(w, h)
    },
    render(dt: number) {
      fx.uTime.value += dt
      sky.uniforms.uTime.value += dt
      fx.uScale.value = renderer.domElement.height
      sky.mesh.position.copy(camera.position)
      if (composer) composer.render()
      else renderer.render(scene, camera)
    },
    dispose() {
      bloom.dispose()
      composer?.dispose()
      water?.dispose()
      env.dispose()
      fx.points.geometry.dispose()
      ;(fx.points.material as THREE.Material).dispose()
    },
  }
}
