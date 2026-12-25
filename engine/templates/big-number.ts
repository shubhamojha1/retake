/** Template: one large number that counts up, with a label. A percentage also fills a bar. */
import type { ShotContext } from '../src/contract.ts'
import { el } from '../src/lib/dom.ts'
import { createKit, enter, fit, unit, type Common, type Tone } from '../src/lib/kit.ts'
import { smootherstep, span } from '../src/lib/math.ts'

export const meta = { durationMs: 5000 }

interface Props extends Common {
  value: number
  prefix?: string
  suffix?: string
  label: string
  detail?: string
  tone?: Tone
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const { title: _none, ...p } = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const kit = createKit(ctx, p)
  const { u, area } = kit
  const hue = kit.tone(p.tone)
  const share = p.suffix?.trim() === '%' && p.value >= 0 && p.value <= 100 ? p.value / 100 : null
  const decimals = Number.isInteger(p.value) ? 0 : (String(p.value).split('.')[1]?.length ?? 0) > 1 ? 2 : 1
  const say = (value: number) =>
    `${p.prefix ?? ''}${value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${unit(p.suffix)}`

  const glow = el(kit.stage, `position:absolute;left:50%;top:${area.y + area.height * 0.38}px;width:${1300 * u}px;height:${1300 * u}px;margin:${-650 * u}px;background:radial-gradient(closest-side, ${hue}2e, transparent)`)
  const column = el(kit.stage, `position:absolute;left:${area.x}px;width:${area.width}px;top:${area.y}px;height:${area.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center`)
  const number = el(column, `font:600 100px/1 '${font.sans}';letter-spacing:-.055em;font-variant-numeric:tabular-nums;color:${color.text};white-space:nowrap`, say(p.value))
  fit(number, area.width, area.height * 0.6, 460 * u, 40 * u)
  let fill: HTMLElement | null = null
  if (share !== null) {
    const bar = el(column, `height:${10 * u}px;border-radius:99px;background:${color.line};width:${ctx.vertical ? 80 : 46}%;margin-top:${36 * u}px;overflow:hidden`)
    fill = el(bar, `height:100%;border-radius:99px;background:${hue};transform-origin:left`)
  }
  const label = el(column, `font:500 ${74 * u}px/1.15 '${font.sans}';letter-spacing:-.025em;color:${color.text};margin-top:${50 * u}px;text-wrap:balance`, p.label)
  const detail = el(column, `font:400 ${44 * u}px/1.35 '${font.sans}';color:${color.muted};margin-top:${26 * u}px;text-wrap:balance`, p.detail ?? '')

  draw = (t) => {
    kit.frame(t)
    const count = smootherstep(span(t, 0.15, 1.5))
    number.textContent = say(p.value * count)
    enter(number, t, 0, 70 * u)
    if (fill) fill.style.transform = `scaleX(${count * share!})`
    enter(label, t, 0.6, 40 * u)
    enter(detail, t, 1.6, 30 * u)
    glow.style.opacity = String(0.3 + 0.7 * count)
  }
}

export const seek = (t: number) => draw(t)
