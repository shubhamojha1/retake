/** Template: two to six moments on a line. The line grows to each moment when the voice says it. */
import type { ShotContext } from '../src/contract.ts'
import { el } from '../src/lib/dom.ts'
import { createKit, cues, enter, fit, type Common, type Tone } from '../src/lib/kit.ts'
import { clamp, easeOut, lerp, smootherstep, span, spring } from '../src/lib/math.ts'

export const meta = { durationMs: 8000 }

interface Props extends Common {
  events: { time: string; text: string; tone?: Tone }[]
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const p = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const kit = createKit(ctx, p)
  const { u, area } = kit
  const count = p.events.length
  const down = ctx.vertical
  const pitch = down ? Math.min(area.height / count, 260 * u) : Math.min(area.width / count, 520 * u)
  const dot = 34 * u
  const x0 = area.x + dot / 2
  const y0 = down ? area.y + dot : area.y + area.height * 0.32
  const at = (i: number) => (down ? { x: x0, y: y0 + i * pitch } : { x: area.x + dot / 2 + i * pitch, y: y0 })
  const length = pitch * (count - 1)

  const thick = 6 * u
  const bar = (paint: string) =>
    el(kit.stage, `position:absolute;left:${x0 - (down ? thick / 2 : 0)}px;top:${y0 - (down ? 0 : thick / 2)}px;${down ? `width:${thick}px;height:${length}px` : `height:${thick}px;width:${length}px`};border-radius:99px;transform-origin:0 0;background:${paint}`)
  const track = bar(color.line)
  const line = bar(color.accent)

  const events = p.events.map((event, i) => {
    const hue = event.tone ? kit.tone(event.tone) : color.accent
    const { x, y } = at(i)
    const ghost = el(kit.stage, `position:absolute;left:${x - dot * 0.3}px;top:${y - dot * 0.3}px;width:${dot * 0.6}px;height:${dot * 0.6}px;border-radius:50%;background:${color.crowd}`)
    const ring = el(kit.stage, `position:absolute;left:${x - dot * 1.5}px;top:${y - dot * 1.5}px;width:${dot * 3}px;height:${dot * 3}px;border-radius:50%;background:radial-gradient(closest-side, ${hue}66, transparent)`)
    const point = el(kit.stage, `position:absolute;left:${x - dot / 2}px;top:${y - dot / 2}px;width:${dot}px;height:${dot}px;box-sizing:border-box;border-radius:50%;background:${color.background};border:${7 * u}px solid ${hue}`)
    const width = down ? area.width - dot - 44 * u : pitch - 34 * u
    const label = el(kit.stage, `position:absolute;left:${down ? x + dot / 2 + 44 * u : x - dot / 2}px;top:${down ? y - 30 * u : y + 56 * u}px;width:${width}px`)
    const inner = el(label, '')
    el(inner, `font:600 1.12em/1 '${font.mono}';letter-spacing:-.03em;color:${hue};margin-bottom:.42em;white-space:nowrap`, event.time)
    el(inner, `font:500 .92em/1.24 '${font.sans}';letter-spacing:-.012em;color:${color.text};text-wrap:balance`, event.text)
    fit(inner, width, down ? pitch * 0.86 : area.height * 0.6, 56 * u)
    return { ghost, ring, point, label }
  })
  // The same text size for all the moments.
  const least = Math.min(...events.map(({ label }) => parseFloat((label.firstChild as HTMLElement).style.fontSize)))
  for (const { label } of events) (label.firstChild as HTMLElement).style.fontSize = `${least}px`
  const times = cues(ctx, p.events.map((event) => `${event.time} ${event.text}`), 0.6)

  draw = (t) => {
    kit.frame(t)
    // The line arrives at each point at its time.
    let reach = 0
    for (let i = 1; i < count; i++) {
      const travel = Math.min(0.9, times[i] - times[i - 1])
      reach += smootherstep(span(t, times[i] - travel, travel))
    }
    const share = clamp((reach * pitch) / length)
    line.style.transform = down ? `scaleY(${share})` : `scaleX(${share})`
    track.style.opacity = String(span(t, 0.2, 0.5))
    track.style.transform = down ? `scaleY(${easeOut(span(t, 0.2, 0.8))})` : `scaleX(${easeOut(span(t, 0.2, 0.8))})`
    events.forEach(({ ghost, ring, point, label }, i) => {
      ghost.style.opacity = String(span(t, 0.4 + i * 0.1, 0.4))
      const k = span(t, times[i], 0.7)
      point.style.transform = `scale(${spring(k)})`
      const next = times[i + 1] ?? Infinity
      const now = smootherstep(k) * (1 - smootherstep(span(t, next, 0.6)))
      ring.style.opacity = String(now)
      ring.style.transform = `scale(${lerp(0.6, 1.15, now)})`
      enter(label, t, times[i] + 0.05, 34 * u)
    })
  }
}

export const seek = (t: number) => draw(t)
