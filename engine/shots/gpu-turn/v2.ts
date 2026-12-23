/**
 * A graphics card comes out of the dark, turns to show every side, and hands over to `gpu-rack`.
 * v2: larger, brighter body, theme-exact light, the light sweeps in, and it never fully stops at the cut.
 */
import type { ShotContext } from '../../src/contract.ts'
import { easeOut, lerp, smootherstep, span } from '../../src/lib/math.ts'
import { createGpu, type Gpu } from '../../parts/gpu.ts'
import { cameraAtCut, FAN_SECONDS_AT_CUT, gpuAtCut } from '../../parts/gpu-handoff.ts'
import { createStage, type Stage3D } from '../../parts/stage3d.ts'

export const meta = { durationMs: 7000 }
const end = meta.durationMs / 1000

let stage: Stage3D
let gpu: Gpu
let title: HTMLElement

export function setup(ctx: ShotContext) {
  stage = createStage(ctx)
  gpu = createGpu(ctx.theme)
  stage.scene.add(gpu.group)
  const unit = Math.min(ctx.width, ctx.height) / 1080
  title = document.createElement('div')
  title.style.cssText = `position:absolute;left:0;right:0;top:${ctx.vertical ? 19 : 8}%;text-align:center;font:600 ${96 * unit}px/1.1 '${ctx.theme.font.sans}';letter-spacing:-0.035em;color:${ctx.theme.color.text}`
  title.textContent = 'This is a GPU.'
  ctx.root.append(title)
}

function draw(t: number) {
  const k = smootherstep(span(t, 0, end))
  const cut = gpuAtCut(t - end)
  const camera = cameraAtCut(t - end)
  gpu.group.rotation.set(cut.rotationX, cut.rotationY - 2.9 * (1 - k), 0)
  gpu.group.position.y = cut.y + 0.12 * (1 - k)
  gpu.spin(t - end + FAN_SECONDS_AT_CUT)
  gpu.glow(smootherstep(span(t, 0.5, 1.4)))
  const lit = easeOut(span(t, 0, 1.8))
  stage.key.intensity = 3.2 * lit
  stage.key.position.x = 3.5 - 7 * (1 - lit)
  stage.scene.environmentIntensity = 0.85 * lit
  camera.position[1] += 0.9 * (1 - k)
  camera.position[2] += 0.9 * (1 - k)
  stage.pose(camera)
  const appear = easeOut(span(t, 1, 0.7))
  title.style.opacity = String(appear * (1 - span(t, 5.5, 0.5)))
  title.style.transform = `translateY(${lerp(28, 0, appear)}px)`
}

export function seek(t: number) {
  draw(t)
  stage.render()
}

export function describe(t: number) {
  draw(t)
  return { gpu: stage.place(gpu.group) }
}
