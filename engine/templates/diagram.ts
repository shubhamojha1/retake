/**
 * Template: two to seven parts of a system, and the traffic between them. A part and a connection
 * can change once (`before` to `state`, `before` to `flow`), which is how a failure is shown.
 * The parts place themselves: left to right in a horizontal video, top to bottom in a vertical one.
 */
import type { ShotContext } from '../src/contract.ts'
import { canvas, el, set, svg } from '../src/lib/dom.ts'
import { card, createKit, cues, fit, moment, type Common, type Kit } from '../src/lib/kit.ts'
import { easeInOut, easeOut, lerp, smootherstep, span } from '../src/lib/math.ts'

export const meta = { durationMs: 8000 }

type State = 'ok' | 'warn' | 'bad' | 'off'
type Flow = 'normal' | 'heavy' | 'blocked' | 'idle'
interface Part {
  id: string
  label: string
  detail?: string
  kind?: keyof typeof ICONS
  state?: State
  before?: State
}
interface Link {
  from: string
  to: string
  label?: string
  flow?: Flow
  before?: Flow
}
interface Props extends Common {
  nodes: Part[]
  edges: Link[]
  change_on?: string
  /** The diagrams of the scenes before and after, if they show some of the same parts. */
  previous?: { nodes: Part[]; edges: Link[] }
  next?: { nodes: Part[]; edges: Link[] }
}

// Line icons on a 24 x 24 grid.
const ICONS = {
  server: 'M4 4h16v7H4zM4 13h16v7H4zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h6M11 16.5h6',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.600-6.500 8-6.500s8 2.500 8 6.500',
  device: 'M3 5h18v11H3zM8 20h8M12 16v4',
  balancer: 'M12 3v6M12 9l-7 5M12 9l7 5M12 9v5M3 15h4v5H3zM10 15h4v5h-4zM17 15h4v5h-4z',
  cloud: 'M7 18.500h10.500a4 4 0 0 0 .6-7.950A6 6 0 0 0 6.600 9.300 4.700 4.700 0 0 0 7 18.500z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 2.500 4 5.500 4 9s-1 6.500-4 9M12 3c-3 2.500-4 5.500-4 9s1 6.500 4 9',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 4l-3 16',
  box: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
}

let draw: (t: number) => void

/** The step of each part: one more than the last part before it. A loop does not add steps. */
function layers(nodes: Part[], edges: Link[]): number[] {
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const links = edges.map((edge) => [index.get(edge.from), index.get(edge.to)]).filter((l): l is [number, number] => l[0] !== undefined && l[1] !== undefined && l[0] !== l[1])
  const level = nodes.map(() => 0)
  const visit = (i: number, depth: number, path: Set<number>) => {
    level[i] = Math.max(level[i], depth)
    for (const [from, to] of links) if (from === i && !path.has(to) && depth < nodes.length) visit(to, depth + 1, new Set(path).add(to))
  }
  const starts = nodes.map((_, i) => i).filter((i) => !links.some(([, to]) => to === i))
  for (const i of starts.length ? starts : [0]) visit(i, 0, new Set([i]))
  const used = [...new Set(level)].sort((a, b) => a - b)
  return level.map((value) => used.indexOf(value))
}

interface Layout {
  w: number
  h: number
  level: number[]
  stacked: boolean
  place: { x: number; y: number }[]
}

function arrange(kit: Kit, down: boolean, { nodes, edges }: Pick<Props, 'nodes' | 'edges'>): Layout {
  const { u, area } = kit
  const level = layers(nodes, edges)
  const count = Math.max(...level) + 1
  const groups = Array.from({ length: count }, (_, l) => nodes.map((_, i) => i).filter((i) => level[i] === l))
  const widest = Math.max(...groups.map((group) => group.length))

  // The long side of the area holds the steps, the short side holds the parts of one step.
  const along = down ? area.height : area.width
  const across = down ? area.width : area.height
  const w = Math.min(down ? (across - 30 * u * (widest - 1)) / widest : (along / count) * 0.7, (down ? 440 : 420) * u)
  const h = Math.min(down ? (along / count) * 0.56 : (across / widest) * 0.82, (down ? 230 : 260) * u)
  const size = down ? h : w
  const pitch = count > 1 ? Math.min((along - size) / (count - 1), size * (down ? 2.1 : 2.4)) : 0
  const first = (along - size - pitch * (count - 1)) / 2 + size / 2
  const place = nodes.map((_, i) => {
    const group = groups[level[i]]
    const a = first + level[i] * pitch
    const wide = down ? w + 30 * u : Math.min(across / group.length, h * 1.7)
    const b = across / 2 + (group.indexOf(i) - (group.length - 1) / 2) * wide
    return down ? { x: area.x + b, y: area.y + a } : { x: area.x + a, y: area.y + b }
  })
  // Narrow parts have the icon above the text, so the text can use the full width.
  return { w, h, level, stacked: w < h * 1.9, place }
}

const wire = (edge: Link) => `${edge.from}>${edge.to}`

export function setup(ctx: ShotContext) {
  const p = ctx.props as unknown as Props
  const { color, font } = ctx.theme
  const down = ctx.vertical
  const { previous, next } = p
  const kit = createKit(ctx, p, { hold: !!next, still: !!previous || !!next, lines: down ? 2 : 1 })
  const { u } = kit
  const { w, h, level, stacked, place } = arrange(kit, down, p)

  // The scene before showed some of these parts: they start where they were, and move from there.
  const old = previous && arrange(kit, down, previous)
  const known = new Map(previous?.nodes.map((node, i) => [node.id, { ...node, ...old!.place[i] }]))
  const same = (other: Props['previous']) => !!other && other.nodes.map((n) => n.id).sort().join() === p.nodes.map((n) => n.id).sort().join()
  const wiresBefore = new Map(same(previous) ? previous!.edges.map((edge) => [wire(edge), edge]) : [])
  const wiresAfter = new Set(same(next) ? next!.edges.map(wire) : [])
  const stay = new Set(next?.nodes.map((node) => node.id))

  const turn = moment(ctx, p.change_on, 0.42)
  const tint = { ok: color.good, warn: color.warn, bad: color.bad, off: color.crowd }
  const pipe = { normal: color.data, heavy: color.warn, blocked: color.bad, idle: color.crowd }
  const mix = (from: string, to: string, k: number) => (k <= 0 ? from : k >= 1 ? to : `color-mix(in srgb, ${to} ${(k * 100).toFixed(1)}%, ${from})`)

  const wires = canvas(kit.stage, ctx.width, ctx.height)
  const index = new Map(p.nodes.map((node, i) => [node.id, i]))
  const times = cues(ctx, p.nodes.map((node) => node.label), 0.35).map((time, i) => Math.min(time, turn - 0.5 > 0.4 ? turn - 0.5 : time, 0.5 + i * 0.7))
  const seconds = ctx.durationMs / 1000

  const nodes = p.nodes.map((node, i) => {
    const { x, y } = place[i]
    const box = el(kit.stage, `position:absolute;left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px`)
    const glow = el(box, `position:absolute;inset:${-46 * u}px;border-radius:${60 * u}px`)
    const face = el(box, `position:absolute;inset:0;box-sizing:border-box;display:flex;${stacked ? 'flex-direction:column;align-items:flex-start;justify-content:center' : 'align-items:center'};gap:${(stacked ? 16 : 26) * u}px;padding:0 ${30 * u}px;${card(ctx, u)}`)
    const side = Math.min(h * (stacked ? 0.27 : 0.42), w * 0.22, 80 * u)
    const icon = svg(face, 'svg', { viewBox: '0 0 24 24', width: side, height: side, style: 'flex:none' })
    const lines = svg(icon, 'path', { d: ICONS[node.kind ?? 'box'] ?? ICONS.box, fill: 'none', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
    const words = el(face, stacked ? 'width:100%' : 'flex:1;min-width:0')
    const inner = el(words, '')
    el(inner, `font:600 1em/1.12 '${font.sans}';letter-spacing:-.02em;color:${color.text};text-wrap:balance`, node.label)
    const detail = node.detail ? el(inner, `font:400 .68em/1.25 '${font.sans}';color:${color.muted};margin-top:.3em`, node.detail) : null
    fit(inner, words.clientWidth, h * (stacked ? 0.52 : 0.82), 46 * u, 18 * u)
    const was = known.get(node.id)
    const after = node.state ?? 'ok'
    // A part that was here before starts in the state it had.
    const before = (was && (was.state ?? was.before)) || (node.before ?? after)
    const from = was ? { x: was.x - x, y: was.y - y, scale: old!.w / w } : null
    return { box, glow, face, lines, words, detail, start: times[i], after, before, from, fresh: node.detail !== was?.detail, leaves: !!next && !stay.has(node.id), plain: !node.state && !node.before && !was?.state }
  })

  const edges = p.edges.flatMap((edge) => {
    const from = index.get(edge.from)
    const to = index.get(edge.to)
    if (from === undefined || to === undefined || from === to) return []
    const a = place[from]
    const b = place[to]
    const ahead = level[to] > level[from]
    let d: string
    if (ahead) {
      const s = down ? { x: a.x, y: a.y + h / 2 } : { x: a.x + w / 2, y: a.y }
      const e = down ? { x: b.x, y: b.y - h / 2 } : { x: b.x - w / 2, y: b.y }
      const m = down ? (s.y + e.y) / 2 : (s.x + e.x) / 2
      d = down ? `M${s.x} ${s.y}C${s.x} ${m} ${e.x} ${m} ${e.x} ${e.y}` : `M${s.x} ${s.y}C${m} ${s.y} ${m} ${e.y} ${e.x} ${e.y}`
    } else if (level[to] === level[from]) {
      const sign = down ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y)
      d = down ? `M${a.x + (sign * w) / 2} ${a.y}L${b.x - (sign * w) / 2} ${b.y}` : `M${a.x} ${a.y + (sign * h) / 2}L${b.x} ${b.y - (sign * h) / 2}`
    } else {
      // A way back goes around the outside.
      const off = down ? w / 2 + 70 * u : h / 2 + 80 * u
      d = down
        ? `M${a.x + w / 2} ${a.y}C${a.x + off + 40 * u} ${a.y} ${b.x + off + 40 * u} ${b.y} ${b.x + w / 2} ${b.y}`
        : `M${a.x} ${a.y + h / 2}C${a.x} ${a.y + off + 40 * u} ${b.x} ${b.y + off + 40 * u} ${b.x} ${b.y + h / 2}`
    }
    const base = svg(wires, 'path', { d, fill: 'none', stroke: color.line, 'stroke-width': 5 * u, 'stroke-linecap': 'round', pathLength: 1 })
    const live = svg(wires, 'path', { d, fill: 'none', 'stroke-linecap': 'round' })
    const total = live.getTotalLength()
    const after = edge.flow ?? 'normal'
    const was = wiresBefore.get(wire(edge))
    const before = (was && (was.flow ?? 'normal')) ?? edge.before ?? after
    const lanes = Array.from({ length: 26 }, (_, i) => {
      const heavy = i >= 6
      const dot = svg(wires, 'circle', { r: (heavy ? 6 + ctx.random() * 5 : 9) * u })
      return { dot, heavy, phase: heavy ? ctx.random() : i / 6, speed: heavy ? 1.5 + ctx.random() * 0.8 : 1, shift: heavy ? (ctx.random() - 0.5) * 44 * u : 0 }
    })
    const mid = live.getPointAtLength(total / 2)
    const cross = svg(wires, 'g', {})
    svg(cross, 'circle', { r: 27 * u, fill: color.background, stroke: color.bad, 'stroke-width': 5 * u })
    svg(cross, 'path', { d: `M${-10 * u} ${-10 * u}L${10 * u} ${10 * u}M${10 * u} ${-10 * u}L${-10 * u} ${10 * u}`, stroke: color.bad, 'stroke-width': 6 * u, 'stroke-linecap': 'round' })
    const label = edge.label
      ? el(kit.stage, `position:absolute;left:${mid.x}px;top:${mid.y}px;${down ? 'white-space:nowrap' : `width:min-content;max-width:${total - 16 * u}px`};text-align:center;font:500 ${27 * u}px/1.15 '${font.mono}';letter-spacing:-.02em;color:${color.muted};background:${color.background}e6;border-radius:${10 * u}px;padding:${8 * u}px ${10 * u}px`, edge.label)
      : null
    if (label) fit(label, down ? w * 0.9 : total - 12 * u, 200 * u, 27 * u, 15 * u)
    // Heavy traffic is wide, and a label in the middle would be under it.
    const lift = down ? 0 : -30 * u - (label?.offsetHeight ?? 0) / 2
    const moved = nodes[from].from || nodes[to].from
    const start = was ? -1 : moved ? Math.max(0.75, nodes[from].from ? 0 : nodes[from].start + 0.25, nodes[to].from ? 0 : nodes[to].start + 0.25) : Math.max(nodes[from].start, nodes[to].start) + 0.25
    return [{ base, live, total, before, after, lanes, mid, cross, label, lift, start, was, leaves: !!next && !wiresAfter.has(wire(edge)) }]
  })

  draw = (t) => {
    kit.frame(t)
    const k = smootherstep(span(t, turn, 0.6))
    const stayed = 1 - smootherstep(span(t, seconds - 0.35, 0.3))
    const glide = easeInOut(span(t, 0.05, 0.8))
    for (const node of nodes) {
      const on = node.from ? 1 : easeOut(span(t, node.start, 0.6))
      const hue = node.plain ? color.muted : mix(tint[node.before], tint[node.after], k)
      const changed = node.before !== node.after
      const trouble = lerp(+(node.before === 'bad' || node.before === 'warn'), +(node.after === 'bad' || node.after === 'warn'), k)
      const shake = changed && node.after === 'bad' ? Math.sin((t - turn) * 60) * Math.max(0, 1 - Math.abs(t - turn - 0.25) / 0.3) * 7 * u : 0
      const breathe = 0.75 + 0.25 * Math.sin(t * 4.2)
      const { x, y, scale } = node.from ?? { x: 0, y: 0, scale: 1 }
      node.box.style.opacity = String(on * (node.leaves ? stayed : 1))
      node.box.style.transform = `translate(${x * (1 - glide) + shake}px, ${y * (1 - glide)}px) scale(${lerp(0.86, 1, on) * lerp(scale, 1, glide)})`
      node.face.style.borderColor = node.plain ? color.line : hue
      node.words.style.opacity = String(lerp(node.before === 'off' ? 0.5 : 1, node.after === 'off' ? 0.5 : 1, k))
      // The detail of a part that changes tells what went wrong, so it comes with the change.
      if (node.detail && node.fresh && (changed || node.from)) node.detail.style.opacity = String(k)
      set(node.lines, { stroke: node.plain ? color.text : hue })
      node.glow.style.background = `radial-gradient(closest-side, ${hue}, transparent)`
      node.glow.style.opacity = String(trouble * breathe * 0.32)
    }
    for (const edge of edges) {
      const on = (edge.was ? 1 : smootherstep(span(t, edge.start, 0.6))) * (edge.leaves ? stayed : 1)
      set(edge.base, { 'stroke-dasharray': 1, 'stroke-dashoffset': 1 - on })
      const amount = (flow: Flow) => (edge.before === flow ? 1 - k : 0) + (edge.after === flow ? k : 0)
      const steady = edge.before === edge.after ? amount(edge.after) : null
      const blocked = edge.before === edge.after ? +(edge.after === 'blocked') : amount('blocked')
      const heavy = steady !== null ? +(edge.after === 'heavy') : amount('heavy')
      const idle = steady !== null ? +(edge.after === 'idle') : amount('idle')
      const hue = mix(pipe[edge.before], pipe[edge.after], k)
      set(edge.live, {
        stroke: hue,
        'stroke-width': lerp(5, 12, heavy) * u,
        opacity: on * lerp(lerp(0.4, 0.8, Math.max(blocked, heavy)), 0, idle),
        'stroke-dasharray': blocked > 0.5 ? `${16 * u} ${20 * u}` : 'none',
      })
      for (const lane of edge.lanes) {
        const age = t - edge.start - 0.3
        const at = (((age * lane.speed * 0.5 + lane.phase) % 1) + 1) % 1
        const spot = edge.live.getPointAtLength(at * edge.total)
        const near = edge.live.getPointAtLength(Math.min(1, at + 0.01) * edge.total)
        const dx = near.x - spot.x
        const dy = near.y - spot.y
        const long = Math.hypot(dx, dy) || 1
        const spread = lane.shift * Math.sin(Math.PI * at)
        const flowing = (1 - blocked) * (1 - idle) * (lane.heavy ? heavy : 1)
        set(lane.dot, {
          cx: spot.x - (dy / long) * spread,
          cy: spot.y + (dx / long) * spread,
          fill: hue,
          opacity: span(age, 0, 0.4) * (edge.leaves ? stayed : 1) * flowing * Math.min(1, at * 9, (1 - at) * 9),
        })
      }
      set(edge.cross, { transform: `translate(${edge.mid.x} ${edge.mid.y}) scale(${on * blocked})`, opacity: on * blocked })
      if (edge.label) {
        edge.label.style.opacity = String(edge.was ? smootherstep(span(t, 0.3, 0.5)) * stayed : on * (next ? stayed : 1))
        edge.label.style.transform = `translate(-50%, calc(-50% + ${edge.lift || blocked * 52 * u}px))`
      }
    }
  }
}

export const seek = (t: number) => draw(t)
