/** Template: one strong sentence. Its words rise in turn, and one phrase has the colour. */
import type { ShotContext } from '../src/contract.ts'
import { el } from '../src/lib/dom.ts'
import { createKit, enter, fit, type Common, type Tone } from '../src/lib/kit.ts'
import { easeOut, smootherstep, span } from '../src/lib/math.ts'

export const meta = { durationMs: 5000 }

interface Props extends Common {
  text: string
  emphasis?: string
  detail?: string
  tone?: Tone
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const { title: _none, ...p } = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const kit = createKit(ctx, p)
  const { u, area } = kit
  const align = ctx.vertical ? 'left' : 'center'
  const box = el(kit.stage, `position:absolute;left:${area.x}px;width:${area.width}px;top:${area.y}px;height:${area.height}px;display:flex;flex-direction:column;justify-content:center;text-align:${align}`)
  const line = el(box, `font:600 100px/1.06 '${font.sans}';letter-spacing:-.04em;color:${color.text};text-wrap:balance`)

  // Which words are in the emphasis: compared as whole words, wherever the phrase starts.
  const clean = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, '')
  const words = p.text.trim().split(/\s+/)
  const wanted = (p.emphasis ?? '').trim().split(/\s+/).map(clean).filter(Boolean)
  const start = wanted.length ? words.findIndex((_, i) => wanted.every((w, j) => words[i + j] && clean(words[i + j]) === w)) : -1

  const spans = words.map((word, i) => {
    const hot = start >= 0 && i >= start && i < start + wanted.length
    const mask = document.createElement('span')
    mask.style.cssText = 'display:inline-block;overflow:hidden;padding:.12em .06em .16em;margin:-.12em -.06em -.16em;vertical-align:bottom'
    const inner = document.createElement('span')
    inner.style.cssText = `display:inline-block;color:${hot ? kit.tone(p.tone) : color.text}`
    inner.textContent = word
    mask.append(inner)
    line.append(mask, ' ')
    return { inner, hot }
  })
  const detail = p.detail ? el(box, `font:400 ${46 * u}px/1.35 '${font.sans}';color:${color.muted};margin-top:${44 * u}px;text-wrap:balance`, p.detail) : null
  fit(line, area.width, area.height * (detail ? 0.7 : 0.95), (ctx.vertical ? 148 : 156) * u)
  const step = Math.min(0.09, 1.1 / words.length)

  draw = (t) => {
    kit.frame(t)
    spans.forEach(({ inner, hot }, i) => {
      const k = easeOut(span(t, 0.1 + i * step + (hot ? 0.12 : 0), 0.7))
      inner.style.transform = `translateY(${(1 - k) * 118}%) rotate(${(1 - k) * 5}deg)`
      if (hot) inner.style.textShadow = `0 0 ${60 * u}px ${kit.tone(p.tone)}${Math.round(smootherstep(span(t, 0.9, 0.9)) * 110).toString(16).padStart(2, '0')}`
    })
    if (detail) enter(detail, t, 0.5 + words.length * step, 30 * u)
  }
}

export const seek = (t: number) => draw(t)
