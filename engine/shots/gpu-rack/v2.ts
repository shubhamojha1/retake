/**
 * Continues from `gpu-turn`: the same card flies into the one empty place in a wall of GPUs.
 * v2: the copies are simpler, so a frame is drawn faster. The wall is dark, and its light comes from the cards, which turn on from the new card outward.
 */
import * as THREE from 'three'
import type { ShotContext } from '../../src/contract.ts'
import { easeOut, lerp, smootherstep, span } from '../../src/lib/math.ts'
import { copies } from '../../parts/copies.ts'
import { createGpu, type Gpu } from '../../parts/gpu.ts'
import { cameraAtCut, FAN_SECONDS_AT_CUT, gpuAtCut } from '../../parts/gpu-handoff.ts'
import { createStage, type Stage3D } from '../../parts/stage3d.ts'

export const meta = { durationMs: 7000 }

const cell = { width: 3.5, height: 1.62 }
const wallZ = -9
const slot = { column: 0, row: 2 }
const floorY = -1.35
const rowY = (row: number) => floorY + 0.15 + cell.height * (row + 0.5)

let stage: Stage3D
let gpu: Gpu
let caption: HTMLElement
let lamps: THREE.InstancedMesh
let lampCells: { order: number }[]
let others: Gpu
let theme: ShotContext['theme']

export function setup(ctx: ShotContext) {
  theme = ctx.theme
  stage = createStage(ctx, { floorY })
  gpu = createGpu(theme)
  stage.scene.add(gpu.group)

  const columns = ctx.vertical ? 5 : 7
  const rows = ctx.vertical ? 8 : 5
  const places: THREE.Matrix4[] = []
  lampCells = []
  const first = -Math.floor(columns / 2)
  for (let c = first; c < first + columns; c++) {
    for (let r = 0; r < rows; r++) {
      const here = c === slot.column && r === slot.row
      if (!here) places.push(new THREE.Matrix4().makeTranslation(c * cell.width, rowY(r), wallZ))
      lampCells.push({ order: here ? 0 : Math.hypot((c - slot.column) * 1.6, r - slot.row) })
    }
  }
  others = createGpu(theme, { far: true })
  stage.scene.add(copies(others.group, places))

  // The frame of the wall: posts between columns, a shelf under every row, a dark back.
  const metal = new THREE.MeshStandardMaterial({ color: 0x2c2c35, roughness: 0.4, metalness: 0.8 })
  const back = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.9 })
  const total = { width: columns * cell.width, height: rows * cell.height }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    stage.scene.add(mesh)
  }
  const middle = floorY + 0.15 + total.height / 2
  for (let i = 0; i <= columns; i++) box(0.1, total.height + 0.3, 0.75, (first - 0.5 + i) * cell.width, middle, wallZ, metal)
  for (let r = 0; r <= rows; r++) box(total.width, 0.06, 0.7, 0, floorY + 0.15 + r * cell.height, wallZ, metal)
  box(total.width, total.height, 0.05, 0, middle, wallZ - 0.4, back)

  // One small status lamp for each place. They turn on from the new card outward.
  lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.022, 0.02), new THREE.MeshBasicMaterial({ toneMapped: false }), lampCells.length)
  let i = 0
  for (let c = first; c < first + columns; c++) {
    for (let r = 0; r < rows; r++) {
      lamps.setMatrixAt(i++, new THREE.Matrix4().makeTranslation((c + 0.38) * cell.width, rowY(r) - cell.height / 2, wallZ + 0.36))
    }
  }
  stage.scene.add(lamps)

  const unit = Math.min(ctx.width, ctx.height) / 1080
  caption = document.createElement('div')
  caption.style.cssText = `position:absolute;left:0;right:0;bottom:0;padding:${200 * unit}px ${60 * unit}px ${(ctx.vertical ? 330 : 80) * unit}px;text-align:center;text-wrap:balance;font:600 ${88 * unit}px/1.1 '${theme.font.sans}';letter-spacing:-0.035em;color:${theme.color.text};background:linear-gradient(transparent, ${theme.color.background}e6 55%)`
  caption.textContent = 'AI needs thousands of them.'
  ctx.root.append(caption)
}

const colour = new THREE.Color()

function draw(t: number) {
  const cut = gpuAtCut(t)
  const camera = cameraAtCut(t)
  const turn = smootherstep(span(t, 0.1, 2.3))
  const fly = smootherstep(span(t, 0.3, 3.1))
  const rise = smootherstep(span(t, 0.2, 2.3))
  gpu.group.rotation.set(lerp(cut.rotationX, 0, turn), lerp(cut.rotationY, 0, turn), 0)
  gpu.group.position.set(0, lerp(cut.y, rowY(slot.row), rise), lerp(0, wallZ, fly))
  gpu.spin(t + FAN_SECONDS_AT_CUT)
  gpu.glow(1)

  // The camera follows, then pulls back and to the side to show the whole wall.
  const follow = smootherstep(span(t, 0.2, 3.2))
  const reveal = smootherstep(span(t, 2.9, 4.1))
  camera.position[0] = lerp(0, 2.6, reveal)
  camera.position[1] = lerp(lerp(camera.position[1], rowY(slot.row) + 0.2, follow), 2.5, reveal)
  camera.position[2] = lerp(lerp(camera.position[2], -3.4, follow), 3.4, reveal)
  camera.target = [0, lerp(0, rowY(slot.row), rise) * (1 - reveal) + 2.7 * reveal, lerp(0, wallZ, fly)]
  stage.pose(camera)

  const open = smootherstep(span(t, 0.4, 2))
  stage.fog.near = lerp(7, 14, open)
  stage.fog.far = lerp(13, 34, open)
  stage.key.position.set(3.5, 6, lerp(5, wallZ + 9, fly))
  stage.key.target.position.set(0, lerp(0, 2, fly), lerp(0, wallZ, fly))
  stage.key.target.updateMatrixWorld()
  // Dim the studio light near the wall: v1 made the cards look white and hid their own light.
  stage.key.intensity = lerp(3.2, 1.1, fly)
  stage.scene.environmentIntensity = lerp(0.85, 0.3, fly)
  stage.floor.position.z = lerp(0, wallZ + 3, fly)

  const on = (order: number) => easeOut(span(t, 3.4 + order * 0.16, 0.35))
  lampCells.forEach(({ order }, i) => lamps.setColorAt(i, colour.set(theme.color.good).multiplyScalar(0.04 + 0.96 * on(order))))
  lamps.instanceColor!.needsUpdate = true
  others.glow(lerp(0.1, 1, smootherstep(span(t, 3.5, 1.6))))
  const text = easeOut(span(t, 4.3, 0.7))
  caption.style.opacity = String(text)
}

export function seek(t: number) {
  draw(t)
  stage.render()
}

export function describe(t: number) {
  draw(t)
  return { gpu: stage.place(gpu.group) }
}
