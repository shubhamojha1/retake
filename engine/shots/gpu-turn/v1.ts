/** A graphics card comes out of the dark, turns to show every side, and stops for the next shot. */
import type { ShotContext } from '../../src/contract.ts'
import { easeOut, lerp, smootherstep, span } from '../../src/lib/math.ts'
import { createGpu, type Gpu } from '../../parts/gpu.ts'
import { createStage, type Stage3D } from '../../parts/stage3d.ts'

export const meta = { durationMs: 7000 }

let stage: Stage3D
let gpu: Gpu
let title: HTMLElement

export function setup(ctx: ShotContext) {
  stage = createStage(ctx)
  gpu = createGpu(ctx.theme)
  stage.scene.add(gpu.group)
  const unit = Math.min(ctx.width, ctx.height) / 1080
  title = document.createElement('div')
  title.style.cssText = `position:absolute;left:0;right:0;top:${ctx.vertical ? 15 : 9}%;text-align:center;font:600 ${84 * unit}px/1.1 '${ctx.theme.font.sans}';letter-spacing:-0.03em;color:${ctx.theme.color.text}`
  title.textContent = 'This is a GPU.'
  ctx.root.append(title)
}

function draw(t: number) {
  const k = smootherstep(span(t, 0, 7))
  gpu.group.rotation.set(0.12, lerp(-2.4, 0.45, k), 0)
  gpu.group.position.y = 0.06 * Math.sin(t * 1.2)
  gpu.spin(t)
  gpu.glow(span(t, 0.6, 1.2))
  stage.key.intensity = 3.2 * easeOut(span(t, 0, 1.4))
  stage.pose({ position: [0, lerp(1.6, 0.9, k), lerp(7.2, 6.2, k)], target: [0, 0, 0], fov: 34 })
  title.style.opacity = String(span(t, 1, 0.6) * (1 - span(t, 5.6, 0.6)))
}

export function seek(t: number) {
  draw(t)
  stage.render()
}
