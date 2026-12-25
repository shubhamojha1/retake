/** Template: two to six amounts as horizontal bars, so long names are easy to read. */
import type { ShotContext } from '../src/contract.ts'
import { el } from '../src/lib/dom.ts'
import { createKit, cues, enter, fit, unit, type Common, type Tone } from '../src/lib/kit.ts'
import { smootherstep, span } from '../src/lib/math.ts'

export const meta = { durationMs: 7000 }

interface Props extends Common {
  prefix?: string
  suffix?: string
  items: { label: string; value: number; tone?: Tone }[]
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const p = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const kit = createKit(ctx, p)
  const { u, area } = kit
  const pitch = Math.min(area.height / p.items.length, (ctx.vertical ? 250 : 190) * u)
  const top = area.y + (area.height - pitch * p.items.length) / 2
  const thick = Math.min(pitch * 0.38, 66 * u)
  const text = Math.min(pitch * 0.26, 46 * u)
  const largest = Math.max(...p.items.map((item) => item.value), 1e-9)
  const say = (value: number, decimals: number) =>
    `${p.prefix ?? ''}${value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${unit(p.suffix)}`
  // A bar without a tone is plain data. The others are what the scene is about.
  const bars = p.items.map((item, i) => {
    const hue = item.tone ? kit.tone(item.tone) : color.data
    const decimals = Number.isInteger(item.value) ? 0 : 1
    const row = el(kit.stage, `position:absolute;left:${area.x}px;width:${area.width}px;top:${top + i * pitch}px;height:${pitch}px;display:flex;flex-direction:column;justify-content:center;gap:${pitch * 0.07}px`)
    const line = el(row, `display:flex;justify-content:space-between;align-items:baseline;gap:${30 * u}px`)
    el(line, `font:500 ${text}px/1.15 '${font.sans}';letter-spacing:-.015em;color:${color.text}`, item.label)
    const value = el(line, `flex:none;font:600 ${text * 1.15}px/1 '${font.sans}';font-variant-numeric:tabular-nums;color:${item.tone ? hue : color.text}`, say(item.value, decimals))
    fit(value, area.width * 0.6, pitch, text * 1.15)
    const track = el(row, `height:${thick}px;border-radius:${thick * 0.28}px;background:${color.surface};overflow:hidden`)
    const fill = el(track, `height:100%;width:${(Math.max(item.value, 0) / largest) * 100}%;border-radius:${thick * 0.28}px;background:linear-gradient(90deg, ${hue}99, ${hue})`)
    return { row, value, fill, amount: item.value, decimals }
  })
  const times = cues(ctx, p.items.map((item) => item.label), 0.5)

  draw = (t) => {
    kit.frame(t)
    bars.forEach(({ row, value, fill, amount, decimals }, i) => {
      const k = smootherstep(span(t, times[i] + 0.1, 1.1))
      enter(row, t, times[i], 40 * u, 0.5)
      value.textContent = say(amount * k, decimals)
      // The clip keeps the round end of the bar; a scale would flatten it.
      fill.style.clipPath = `inset(0 ${(1 - k) * 100}% 0 0 round ${thick * 0.28}px)`
    })
  }
}

export const seek = (t: number) => draw(t)
