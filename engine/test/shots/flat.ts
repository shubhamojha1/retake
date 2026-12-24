/** Test shot: one flat colour, with a bar whose width is the time. */
import type { ShotContext } from '../../src/contract.ts'
import { el } from '../../src/lib/dom.ts'

export const meta = { durationMs: 500 }
let bar: HTMLElement
export function setup(ctx: ShotContext) {
  ctx.root.style.background = String(ctx.props.color ?? '#22c55e')
  bar = el(ctx.root, 'position:absolute;left:0;top:0;height:40px;background:#fff')
}
export function seek(t: number) {
  bar.style.width = `${t * 1000}px`
}
