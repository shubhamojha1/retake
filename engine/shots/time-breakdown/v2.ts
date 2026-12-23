/**
 * One training step in five parts, as bars; then the same bars join into one line that shows each
 * share of the total. The marks are the same objects in both charts, and every length is computed
 * from `parts`: 1 ms has one length in the first chart and one length in the second.
 * v2: rounded shares, bars slide first and drop second so that they never overlap, fuller vertical frame.
 */
import { scaleLinear } from 'd3'
import type { ShotContext } from '../../src/contract.ts'
import { canvas, el, set, svg } from '../../src/lib/dom.ts'
import { clamp, easeInOut, easeOut, lerp, smootherstep, span } from '../../src/lib/math.ts'

export const meta = { durationMs: 8000 }

const parts = [
  { name: 'Read', ms: 40 },
  { name: 'Decode', ms: 230 },
  { name: 'Copy', ms: 30 },
  { name: 'Train', ms: 100 },
]
const total = parts.reduce((sum, part) => sum + part.ms, 0)
const percent = (ms: number) => `${Math.round((ms * 1000) / total) / 10}%`

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const { color, font } = ctx.theme
  const { width: W, height: H, vertical } = ctx
  const style = (size: number, weight = 500) => `font:${weight} ${size}px '${font.sans}';letter-spacing:-0.02em;font-variant-numeric:tabular-nums`
  const paint = [color.crowd, color.accent, color.crowd, color.data]
  ctx.root.style.background = color.background

  const headline = (content: string) => {
    const node = el(
      ctx.root,
      `position:absolute;left:${vertical ? 90 : 160}px;right:${vertical ? 90 : 160}px;top:${vertical ? 230 : 96}px;font:600 ${vertical ? 92 : 84}px/1.08 '${font.sans}';letter-spacing:-0.035em;color:${color.text};text-wrap:balance`,
      content,
    )
    return node
  }
  const before = headline(`One training step takes ${total} ms`)
  const after = headline(`The GPU trains for only ${percent(parts[3].ms)} of it`)

  const s = canvas(ctx.root, W, H)
  const left = vertical ? 90 : 160
  const right = W - left
  const nameWidth = vertical ? 230 : 250
  const x1 = scaleLinear([0, 230], [0, right - left - nameWidth - 200])
  const x2 = scaleLinear([0, total], [0, right - left])
  const row = vertical ? { y: 640, step: 210, h: 104 } : { y: 350, step: 146, h: 84 }
  const line = vertical ? { y: 920, h: 300 } : { y: 500, h: 170 }
  const gap = 6

  let sum = 0
  const marks = parts.map((part, i) => {
    const from = sum
    sum += part.ms
    const bar = svg(s, 'rect', { rx: 10, fill: paint[i] })
    const name = svg(s, 'text', { fill: color.text, style: style(48, 500) }, part.name)
    const value = svg(s, 'text', { fill: color.text, style: style(48, 600) })
    const share = svg(s, 'text', { fill: color.text, style: style(i === 1 || i === 3 ? 76 : 44, 600), 'text-anchor': 'middle' }, percent(part.ms))
    const shareName = svg(s, 'text', { fill: color.muted, style: style(vertical ? 36 : 40, 500), 'text-anchor': 'middle' }, part.name)
    return { part, from, bar, name, value, share, shareName }
  })
  const totalLabel = svg(s, 'text', { x: right, fill: color.muted, style: style(40, 500), 'text-anchor': 'end' }, `${total} ms`)
  const rule = svg(s, 'path', { fill: 'none', stroke: color.muted, 'stroke-width': 3 })
  el(ctx.root, `position:absolute;right:48px;bottom:40px;font:400 24px '${font.mono}';color:${color.muted}`, 'Example times')

  draw = (t) => {
    marks.forEach(({ part, from, bar, name, value, share, shareName }, i) => {
      const grow = smootherstep(span(t, 0.6 + i * 0.22, 0.9))
      // First each bar slides to its place in the line, in its own row. Then all rows come together.
      const go = easeInOut(span(t, 3.6 + i * 0.08, 0.8))
      const drop = smootherstep(span(t, 4.4 + (parts.length - i) * 0.06, 0.8))
      const y = row.y + i * row.step
      const width = lerp(x1(part.ms), x2(part.ms) - (i < parts.length - 1 ? gap : 0), go) * grow
      const x = lerp(left + nameWidth, left + x2(from), go)
      set(bar, { x, y: lerp(y, line.y, drop), width: Math.max(0, width), height: lerp(row.h, line.h, drop) })
      const leaving = clamp(1 - go * 4)
      const middle = y + row.h / 2 + 17
      set(name, { x: left, y: middle, opacity: easeOut(span(t, 0.4 + i * 0.22, 0.4)) * leaving })
      value.textContent = `${Math.round(part.ms * grow)} ms`
      set(value, { x: left + nameWidth + x1(part.ms) * grow + 24, y: middle, opacity: clamp(grow * 5) * leaving })

      const arrive = easeOut(span(t, 5.2 + i * 0.1, 0.5))
      const centre = left + x2(from + part.ms / 2)
      // Narrow parts have their labels under the line.
      const large = part.ms / total > 0.2
      set(share, { x: centre, y: large ? line.y + line.h / 2 + 27 : line.y + line.h + 66, opacity: arrive, fill: large ? color.background : color.text })
      set(shareName, { x: centre, y: line.y + line.h + (large ? 62 : 114), opacity: arrive })
    })
    const k = easeOut(span(t, 5.6, 0.6))
    const top = line.y - 34
    set(rule, { d: `M${left} ${top + 16} V${top} H${right} V${top + 16}`, opacity: k })
    set(totalLabel, { y: top - 22, opacity: k })

    const swap = easeInOut(span(t, 4.1, 0.9))
    before.style.opacity = String(easeOut(span(t, 0.1, 0.5)) * clamp(1 - swap * 2))
    after.style.opacity = String(clamp(swap * 2 - 1))
  }
}

export const seek = (t: number) => draw(t)
