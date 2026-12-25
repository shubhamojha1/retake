/** Template: two to five points. Each one arrives when the voice comes to it; the newest is bright. */
import type { ShotContext } from '../src/contract.ts'
import { el, set, svg } from '../src/lib/dom.ts'
import { card, createKit, cues, fit, type Common, type Tone } from '../src/lib/kit.ts'
import { easeOut, lerp, smootherstep, span } from '../src/lib/math.ts'

export const meta = { durationMs: 7000 }

interface Props extends Common {
  mark?: 'number' | 'check' | 'cross'
  items: { text: string; detail?: string; tone?: Tone }[]
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const p = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const kit = createKit(ctx, p)
  const { u, area } = kit
  const mark = p.mark ?? 'number'
  const gap = 24 * u
  const height = Math.min((area.height - gap * (p.items.length - 1)) / p.items.length, (ctx.vertical ? 230 : 176) * u)
  const all = height * p.items.length + gap * (p.items.length - 1)
  const top = area.y + (area.height - all) / (ctx.vertical ? 2.6 : 2)
  const size = height * 0.5

  // Where the points will be: the number of them is known from the start, and the frame is not empty.
  const ghosts = p.items.map((_, i) =>
    el(kit.stage, `position:absolute;left:${area.x}px;width:${area.width}px;top:${top + i * (height + gap)}px;height:${height}px;box-sizing:border-box;border:${2 * u}px solid ${color.line};border-radius:${26 * u}px;background:${color.surface}40`),
  )
  const rows = p.items.map((item, i) => {
    const hue = item.tone ? kit.tone(item.tone) : mark === 'cross' ? color.bad : mark === 'check' ? color.good : color.accent
    const row = el(kit.stage, `position:absolute;left:${area.x}px;width:${area.width}px;top:${top + i * (height + gap)}px;height:${height}px;box-sizing:border-box;display:flex;align-items:center;gap:${36 * u}px;padding:0 ${40 * u}px;${card(ctx, u)}`)
    const edge = el(row, `position:absolute;left:${-2 * u}px;top:22%;bottom:22%;width:${7 * u}px;border-radius:99px;background:${hue}`)
    const badge = el(row, `flex:none;width:${size}px;height:${size}px;border-radius:50%;background:${hue}24;color:${hue};display:grid;place-items:center;font:600 ${size * 0.46}px/1 '${font.mono}'`, mark === 'number' ? String(i + 1) : '')
    let tick: SVGPathElement | null = null
    if (mark !== 'number') {
      const icon = svg(badge, 'svg', { viewBox: '0 0 24 24', width: size * 0.56, height: size * 0.56 })
      tick = svg(icon, 'path', {
        d: mark === 'check' ? 'M5 12.5l4.6 4.6L19 7.5' : 'M6.5 6.5l11 11M17.5 6.5l-11 11',
        fill: 'none', stroke: hue, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': 1,
      })
    }
    const words = el(row, 'flex:1;min-width:0')
    const inner = el(words, `line-height:1.14`)
    el(inner, `font:600 1em/1.14 '${font.sans}';letter-spacing:-.02em;color:${color.text}`, item.text)
    if (item.detail) el(inner, `font:400 .66em/1.3 '${font.sans}';color:${color.muted};margin-top:.22em`, item.detail)
    fit(inner, words.clientWidth, height * 0.84, (ctx.vertical ? 54 : 56) * u)
    return { row, edge, badge, tick }
  })
  const times = cues(ctx, p.items.map((item) => `${item.text} ${item.detail ?? ''}`), 0.45)

  draw = (t) => {
    kit.frame(t)
    rows.forEach(({ row, edge, badge, tick }, i) => {
      const k = easeOut(span(t, times[i], 0.65))
      const next = times[i + 1]
      const old = next === undefined ? 0 : smootherstep(span(t, next, 0.5))
      // When the last point is on, all points are bright again.
      const back = smootherstep(span(t, times[times.length - 1] + 1, 0.6))
      ghosts[i].style.opacity = String(easeOut(span(t, 0.2 + i * 0.09, 0.6)) * (1 - k) * 0.8)
      row.style.opacity = String(k * lerp(1, 0.5, old * (1 - back)))
      row.style.transform = `translateX(${(1 - k) * 90 * u}px)`
      edge.style.transform = `scaleY(${easeOut(span(t, times[i] + 0.2, 0.5))})`
      badge.style.transform = `scale(${lerp(0.5, 1, easeOut(span(t, times[i] + 0.1, 0.5)))})`
      if (tick) set(tick, { 'stroke-dashoffset': 1 - smootherstep(span(t, times[i] + 0.3, 0.4)) })
    })
  }
}

export const seek = (t: number) => draw(t)
