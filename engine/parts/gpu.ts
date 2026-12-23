/**
 * Part: a graphics card with two fans, 3 units long. The front (fans) looks to +z, the metal bracket
 * is at -x, the gold contacts are at the bottom. `spin(t)` turns the fans. `far` makes a copy for the
 * background: the same look with about a tenth of the triangles, for shots with many of them.
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Theme } from '../src/contract.ts'

export const GPU = { length: 3, height: 1.28, depth: 0.42 }

/** Resting height above the stage's origin. */
export const GPU_BASE_Y = 0.02

export interface Gpu {
  group: THREE.Group
  spin: (t: number) => void
  /** Brightness of the light strip, 0 to 1. */
  glow: (level: number) => void
}

export function createGpu(theme: Theme, { name = 'RETAKE', far = false } = {}): Gpu {
  const { length, height, depth } = GPU
  const group = new THREE.Group()
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const slab = (w: number, h: number, d: number) =>
    far ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 3, 0.012)
  const paint = { color: 0x3b3b46, roughness: 0.34, metalness: 0.55 }
  const shell = far
    ? new THREE.MeshStandardMaterial(paint)
    : new THREE.MeshPhysicalMaterial({ ...paint, clearcoat: 0.5, clearcoatRoughness: 0.25 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b21, roughness: 0.45, metalness: 0.3 })
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bcc6, roughness: 0.28, metalness: 1 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xe8b04a, roughness: 0.25, metalness: 1 })
  const board = new THREE.MeshStandardMaterial({ color: 0x0f2a22, roughness: 0.5, metalness: 0.2 })
  const light = new THREE.MeshBasicMaterial({ color: theme.color.accent, toneMapped: false })
  const accent = new THREE.Color(theme.color.accent)

  // The shroud: a plate with two round openings.
  const radius = 0.52
  const round = far ? 18 : 48
  const fans = [-0.68, 0.68]
  const shape = new THREE.Shape()
  const [w, h, r] = [length / 2, height / 2, 0.09]
  shape.moveTo(-w + r, -h)
  shape.lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r)
  shape.lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h)
  shape.lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r)
  shape.lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h)
  for (const x of fans) shape.holes.push(new THREE.Path().absarc(x, 0, radius, 0, Math.PI * 2, true))
  const plate = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: far ? 1 : 4, curveSegments: far ? 14 : 64 })
  add(plate, shell, 0, 0, depth / 2 - 0.19)

  // Behind it: the cooling fins, the circuit board and the back plate.
  const count = far ? 40 : 74
  const fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, height * 0.94, 0.17), steel, count)
  const matrix = new THREE.Matrix4()
  for (let i = 0; i < count; i++) {
    fins.setMatrixAt(i, matrix.setPosition(-w + 0.06 + (i * (length - 0.12)) / (count - 1), 0, -0.08))
  }
  fins.castShadow = fins.receiveShadow = true
  group.add(fins)
  add(slab(length * 0.97, height, 0.035), board, 0, -0.03, -0.185)
  add(slab(length, height, 0.03), shell, 0, 0, -0.22)

  // Fans.
  const wheels = fans.map((x) => {
    const wheel = new THREE.Group()
    wheel.position.set(x, 0, 0.1)
    const bladeShape = new THREE.Shape()
    bladeShape.moveTo(0.12, -0.05).quadraticCurveTo(0.32, -0.16, 0.485, -0.08)
    bladeShape.lineTo(0.47, 0.1).quadraticCurveTo(0.3, 0.02, 0.12, 0.06)
    const blade = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: !far, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: far ? 5 : 16 })
    blade.rotateX(0.38)
    for (let i = 0; i < 11; i++) {
      const mesh = new THREE.Mesh(blade, dark)
      mesh.rotation.z = (i / 11) * Math.PI * 2
      mesh.castShadow = mesh.receiveShadow = true
      wheel.add(mesh)
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.09, round), shell)
    hub.rotation.x = Math.PI / 2
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.096, round), steel)
    cap.rotation.x = Math.PI / 2
    wheel.add(hub, cap)
    group.add(wheel)
    const ring = add(new THREE.TorusGeometry(radius + 0.012, 0.012, far ? 5 : 12, far ? 40 : 96), light, x, 0, depth / 2 + 0.002)
    ring.castShadow = false
    return wheel
  })

  // Bracket, contacts, light strip and name.
  add(slab(0.035, height * 1.12, depth * 1.05), steel, -w - 0.03, 0, -0.02)
  for (const z of [0.09, -0.08]) for (const y of [0.34, 0.06, -0.22]) add(new THREE.BoxGeometry(0.02, 0.2, 0.085), dark, -w - 0.045, y, z)
  for (let i = 0; i < 26; i++) if (i !== 7) add(new THREE.BoxGeometry(0.034, 0.12, 0.04), gold, -0.95 + i * 0.046, -h - 0.05, -0.185)
  add(new THREE.BoxGeometry(length * 0.55, 0.018, 0.035), light, 0.3, h + 0.028, 0.07).castShadow = false

  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 160
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#fff'
  pen.font = `600 118px ${theme.font.sans}`
  pen.textBaseline = 'middle'
  pen.letterSpacing = '14px'
  pen.fillText(name, 8, 84)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.1125),
    new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.4 }),
  )
  label.rotation.x = -Math.PI / 2
  label.position.set(-0.95, h + 0.029, 0.05)
  group.add(label)

  return {
    group,
    spin(t) {
      wheels[0].rotation.z = -t * 5
      wheels[1].rotation.z = -t * 5 + 0.3
    },
    glow(level) {
      light.color.copy(accent).multiplyScalar(0.08 + 0.92 * level)
    },
  }
}
