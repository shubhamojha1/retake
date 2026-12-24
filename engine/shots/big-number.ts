/** Template: one large number that counts up, with a label and an optional source line. */
import type { ShotContext } from '../src/contract.ts'
import { easeOut, smootherstep, span } from '../src/lib/math.ts'

export const meta = { durationMs: 5000 }

interface Props {
  value: number
  prefix?: string
  suffix?: string
  label: string
  detail?: string
  source?: string
}
const example: Props = {
  value: 75,
  suffix: '%',
  label: 'of the time, the GPU is waiting',
  detail: 'It waits for data, not for work.',
  source: 'Example value',
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const p = { ...example, ...ctx.props } as Props
  const { color, font } = ctx.theme
  const unit = Math.min(ctx.width, ctx.height) / 1080
  const el = (parent: HTMLElement, style: string, text = '') => {
    const node = document.createElement('div')
    node.style.cssText = style
    node.textContent = text
    parent.append(node)
    return node
  }

  ctx.root.style.background = color.background
  const glow = el(ctx.root, `position:absolute;inset:-20%;background:radial-gradient(closest-side, ${color.accent}26, transparent 70%)`)
  const column = el(
    ctx.root,
    `position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 ${ctx.width * 0.09}px`,
  )
  const size = (ctx.vertical ? 420 : 440) * unit
  const number = el(
    column,
    `font:600 ${size}px/1 '${font.sans}';letter-spacing:-0.05em;font-variant-numeric:tabular-nums;color:${color.text}`,
  )
  const bar = el(column, `height:${8 * unit}px;border-radius:99px;background:${color.surface};width:${ctx.vertical ? 74 : 40}%;margin:${36 * unit}px 0 ${52 * unit}px;overflow:hidden`)
  const fill = el(bar, `height:100%;border-radius:99px;background:${color.accent};width:100%;transform-origin:left`)
  const label = el(column, `font:500 ${72 * unit}px/1.15 '${font.sans}';letter-spacing:-0.02em;color:${color.text};text-wrap:balance`, p.label)
  const detail = el(column, `font:400 ${44 * unit}px/1.35 '${font.sans}';color:${color.muted};margin-top:${28 * unit}px;text-wrap:balance`, p.detail)
  el(ctx.root, `position:absolute;right:${48 * unit}px;bottom:${40 * unit}px;font:400 ${24 * unit}px '${font.mono}';color:${color.muted}`, p.source ? `Source: ${p.source}` : '')

  const rise = (node: HTMLElement, k: number, distance: number) => {
    node.style.opacity = String(easeOut(k))
    node.style.transform = `translateY(${(1 - easeOut(k)) * distance * unit}px)`
  }
  const share = p.suffix === '%' ? p.value / 100 : 1

  draw = (t) => {
    const count = smootherstep(span(t, 0.25, 1.7))
    const decimals = Number.isInteger(p.value) ? 0 : 1
    number.textContent = `${p.prefix ?? ''}${(p.value * count).toFixed(decimals)}${p.suffix ?? ''}`
    rise(number, span(t, 0, 0.6), 60)
    bar.style.opacity = String(span(t, 0.2, 0.4))
    fill.style.transform = `scaleX(${count * share})`
    rise(label, span(t, 0.7, 0.6), 40)
    rise(detail, span(t, 2.1, 0.6), 30)
    // A slow push, so the picture is never completely still.
    column.style.scale = String(1 + 0.03 * (t / (meta.durationMs / 1000)))
    glow.style.opacity = String(0.4 + 0.6 * count)
  }
}

export const seek = (t: number) => draw(t)
