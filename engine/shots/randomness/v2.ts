/**
 * "Randomness": one dot takes random steps, then thousands do, and together they always make the
 * same shape. Each dot's end place is the sum of its own 16 random steps, so the bell curve is a
 * result, not a drawing. Every position is a function of time.
 * v2: room for the text above the cloud and the curve, and steps of different lengths (equal ones made a ring).
 */
import type { ShotContext } from '../../src/contract.ts'
import { el } from '../../src/lib/dom.ts'
import { clamp, easeInOut, easeOut, lerp, smootherstep, span } from '../../src/lib/math.ts'

export const meta = { durationMs: 10000 }

const steps = 16
const walkStart = 0.6
const stepTime = 0.24
const burst = 3.4
const fall = 6.1

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const { color, font } = ctx.theme
  const { width: W, height: H, vertical, random } = ctx
  ctx.root.style.background = color.background
  const surface = document.createElement('canvas')
  surface.width = W * ctx.scale
  surface.height = H * ctx.scale
  surface.style.cssText = `position:absolute;inset:0;width:${W}px;height:${H}px`
  ctx.root.append(surface)
  const pen = surface.getContext('2d')!
  pen.scale(ctx.scale, ctx.scale)

  const count = 4200
  const columns = steps + 1
  const pitch = (vertical ? W * 0.9 : W * 0.72) / columns
  const across = vertical ? 7 : 10
  const size = pitch / (across + 1.6)
  const floor = vertical ? H * 0.8 : H * 0.9
  const centre = { x: W / 2, y: vertical ? H * 0.53 : H * 0.57 }
  const reach = Math.min(W, H) * (vertical ? 0.115 : 0.1)

  const filled = new Array<number>(columns).fill(0)
  const dots = Array.from({ length: count }, (_, i) => {
    const path = [{ x: 0, y: 0 }]
    let right = 0
    for (let n = 0; n < steps; n++) {
      const heads = random() < 0.5
      if (heads) right++
      const last = path[n]
      const angle = random() * Math.PI
      const length = 0.35 + 1.1 * random()
      path.push({ x: last.x + (heads ? 1 : -1) * Math.abs(Math.sin(angle)) * length, y: last.y + Math.cos(angle) * length })
    }
    const place = filled[right]++
    return {
      path,
      home: {
        x: W / 2 + (right - steps / 2) * pitch + ((place % across) - (across - 1) / 2) * size,
        y: floor - (Math.floor(place / across) + 0.5) * size,
      },
      edge: Math.abs(right - steps / 2) / 5,
      delay: random(),
      first: i === 0,
    }
  })
  // Draw the first dot last, on top of the others.
  dots.push(dots.shift()!)

  const words = (content: string) =>
    el(
      ctx.root,
      `position:absolute;left:${vertical ? 80 : 120}px;right:${vertical ? 80 : 120}px;top:${vertical ? 220 : 76}px;text-align:center;text-wrap:balance;font:600 ${vertical ? 92 : 80}px/1.1 '${font.sans}';letter-spacing:-0.035em;color:${color.text}`,
      content,
    )
  const lines = [
    { node: words('One random path tells you nothing.'), from: 0.5, to: 3.2 },
    { node: words('Thousands of them'), from: 3.6, to: 5.9 },
    { node: words('always make the same shape.'), from: 6.9, to: 99 },
  ]

  const walk = (path: { x: number; y: number }[], steps_: number) => {
    const n = Math.min(Math.floor(steps_), steps - 1)
    const k = easeInOut(clamp(steps_ - n))
    return { x: lerp(path[n].x, path[n + 1].x, k), y: lerp(path[n].y, path[n + 1].y, k) }
  }
  const mix = (a: string, b: string, k: number) => {
    const part = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
    return `rgb(${[0, 1, 2].map((i) => Math.round(lerp(part(a, i), part(b, i), k))).join(',')})`
  }

  draw = (t) => {
    pen.clearRect(0, 0, W, H)
    // The view starts close to the first dot and pulls back for the burst.
    const zoom = lerp(1.7, 1, smootherstep(span(t, 2.9, 1.5)))
    const cloud = { x: vertical ? 0.62 : 1, y: vertical ? 0.85 : 0.5 }
    const onScreen = (p: { x: number; y: number }) => ({
      x: centre.x + p.x * reach * zoom * lerp(1, cloud.x, span(t, 2.9, 1.5)),
      y: centre.y + p.y * reach * zoom * lerp(1, cloud.y, span(t, 2.9, 1.5)),
    })

    const hero = dots[dots.length - 1]
    const heroSteps = clamp((t - walkStart) / stepTime, 0, steps)
    const trail = 1 - smootherstep(span(t, fall - 0.3, 0.8))
    if (trail > 0 && heroSteps > 0) {
      pen.lineWidth = 5
      pen.lineCap = pen.lineJoin = 'round'
      pen.strokeStyle = color.accent
      pen.globalAlpha = 0.5 * trail
      pen.beginPath()
      const whole = Math.min(Math.floor(heroSteps), steps)
      for (let n = 0; n <= whole; n++) {
        const p = onScreen(hero.path[n])
        pen.lineTo(p.x, p.y)
      }
      const tip = onScreen(walk(hero.path, heroSteps))
      pen.lineTo(tip.x, tip.y)
      pen.stroke()
    }

    for (const dot of dots) {
      const begin = dot.first ? walkStart : burst + dot.delay * 0.7
      if (!dot.first && t < begin) continue
      const at = onScreen(walk(dot.path, clamp((t - begin) / (dot.first ? stepTime : 0.15), 0, steps)))
      const k = smootherstep(span(t, fall + dot.delay * 1.1 + dot.edge * 0.2, 1.3))
      const x = lerp(at.x, dot.home.x, easeOut(k))
      const y = lerp(at.y, dot.home.y, k ** 1.6)
      const radius = dot.first ? lerp(16, size * 0.95, k) : lerp(4.2, size * 0.42, k)
      pen.globalAlpha = dot.first ? 1 : lerp(0.75, 1, k) * span(t, begin, 0.25)
      pen.fillStyle = dot.first ? color.accent : mix(color.data, color.text, 0.35 * (1 - dot.edge) * k)
      pen.beginPath()
      pen.arc(x, y, radius, 0, Math.PI * 2)
      pen.fill()
    }
    pen.globalAlpha = 1

    for (const { node, from, to } of lines) {
      const k = easeOut(span(t, from, 0.5))
      node.style.opacity = String(k * (1 - span(t, to, 0.35)))
      node.style.transform = `translateY(${(1 - k) * 24}px)`
    }
  }
}

export const seek = (t: number) => draw(t)
