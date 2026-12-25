/** Template: two sides next to each other (one above the other in a vertical video). */
import type { ShotContext } from '../src/contract.ts'
import { el } from '../src/lib/dom.ts'
import { card, createKit, cues, enter, fit, type Common, type Tone } from '../src/lib/kit.ts'
import { easeOut, span } from '../src/lib/math.ts'

export const meta = { durationMs: 7000 }

interface Side {
  label: string
  points: string[]
  tone?: Tone
}
interface Props extends Common {
  left: Side
  right: Side
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const p = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const kit = createKit(ctx, p)
  const { u, area } = kit
  const gap = 44 * u
  const width = ctx.vertical ? area.width : (area.width - gap) / 2
  const height = ctx.vertical ? (area.height - gap) / 2 : Math.min(area.height, 640 * u)
  const top = area.y + (ctx.vertical ? 0 : (area.height - height) / 2)
  const pad = 52 * u

  const panels = [p.left, p.right].map((side, i) => {
    const hue = side.tone ? kit.tone(side.tone) : i ? color.accent : color.crowd
    const x = area.x + (ctx.vertical ? 0 : i * (width + gap))
    const y = top + (ctx.vertical ? i * (height + gap) : 0)
    const panel = el(kit.stage, `position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px;box-sizing:border-box;padding:${pad}px;overflow:hidden;${card(ctx, u, `${hue}66`)}`)
    el(panel, `position:absolute;left:0;right:0;top:0;height:${8 * u}px;background:${hue}`)
    el(panel, `position:absolute;left:0;right:0;top:0;height:60%;background:linear-gradient(${hue}1f, transparent)`)
    const inner = el(panel, 'position:relative')
    el(inner, `font:600 1.28em/1.1 '${font.sans}';letter-spacing:-.03em;color:${hue === color.crowd ? color.text : hue};margin-bottom:.62em`, side.label)
    const points = side.points.map((text) => {
      const row = el(inner, `display:flex;gap:.5em;font:500 .86em/1.25 '${font.sans}';letter-spacing:-.01em;color:${color.text};margin-top:.56em`)
      el(row, `flex:none;width:.34em;height:.34em;margin-top:.45em;border-radius:50%;background:${hue}`)
      el(row, '', text)
      return row
    })
    fit(inner, width - 2 * pad, height - 2 * pad, (ctx.vertical ? 62 : 66) * u)
    return { panel, points, used: inner.offsetHeight + 2 * pad }
  })
  // Two panels of the same height, no higher than the longest text needs.
  const tall = Math.min(height, Math.max(...panels.map((panel) => panel.used), 380 * u))
  panels.forEach(({ panel }, i) => {
    panel.style.height = `${tall}px`
    panel.style.top = `${ctx.vertical ? area.y + (area.height - 2 * tall - gap) / 2.6 + i * (tall + gap) : area.y + (area.height - tall) / 2.2}px`
  })
  // The outline of each side is there from the start.
  const ghosts = panels.map(({ panel }) => {
    const ghost = el(kit.stage, `position:absolute;left:${panel.style.left};top:${panel.style.top};width:${panel.style.width};height:${panel.style.height};box-sizing:border-box;border:${2 * u}px solid ${color.line};border-radius:${26 * u}px;background:${color.surface}40`)
    kit.stage.insertBefore(ghost, panels[0].panel)
    return ghost
  })
  const texts = [p.left, p.right].flatMap((side) => [side.label, ...side.points])
  const times = cues(ctx, texts, 0.35)
  const second = 1 + p.left.points.length

  draw = (t) => {
    kit.frame(t)
    panels.forEach(({ panel, points }, i) => {
      const start = times[i * second]
      const k = easeOut(span(t, start, 0.7))
      ghosts[i].style.opacity = String(easeOut(span(t, 0.2 + i * 0.12, 0.6)) * (1 - k) * 0.8)
      panel.style.opacity = String(k)
      panel.style.transform = ctx.vertical ? `translateY(${(1 - k) * 80 * u}px)` : `translateX(${(1 - k) * (i ? 100 : -100) * u}px)`
      points.forEach((row, j) => enter(row, t, Math.max(times[i * second + 1 + j], start + 0.25 + j * 0.12), 24 * u, 0.5))
    })
  }
}

export const seek = (t: number) => draw(t)
