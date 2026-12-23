/**
 * Data moves from disk to CPU to GPU. The CPU step is slow, so a queue grows in front of it and the
 * GPU stands idle. Every position comes from one schedule, so the queue, the busy lights and the
 * GPU's time bar always agree. The step times are example values, drawn at a slower speed.
 * v2: the vertical title has a margin.
 */
import type { ShotContext } from '../../src/contract.ts'
import { canvas, el, set, svg } from '../../src/lib/dom.ts'
import { clamp, easeInOut, easeOut, lerp, span, spring } from '../../src/lib/math.ts'

export const meta = { durationMs: 9000 }

// Seconds of screen time. One batch leaves the disk every 0.62 s.
const every = 0.62
const move = 0.55
const cpuTime = 1.5
const gpuTime = 0.5
const start = 1.5
const batches = 14

interface Batch {
  leave: number
  cpuIn: number
  cpuOut: number
  gpuIn: number
  gpuOut: number
}
const schedule: Batch[] = []
for (let i = 0; i < batches; i++) {
  const leave = start + i * every
  const cpuIn = Math.max(leave + move, i ? schedule[i - 1].cpuOut + 0.12 : 0)
  const cpuOut = cpuIn + cpuTime
  const gpuIn = cpuOut + move
  schedule.push({ leave, cpuIn, cpuOut, gpuIn, gpuOut: gpuIn + gpuTime })
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const { color, font } = ctx.theme
  const { width: W, height: H, vertical } = ctx
  const text = (size: number, weight = 500) => `font:${weight} ${size}px '${font.sans}';letter-spacing:-0.02em`
  ctx.root.style.background = color.background
  const title = el(
    ctx.root,
    `position:absolute;left:0;right:0;top:${vertical ? 190 : 84}px;text-align:center;${text(76, 600)};line-height:1.1;letter-spacing:-0.035em;color:${color.text}`,
  )
  const plain = el(title, '', 'How data gets to the GPU')
  const answer = el(title, `position:absolute;inset:0;color:${color.text}`, 'The GPU waits for the CPU')
  const s = canvas(ctx.root, W, H)

  const box = vertical ? { w: 560, h: 236 } : { w: 390, h: 300 }
  const at = [0, 1, 2].map((i) => (vertical ? { x: W / 2, y: 560 + i * 400 } : { x: W / 2 + (i - 1) * 610, y: 470 }))
  const names = [
    ['Disk', 'reads images'],
    ['CPU', 'decodes images'],
    ['GPU', 'trains the model'],
  ]

  // Lines, behind the boxes.
  const lines = [0, 1].map((i) => {
    const [a, b] = [at[i], at[i + 1]]
    const from = vertical ? { x: a.x, y: a.y + box.h / 2 } : { x: a.x + box.w / 2, y: a.y }
    const to = vertical ? { x: b.x, y: b.y - box.h / 2 } : { x: b.x - box.w / 2, y: b.y }
    const line = svg(s, 'line', { x1: from.x, y1: from.y, x2: to.x, y2: to.y, stroke: color.line, 'stroke-width': 6, 'stroke-linecap': 'round' })
    return { line, from, to, length: Math.hypot(to.x - from.x, to.y - from.y) }
  })

  const stations = at.map(({ x, y }, i) => {
    const group = svg(s, 'g')
    const frame = svg(group, 'rect', { x: x - box.w / 2, y: y - box.h / 2, width: box.w, height: box.h, rx: 32, fill: color.surface, stroke: color.line, 'stroke-width': 4 })
    const left = x - box.w / 2 + 44
    svg(group, 'text', { x: left, y: y - box.h / 2 + 88, fill: color.text, style: text(64, 600) }, names[i][0])
    svg(group, 'text', { x: left, y: y - box.h / 2 + 140, fill: color.muted, style: text(36, 400) }, names[i][1])
    const lamp = svg(group, 'circle', { cx: x + box.w / 2 - 52, cy: y - box.h / 2 + 66, r: 13, fill: color.line })
    const track = { x: left, y: y + box.h / 2 - 52, w: box.w - 88 }
    svg(group, 'rect', { x: track.x, y: track.y, width: track.w, height: 12, rx: 6, fill: color.line })
    const bar = svg(group, 'rect', { x: track.x, y: track.y, width: 0, height: 12, rx: 6, fill: color.accent })
    return { group, frame, lamp, bar, track, x, y }
  })

  // The batches: small stacks of pictures.
  const packets = schedule.map(() => {
    const g = svg(s, 'g')
    for (const [d, fill] of [[12, color.line], [6, color.muted], [0, color.data]] as const) {
      svg(g, 'rect', { x: -26 + d, y: -26 - d, width: 52, height: 52, rx: 11, fill, stroke: color.background, 'stroke-width': 3 })
    }
    svg(g, 'path', { d: 'M-16 15 L-4 -3 L4 8 L9 2 L17 15 Z', fill: color.background, opacity: 0.75 })
    svg(g, 'circle', { cx: 9, cy: -11, r: 4.5, fill: color.background, opacity: 0.75 })
    return g
  })

  // GPU time: one strip, filled when the GPU works.
  const strip = vertical ? { x: 150, y: 1600, w: W - 300, h: 56 } : { x: 230, y: 810, w: W - 460, h: 56 }
  const meter = svg(s, 'g')
  svg(meter, 'text', { x: strip.x, y: strip.y - 26, fill: color.muted, style: text(36, 500) }, 'GPU time')
  const key = strip.x + strip.w
  const legend = (x: number, name: string, fill: string, stroke: string) => {
    svg(meter, 'rect', { x, y: strip.y - 51, width: 26, height: 26, rx: 6, fill, stroke, 'stroke-width': 2 })
    svg(meter, 'text', { x: x + 38, y: strip.y - 26, fill: color.muted, style: text(34, 400) }, name)
  }
  legend(key - 320, 'works', color.good, color.good)
  legend(key - 142, 'waits', color.surface, color.line)
  const clip = svg(svg(s, 'defs'), 'clipPath', { id: 'strip' })
  svg(clip, 'rect', { x: strip.x, y: strip.y, width: strip.w, height: strip.h, rx: 14 })
  svg(meter, 'rect', { x: strip.x, y: strip.y, width: strip.w, height: strip.h, rx: 14, fill: color.surface, stroke: color.line, 'stroke-width': 2 })
  const clipped = svg(meter, 'g', { 'clip-path': 'url(#strip)' })
  const stripAt = (t: number) => strip.x + strip.w * span(t, start, 9 - start)
  const works = schedule.map(() => svg(clipped, 'rect', { y: strip.y, height: strip.h, width: 0, fill: color.good }))
  const now = svg(meter, 'rect', { y: strip.y - 10, width: 5, height: strip.h + 20, rx: 2.5, fill: color.text })
  el(ctx.root, `position:absolute;right:48px;bottom:40px;font:400 24px '${font.mono}';color:${color.muted}`, 'Example times')

  draw = (t) => {
    stations.forEach(({ group, x, y }, i) => {
      const k = span(t, 0.15 + i * 0.18, 0.8)
      const size = lerp(0.9, 1, spring(k))
      set(group, { opacity: easeOut(clamp(k * 2.5)), transform: `translate(${x} ${y}) scale(${size}) translate(${-x} ${-y})` })
    })
    lines.forEach(({ line, length }, i) => {
      const k = easeInOut(span(t, 0.6 + i * 0.2, 0.6))
      set(line, { 'stroke-dasharray': `${length * k} ${length + 20}`, opacity: k > 0 ? 1 : 0 })
    })

    // Batches that have left the disk and are not in the CPU yet wait on the first line, in order.
    schedule.forEach((b, i) => {
      const g = packets[i]
      let x = 0
      let y = 0
      let visible = 1
      if (t < b.leave || t > b.gpuIn + 0.12) visible = 0
      else if (t < b.cpuIn) {
        const ahead = schedule.slice(0, i).reduce((sum, q) => sum + 1 - easeInOut(span(t, q.cpuIn - 0.12, 0.3)), 0)
        const { from, to, length } = lines[0]
        const end = 1 - (44 + ahead * 74) / length
        const k = Math.min(easeInOut(span(t, b.leave, move)), 1) * end
        x = lerp(from.x, to.x, k)
        y = lerp(from.y, to.y, k)
        // When the line is full, the batch stays inside the disk.
        visible = clamp((k * length - 8) / 40)
      } else if (t < b.cpuOut) {
        const k = easeInOut(span(t, b.cpuIn, 0.25))
        const { to, length } = lines[0]
        const { from } = lines[0]
        x = lerp(lerp(from.x, to.x, 1 - 44 / length), stations[1].x, k)
        y = lerp(lerp(from.y, to.y, 1 - 44 / length), stations[1].y, k)
        visible = 1 - k
      } else {
        const k = easeInOut(span(t, b.cpuOut, move))
        x = lerp(lines[1].from.x, lines[1].to.x, k)
        y = lerp(lines[1].from.y, lines[1].to.y, k)
        visible = Math.min(span(t, b.cpuOut, 0.12), 1 - span(t, b.gpuIn, 0.12))
      }
      set(g, { transform: `translate(${x} ${y})`, opacity: visible })
    })

    const progress = (from: number, to: number) => (t >= from && t < to ? (t - from) / (to - from) : null)
    const cpu = schedule.map((b) => progress(b.cpuIn, b.cpuOut)).find((p) => p !== null) ?? null
    const gpu = schedule.map((b) => progress(b.gpuIn, b.gpuOut)).find((p) => p !== null) ?? null
    const disk = t > start - 0.3 ? ((t - start + 0.3) % every) / every : null
    ;[disk, cpu, gpu].forEach((p, i) => {
      const { bar, lamp, frame, track } = stations[i]
      const paint = i === 1 ? color.accent : i === 2 ? color.good : color.data
      set(bar, { width: track.w * (p ?? 0), fill: paint, opacity: p === null ? 0 : 1 })
      set(lamp, { fill: p === null ? color.line : paint })
      set(frame, { stroke: p === null || i === 0 ? color.line : paint })
    })

    set(meter, { opacity: easeOut(span(t, 1, 0.5)) })
    works.forEach((bar, i) => {
      const { gpuIn, gpuOut } = schedule[i]
      const from = stripAt(Math.min(gpuIn, t))
      set(bar, { x: from, width: Math.max(0, stripAt(Math.min(gpuOut, t)) - from) })
    })
    set(now, { x: stripAt(t) - 2.5 })

    const first = easeOut(span(t, 0.1, 0.6))
    const swap = easeInOut(span(t, 5.2, 0.6))
    plain.style.opacity = String(first * clamp(1 - swap * 2))
    answer.style.opacity = String(clamp(swap * 2 - 1))
  }
}

export const seek = (t: number) => draw(t)
