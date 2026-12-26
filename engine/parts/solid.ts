/** Part: the studio of the solid style: daylight, soft objects, and flat pictures with text on them. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { ShotContext } from '../src/contract.ts'

export const palette = { back: '#dfe5f7', white: '#ffffff', ink: '#1c2145', muted: '#6b7299', accent: '#ff6a3c', good: '#18b27a', warn: '#ffb020', bad: '#f0415f', body: '#4a55d6', deep: '#2f37a3', pale: '#c3ccf2' }
export type Vec = [number, number, number]
type Pen = CanvasRenderingContext2D

export const paint = (color: string, roughness = 0.55) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.35, clearcoatRoughness: 0.4 })
export const glow = (color: string) => new THREE.MeshBasicMaterial({ color, toneMapped: false })

export function block(parent: THREE.Object3D, size: Vec, at: Vec, material: THREE.Material, r = 0.12) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 4, Math.min(r, ...size.map((side) => side / 2.01))), material)
  mesh.position.set(...at)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

/** Small font sizes are rounded by the canvas, so the text is drawn large and made smaller. */
export function write(pen: Pen, text: string, x: number, y: number, size: number, color: string, { font = 'Geist Mono', weight = 700, align = 'center' as CanvasTextAlign } = {}) {
  pen.save()
  pen.translate(x, y)
  pen.scale(size / 100, size / 100)
  pen.font = `${weight} 100px '${font}'`
  pen.fillStyle = color
  pen.textAlign = align
  pen.textBaseline = 'middle'
  pen.fillText(text, 0, 0)
  pen.restore()
}

/** A flat picture, drawn with a 2D pen in the units of the scene. */
export function picture(parent: THREE.Object3D, [w, h]: [number, number], at: Vec, draw: (pen: Pen, w: number, h: number) => void, density = 260) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * density)
  canvas.height = Math.round(h * density)
  const pen = canvas.getContext('2d')!
  pen.scale(density, density)
  draw(pen, w, h)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }))
  mesh.position.set(...at)
  parent.add(mesh)
  return mesh
}

export interface Look {
  from: Vec
  to: Vec
  fov: number
}

export function createStudio(ctx: ShotContext) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(ctx.scale)
  renderer.setSize(ctx.width, ctx.height)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  ctx.root.append(renderer.domElement)
  const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  const camera = new THREE.PerspectiveCamera(30, ctx.width / ctx.height, 0.1, 200)

  /** An empty scene with the floor and the light. */
  const scene = () => {
    const made = new THREE.Scene()
    made.background = new THREE.Color(palette.back)
    made.environment = environment
    made.environmentIntensity = 0.62
    const sun = new THREE.DirectionalLight('#fff3e2', 2.5)
    sun.name = 'sun'
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.radius = 7
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.03
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({ color: '#39408a', opacity: 0.26 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    made.add(sun, sun.target, floor)
    return made
  }

  const aim = ({ from, to, fov }: Look) => {
    camera.position.set(...from)
    camera.fov = fov
    camera.lookAt(...to)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  return {
    scene,
    camera,
    /**
     * A view from the given side that puts these objects in a part of the frame (fractions, from the
     * top left). Objects with the name `loose` do not count.
     */
    fit(objects: THREE.Object3D[], side: Vec, part: { left: number; right: number; top: number; bottom: number }, fov = 34): Look {
      const corners: THREE.Vector3[] = []
      const collect = (object: THREE.Object3D) => {
        if (object.name === 'loose' || (object as THREE.Mesh).material instanceof THREE.ShadowMaterial) return
        const mesh = object as THREE.Mesh
        if (mesh.isMesh) {
          const instanced = object as THREE.InstancedMesh
          if (instanced.isInstancedMesh) instanced.computeBoundingBox()
          else mesh.geometry.computeBoundingBox()
          const box = (instanced.isInstancedMesh ? instanced.boundingBox : mesh.geometry.boundingBox)!
          for (let i = 0; i < 8; i++) corners.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(object.matrixWorld))
        }
        object.children.forEach(collect)
      }
      for (const object of objects) {
        object.updateWorldMatrix(true, true)
        collect(object)
      }
      const direction = new THREE.Vector3(...side).normalize()
      const to = new THREE.Box3().setFromPoints(corners).getCenter(new THREE.Vector3())
      let distance = 20
      const look = (): Look => ({ from: to.clone().addScaledVector(direction, distance).toArray() as Vec, to: to.toArray() as Vec, fov })
      for (let i = 0; i < 20; i++) {
        aim(look())
        const seen = new THREE.Box2().setFromPoints(corners.map((corner) => {
          const p = corner.clone().project(camera)
          return new THREE.Vector2((p.x + 1) / 2, (1 - p.y) / 2)
        }))
        const size = seen.getSize(new THREE.Vector2())
        const middle = seen.getCenter(new THREE.Vector2())
        const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(fov) / 2)
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
        to.addScaledVector(right, (middle.x - (part.left + part.right) / 2) * height * camera.aspect)
        to.addScaledVector(up, -(middle.y - (part.top + part.bottom) / 2) * height)
        distance *= Math.max(size.x / (part.right - part.left), size.y / (part.bottom - part.top)) ** 0.8
      }
      return look()
    },
    render(what: THREE.Scene, { from, to, fov }: Look) {
      aim({ from, to, fov })
      const sun = what.getObjectByName('sun') as THREE.DirectionalLight
      const reach = Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]) * 0.5
      sun.position.set(to[0] - 9, to[1] + 20, to[2] + 13)
      sun.target.position.set(...to)
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 70 })
      sun.shadow.camera.updateProjectionMatrix()
      renderer.render(what, camera)
    },
    /** A point of the scene as pixels of the layout. Call after `render`. */
    locate(point: THREE.Vector3): [number, number] {
      const p = point.clone().project(camera)
      return [((p.x + 1) / 2) * ctx.width, ((1 - p.y) / 2) * ctx.height]
    },
  }
}
