/**
 * Part: the 3D stage every three.js shot shares, so that cuts between them match: studio light, soft
 * shadow, a floor that fades into the background, film tone mapping, and a camera that frames the
 * same subject in both formats.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Placement, ShotContext } from '../src/contract.ts'

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
  /** Vertical angle in the horizontal format, in degrees. */
  fov: number
}

export interface Stage3D {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  fog: THREE.Fog
  key: THREE.DirectionalLight
  floor: THREE.Group
  pose: (pose: CameraPose) => void
  render: () => void
  /** Where a world-space box is on the screen. Call after `pose`. */
  place: (object: THREE.Object3D) => Placement
}

export function createStage(ctx: ShotContext, options: { floorY?: number; verticalWidth?: number } = {}): Stage3D {
  const { floorY = -1.35, verticalWidth = 0.6 } = options
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(ctx.scale)
  renderer.setSize(ctx.width, ctx.height)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  ctx.root.append(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(ctx.theme.color.background)
  const fog = new THREE.Fog(ctx.theme.color.background, 7, 13)
  scene.fog = fog
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.85

  const key = new THREE.DirectionalLight(0xfff1e6, 3.2)
  key.position.set(3.5, 6, 5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 6
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 25 })
  const rim = new THREE.DirectionalLight(ctx.theme.color.accent, 2.4)
  rim.position.set(-5, 3, -4)
  const cool = new THREE.DirectionalLight(ctx.theme.color.data, 1.1)
  cool.position.set(5, 1.5, -5)
  scene.add(key, rim, cool)

  // The floor is a pool of light with the shadow on top of it. A lit floor would also catch the
  // coloured lights from behind, as two patches at the edges of the frame.
  const floor = new THREE.Group()
  const pool = document.createElement('canvas')
  pool.width = pool.height = 512
  const pen = pool.getContext('2d')!
  const gradient = pen.createRadialGradient(256, 256, 0, 256, 256, 256)
  for (let i = 0; i <= 16; i++) {
    const alpha = Math.round(255 * 0.95 * (0.5 + 0.5 * Math.cos((Math.PI * i) / 16)) ** 1.5)
    gradient.addColorStop(i / 16, ctx.theme.color.line + alpha.toString(16).padStart(2, '0'))
  }
  pen.fillStyle = gradient
  pen.fillRect(0, 0, 512, 512)
  const poolTexture = new THREE.CanvasTexture(pool)
  poolTexture.colorSpace = THREE.SRGBColorSpace
  const light = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshBasicMaterial({ map: poolTexture, transparent: true, toneMapped: false, depthWrite: false, fog: false }),
  )
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.75, depthWrite: false }))
  shadow.receiveShadow = true
  shadow.position.z = 0.002
  light.renderOrder = -2
  shadow.renderOrder = -1
  floor.add(light, shadow)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = floorY
  scene.add(floor)

  const camera = new THREE.PerspectiveCamera(30, ctx.width / ctx.height, 0.1, 200)
  const wide = 16 / 9
  return {
    scene,
    camera,
    fog,
    key,
    floor,
    pose({ position, target, fov }) {
      // Vertical: keep a fixed share of the horizontal view, so the subject fills the width.
      const half = Math.tan(THREE.MathUtils.degToRad(fov) / 2)
      camera.fov = ctx.vertical
        ? THREE.MathUtils.radToDeg(2 * Math.atan((half * wide * verticalWidth) / camera.aspect))
        : fov
      camera.position.set(...position)
      camera.lookAt(...target)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
    render: () => renderer.render(scene, camera),
    place(object) {
      object.updateWorldMatrix(true, true)
      const box = new THREE.Box3().setFromObject(object, true)
      const centre = box.getCenter(new THREE.Vector3()).project(camera)
      let [left, right] = [Infinity, -Infinity]
      for (let i = 0; i < 8; i++) {
        const corner = new THREE.Vector3(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        ).project(camera)
        left = Math.min(left, corner.x)
        right = Math.max(right, corner.x)
      }
      return { x: (centre.x + 1) / 2, y: (1 - centre.y) / 2, size: (right - left) / 2 }
    },
  }
}
