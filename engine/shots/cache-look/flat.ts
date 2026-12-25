/** The two flat styles, `night` and `paper`: the same places and movements, with a different skin. */
import type { ShotContext } from '../../src/contract.ts'
import { el, svg, set } from '../../src/lib/dom.ts'
import { clamp, easeInOut, easeOut, lerp, smootherstep, span, spring } from '../../src/lib/math.ts'
import { KEY, SLOT, SLOTS, answer, at, digits, entries, hash, left, lookup, path, stays, waited, type Entry } from './story.ts'

export interface Skin {
  paper: boolean
  ink: string
  muted: string
  accent: string
  good: string
  warn: string
  bad: string
  data: string
  title: string
  sans: string
  mono: string
  background: (root: HTMLElement) => void
  /** CSS of a panel, a card on it, and a moving message. */
  panel: string
  card: string
  chip: (colour: string) => string
  /** The mark over the result. */
  stamp: (colour: string) => string
  over: (root: HTMLElement) => void
}

// The cache is drawn at a fifth of its size in the overview. At a zoom of 5 it fills the frame.
const INNER = 0.2
const box = { x: 960 - 192, y: 540 - 108, w: 384, h: 216 }
const table = { x: 1090, y: 128, w: 720, row: 96, gap: 10 }
const rowY = (i: number) => table.y + i * (table.row + table.gap)

const camera: [number, number, [number, number, number]][] = [
  [0, 0, [Math.log(1.72), 380, 545]],
  [0, 4.4, [Math.log(1.8), 380, 535]],
  [4.7, 1.2, [0, 960, 540]],
  [7.0, 1.3, [Math.log(1.65), 1470, 545]],
  [10.6, 1.1, [0, 960, 540]],
  [at.enter, 1.7, [Math.log(5), 960, 540]],
  [at.out - 0.1, 0.9, [Math.log(1.75), 1235, 540]],
  [23.2, 1.0, [Math.log(5), 960, 540]],
  [at.end - 0.1, 1.5, [0, 960, 540]],
]

type Draw = (t: number) => void

export function flat(ctx: ShotContext, skin: Skin): Draw {
  const s = skin
  const draws: Draw[] = []
  const abs = (x: number, y: number, w?: number, h?: number) =>
    `position:absolute;left:${x}px;top:${y}px;${w ? `width:${w}px;` : ''}${h ? `height:${h}px;` : ''}`
  const mono = (px: number, weight = 500) => `font:${weight} ${px}px/1.2 '${s.mono}';white-space:pre;`
  const show = (node: HTMLElement | SVGElement, opacity: number, transform = '') => {
    node.style.opacity = String(opacity)
    node.style.visibility = opacity <= 0 ? 'hidden' : 'visible'
    if (transform) node.style.transform = transform
  }
  const chip = (parent: Element, text: string, colour: string, px = 22) =>
    el(parent, `${abs(0, 0)}${mono(px, 600)}padding:${px * 0.42}px ${px * 0.7}px;${s.chip(colour)}`, text)
  /** Puts the middle of a node at x, y. */
  const put = (x: number, y: number, scale = 1, turn = 0) =>
    `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${turn}deg) scale(${scale})`

  s.background(ctx.root)
  const frame = el(ctx.root, `${abs(0, 0, 1920, 1080)}transform-origin:0 0;transform:scale(${ctx.width / 1920})`)
  const tilt = el(frame, `${abs(0, 0, 1920, 1080)}transform-origin:50% 50%`)
  const world = el(tilt, `${abs(0, 0, 1920, 1080)}transform-origin:0 0`)
  const wires = svg(world, 'svg', { width: 1920, height: 1080, style: 'position:absolute;inset:0;overflow:visible' })

  // ---- wires
  const wire = (x1: number, x2: number, y: number) =>
    svg(wires, 'line', { x1, x2, y1: y, y2: y, stroke: s.paper ? s.ink : s.muted, 'stroke-width': s.paper ? 3 : 2, 'stroke-dasharray': s.paper ? '2 9' : '', 'stroke-linecap': 'round', opacity: s.paper ? 0.9 : 0.5 })
  const whole = wire(612, 1318, 540)
  const first = wire(612, box.x, 540)
  const second = wire(box.x + box.w, 1318, 540)
  draws.push((t) => {
    const k = smootherstep(span(t, at.cache, 0.5))
    show(whole, (1 - k) * smootherstep(span(t, 4.6, 0.8)))
    show(first, k)
    show(second, k)
  })

  // ---- the browser
  const web = el(world, `${abs(110, 270, 500, 560)}${s.panel}overflow:hidden`)
  const bar = el(web, `${abs(0, 0, 500, 54)}border-bottom:${s.paper ? `3px solid ${s.ink}` : '1px solid #ffffff14'};background:${s.paper ? s.warn : '#ffffff08'}`)
  for (let i = 0; i < 3; i++) el(bar, `${abs(20 + i * 24, 20, 14, 14)}border-radius:50%;${s.paper ? `border:2.5px solid ${s.ink};background:#fff` : `background:${['#ff5f57', '#febc2e', '#28c840'][i]}cc`}`)
  el(bar, `${abs(110, 11, 370, 32)}border-radius:${s.paper ? 0 : 9}px;background:${s.paper ? '#fff' : '#00000059'};${s.paper ? `border:2.5px solid ${s.ink};` : ''}${mono(15)}line-height:${s.paper ? 27 : 32}px;padding-left:14px;color:${s.muted}`, 'myshop.com/home')
  const blank = s.paper ? '#ded4bf' : '#ffffff12'
  const page = [
    { x: 24, y: 78, w: 452, h: 132, fill: s.accent },
    { x: 24, y: 226, w: 300, h: 16, fill: s.ink },
    { x: 24, y: 252, w: 220, h: 12, fill: s.muted },
    ...[0, 1, 2].map((i) => ({ x: 24 + i * 156, y: 284, w: 140, h: 96, fill: [s.data, s.good, s.warn][i] })),
  ].map((b) => ({ base: el(web, `${abs(b.x, b.y, b.w, b.h)}background:${blank};border-radius:${s.paper ? 0 : 8}px`), top: el(web, `${abs(b.x, b.y, b.w, b.h)}background:${s.paper ? b.fill : `linear-gradient(135deg, ${b.fill}, ${b.fill}77)`};border-radius:${s.paper ? 0 : 8}px;${s.paper && b.h > 20 ? `border:2.5px solid ${s.ink}` : ''}`) }))
  el(page[0].top, `${abs(26, 32)}font:600 34px/1.1 '${s.title}';color:${s.paper ? '#fff' : '#160803'}`, 'Winter sale')
  el(page[0].top, `${abs(26, 78, 120, 28)}background:${s.paper ? '#fff' : '#1a0a04cc'};border-radius:${s.paper ? 0 : 14}px`)
  // The page loads again and again; the log below it shows that the requests are the same.
  const loads = [0.2, 1.6, 2.9, at.back + 0.1, at.fast + 0.2, 37.6, 38.6, 39.6]
  const requests = ['GET page:home', 'GET page:home', 'GET page:home', 'GET page:home'].map((text, i) => {
    const line = el(web, `${abs(24, 404 + i * 36, 452, 30)}${mono(18, 600)}line-height:30px;color:${s.ink}`, text)
    const note = el(line, `${abs(0, 0)}left:auto;right:0;color:${i ? s.accent : s.muted}`, i ? 'same again' : 'first')
    return { line, note, start: [0.6, at.asks[0], at.asks[1], at.asks[2]][i] }
  })
  draws.push((t) => {
    const start = loads.filter((x) => x <= t).pop() ?? 0
    const waiting = t > at.leave && t < at.back + 0.1
    page.forEach(({ top }, i) => show(top, waiting ? 1 - span(t, at.leave, 0.2) : easeOut(span(t, start + 0.09 * i, 0.3))))
    requests.forEach(({ line, start: when }) => show(line, easeOut(span(t, when, 0.3)), `translateX(${(1 - easeOut(span(t, when, 0.4))) * -30}px)`))
  })
  label(110, 850, 'Browser')

  // ---- the database
  const db = el(world, `${abs(1320, 210, 480, 620)}${s.panel}overflow:hidden`)
  const disk = svg(db, 'svg', { width: 480, height: 230, style: 'position:absolute;left:0;top:0' })
  const line = s.paper ? s.ink : `${s.ink}40`
  const spin = svg(disk, 'g')
  svg(disk, 'defs').innerHTML = `<radialGradient id="platter"><stop offset="0" stop-color="${s.paper ? s.data : '#2c3350'}"/><stop offset="1" stop-color="${s.paper ? s.data : '#121522'}"/></radialGradient>`
  svg(spin, 'circle', { cx: 0, cy: 0, r: 96, fill: 'url(#platter)', stroke: line, 'stroke-width': s.paper ? 3 : 1.5 })
  for (const r of [82, 68, 54, 40]) svg(spin, 'circle', { cx: 0, cy: 0, r, fill: 'none', stroke: s.paper ? s.ink : `${s.ink}26`, 'stroke-width': 1.5, 'stroke-dasharray': `${r * 1.3} ${r * 0.5}` })
  svg(spin, 'circle', { cx: 0, cy: 0, r: 20, fill: s.paper ? '#fff' : '#3a4163', stroke: line, 'stroke-width': s.paper ? 3 : 1.5 })
  const arm = svg(disk, 'g')
  svg(arm, 'line', { x1: 0, y1: 0, x2: -196, y2: 0, stroke: s.paper ? s.ink : s.warn, 'stroke-width': s.paper ? 9 : 6, 'stroke-linecap': 'round' })
  svg(arm, 'circle', { cx: -196, cy: 0, r: 10, fill: s.warn, stroke: s.paper ? s.ink : 'none', 'stroke-width': 3 })
  svg(arm, 'circle', { cx: 0, cy: 0, r: 18, fill: s.paper ? '#fff' : '#454c70', stroke: line, 'stroke-width': s.paper ? 3 : 1.5 })
  // The search: the list runs past a fixed window until the row is there.
  const list = el(db, `${abs(24, 240, 432, 262)}overflow:hidden;${s.paper ? `border:2.5px solid ${s.ink};background:#fff` : 'border-radius:12px;background:#0000004d'}`)
  const rows = Array.from({ length: 9 }, () => {
    const node = el(list, `${abs(0, 0, 432, 36)}${mono(18)}line-height:36px;padding:0 16px;color:${s.muted}`)
    return { node, id: el(node, 'display:inline-block;width:120px'), key: el(node, 'display:inline-block') }
  })
  const beam = el(list, `${abs(0, 108, 432, 36)}`)
  const names = ['order', 'user', 'price', 'img', 'post', 'cart', 'log', 'tag']
  const LAST = 48211
  const clock = el(db, `${abs(24, 520)}font:600 66px/1 '${s.title}';letter-spacing:-.02em;color:${s.ink};font-variant-numeric:tabular-nums`)
  const status = el(db, `${abs(280, 545, 176)}${mono(17, 600)}text-align:right`)
  draws.push((t) => {
    const going = span(t, at.search - 0.6, at.found - at.search + 0.6)
    const seen = LAST * (1 - (1 - going) ** 1.6)
    // Fast rows would look like noise, so the list moves a readable part of the way.
    const offset = seen >= LAST ? 0 : ((seen / 37) % 1) * 36
    rows.forEach(({ node, id, key }, i) => {
      const number = Math.max(0, Math.floor(seen)) + i - 3
      node.style.transform = `translateY(${i * 36 - offset}px)`
      const here = seen >= LAST && i === 3
      id.textContent = number < 0 ? '' : String(number).padStart(5, '0')
      const h = hash(String(number))
      key.textContent = here ? KEY : number < 0 ? '' : `${names[h % 8]}:${h % 997}`
      node.style.color = here ? (s.paper ? s.ink : s.good) : s.muted
      node.style.fontWeight = here ? '700' : '500'
    })
    const found = t >= at.found
    beam.style.cssText += `;background:${found ? s.good : s.warn}${s.paper ? '66' : '2b'};box-shadow:${s.paper ? 'none' : `inset 4px 0 0 ${found ? s.good : s.warn}`};opacity:${span(t, at.search - 0.6, 0.2)}`
    set(spin, { transform: `translate(150 116) rotate(${lerp(0, 2300, going) + t * 14})` })
    const swing = going > 0 && going < 1 ? 7 * Math.sin(t * 9) + 4 * Math.sin(t * 23) : 0
    set(arm, { transform: `translate(392 60) rotate(${-10 + swing})` })
    const last = t > at.end
    clock.textContent = t < at.leave ? '0 ms' : `${last || t > at.found ? 200 : waited(t)} ms`
    clock.style.color = t > at.leave ? s.warn : s.muted
    status.textContent = t < at.search - 0.6 ? 'idle' : found ? 'found' : 'searching…'
    status.style.color = found ? s.good : t < at.search - 0.6 ? s.muted : s.warn
  })
  label(1320, 850, 'Database', 'on disk')

  // ---- the cache, with the real table inside it
  const cache = el(world, `${abs(box.x, box.y, box.w, box.h)}transform-origin:50% 50%`)
  const shell = el(cache, `${abs(-10, -10, box.w + 20, box.h + 20)}${s.panel}`)
  const inner = el(cache, `${abs(0, 0, 1920, 1080)}transform-origin:0 0;transform:scale(${INNER})`)
  const cacheLabel = label(box.x - 10, 672, 'Cache', 'in memory')
  draws.push((t) => {
    const k = spring(span(t, at.cache, 0.6))
    show(cache, clamp(k * 1.5), `scale(${0.7 + 0.3 * k})`)
    show(cacheLabel, span(t, at.cache + 0.2, 0.3))
    // Near the end of the way in, only the inside is left.
    shell.style.opacity = '1'
  })

  const heading = el(inner, `${abs(110, 110)}font:600 74px/1 '${s.title}';letter-spacing:-.025em;color:${s.ink}`, 'Inside the cache')
  const sub = el(inner, `${abs(112, 204)}${mono(26)}color:${s.muted}`, `${SLOTS} places, all in memory`)
  draws.push((t) => {
    show(heading, easeOut(span(t, at.enter + 0.8, 0.5)))
    show(sub, easeOut(span(t, at.memory - 0.3, 0.5)))
  })

  // The table.
  const slots = Array.from({ length: SLOTS }, (_, i) => {
    const row = el(inner, `${abs(table.x, rowY(i), table.w, table.row)}`)
    const bay = el(row, `${abs(0, 0, table.w, table.row)}${s.paper ? `border:3px solid ${s.ink};background:#e6dcc6;box-shadow:inset 7px 7px 0 #1b1a1722` : 'border-radius:16px;border:1.5px solid #ffffff17;background:#00000059;box-shadow:inset 0 3px 14px #000a'}`)
    const ring = el(row, `${abs(-5, -5, table.w + 10, table.row + 10)}border-radius:${s.paper ? 0 : 20}px`)
    const number = el(row, `${abs(0, 0, 92, table.row)}font:600 44px/${table.row}px '${s.mono}';text-align:center;color:${s.muted}`, String(i))
    const address = el(bay, `${abs(120, 34)}${mono(22)}color:${s.muted};opacity:.55`, `0x7f3a${(0x10 + i * 0x40).toString(16).padStart(4, '0')}  empty`)
    const make = (entry: Entry) => {
      const node = el(row, `${abs(92, 8, table.w - 102, table.row - 16)}${s.card}`)
      el(node, `${abs(24, 13)}${mono(30, 650)}color:${s.ink}`, entry.key)
      el(node, `${abs(250, 17)}${mono(24)}color:${s.muted}`, entry.value)
      const track = el(node, `${abs(24, 58, 570, 8)}border-radius:${s.paper ? 0 : 4}px;background:${s.paper ? '#1b1a1722' : '#ffffff14'}`)
      const fill = el(track, `height:100%;border-radius:inherit`)
      const time = el(node, `${abs(0, 17)}left:auto;right:24px;${mono(24, 600)}`)
      return { node, fill, time, entry }
    }
    return { row, ring, number, address, entry: entries[i] && make(entries[i]!), fresh: i === SLOT ? make(answer) : null, i }
  })
  draws.push((t) => {
    const look = lookup(t)
    for (const { row, ring, number, address, entry, fresh, i } of slots) {
      const come = easeOut(span(t, at.cache + 0.3 + i * 0.05, 0.4))
      // The old copy falls in front of the other rows. Before that, the marks must be in front of it.
      row.style.zIndex = i === SLOT && t > at.thrown ? '2' : ''
      show(row, come, `translateX(${(1 - come) * 90}px)`)
      const target = i === SLOT ? look.place * look.visible : 0
      const colour = look.result > 0 ? (look.second ? s.good : s.bad) : s.accent
      number.style.color = target > 0.5 ? colour : s.muted
      ring.style.cssText += `;opacity:${target};${s.paper ? `border:7px solid ${colour}` : `border:3px solid ${colour};box-shadow:0 0 46px ${colour}88, inset 0 0 26px ${colour}44`}`
      const card = fresh ?? entry
      show(address, card === entry && entry ? 0 : i === SLOT && stays(t) && t > at.copy + 0.5 && t < at.thrown + 0.2 ? 0 : 0.6)
      if (!card) continue
      const rest = left(card.entry, t)
      card.fill.style.width = `${rest * 100}%`
      card.fill.style.background = rest < 0.25 ? s.bad : rest < 0.5 ? s.warn : s.good
      card.time.textContent = `${Math.ceil(rest * 60)} s`
      card.time.style.color = rest < 0.25 ? s.bad : s.muted
      if (card === fresh) {
        const inn = easeOut(span(t, at.copy + 0.1, 0.65))
        const out = span(t, at.thrown, 0.7)
        show(card.node, stays(t) ? Math.min(1, inn * 2) * (1 - span(out, 0.6, 0.4)) : 0, `translate(${(1 - inn) * 700 + out * 120}px,${out * out * 720}px) rotate(${out * 24}deg)`)
      } else if (s.paper) card.node.style.transform = `rotate(${[0.4, -0.5, 0.6, -0.3][i % 4]}deg)`
    }
  })

  // The key, the hash, and the way to the place.
  const paths = svg(inner, 'svg', { width: 1920, height: 1080, style: 'position:absolute;inset:0;overflow:visible' })
  const middle = 610
  const strokeW = s.paper ? 6 : 4
  const into = svg(paths, 'path', { d: `M 440 ${middle} H 520`, fill: 'none', stroke: s.accent, 'stroke-width': strokeW, pathLength: 1 })
  const target = rowY(SLOT) + table.row / 2
  const elbow = s.paper ? `M 940 ${middle} H 1010 V ${target} H 1078` : `M 940 ${middle} C 1030 ${middle} 1000 ${target} 1078 ${target}`
  const go = svg(paths, 'path', { d: elbow, fill: 'none', stroke: s.accent, 'stroke-width': strokeW, pathLength: 1, 'stroke-dasharray': '1 1' })
  const tip = svg(paths, 'path', { d: `M 1062 ${target - 14} L 1080 ${target} L 1062 ${target + 14}`, fill: 'none', stroke: s.accent, 'stroke-width': strokeW, 'stroke-linejoin': 'round' })
  const keyCard = el(inner, `${abs(110, middle - 62, 330, 124)}${s.card}`)
  el(keyCard, `${abs(26, 18)}${mono(21, 600)}color:${s.accent}`, 'KEY')
  el(keyCard, `${abs(26, 52)}${mono(42, 650)}color:${s.ink}`, KEY)
  const machine = el(inner, `${abs(520, middle - 190, 420, 380)}${s.panel}`)
  el(machine, `${abs(32, 28)}${mono(21, 600)}color:${s.accent}`, 'HASH')
  const letters = [...KEY].map((c, i) => el(machine, `${abs(32 + i * 40, 72, 34, 44)}${mono(26, 600)}line-height:44px;text-align:center;color:${s.ink};${s.paper ? `border:2.5px solid ${s.ink}` : 'border-radius:7px;background:#ffffff10'}`, c))
  const number = el(machine, `${abs(32, 146)}${mono(58, 650)}color:${s.ink};letter-spacing:.02em`)
  const divide = el(machine, `${abs(32, 236)}${mono(25)}color:${s.muted}`, `÷ ${SLOTS} places, remainder`)
  const place = el(machine, `${abs(32, 276)}font:700 84px/1 '${s.mono}';color:${s.accent}`, String(SLOT))
  const placeNote = el(machine, `${abs(104, 306)}font:500 30px/1.2 '${s.sans}';color:${s.ink}`, 'its place in the table')
  draws.push((t) => {
    const l = lookup(t)
    const on = l.key * l.visible
    show(keyCard, on, `translateX(${(1 - l.key) * -560}px)`)
    show(machine, easeOut(span(t, at.key + 0.2, 0.5)) * (t > at.old ? 1 - 0.65 * span(t, at.old, 0.6) : 1))
    show(into, l.number > 0 ? l.visible : 0)
    letters.forEach((node, i) => {
      const k = clamp(l.number * 12 - i)
      node.style.color = k > 0 ? (s.paper ? '#fff' : '#120703') : s.ink
      node.style.background = k > 0 && l.visible > 0.5 ? s.accent : s.paper ? '#fff' : '#ffffff10'
      if (l.visible <= 0.5) node.style.color = s.ink
    })
    number.textContent = l.number > 0 ? digits(l.number) : '········'
    number.style.opacity = String(l.number > 0 ? 1 : 0.3)
    const know = l.number >= 1 ? easeOut(span(t, l.second ? 27.6 : 17.9, 0.3)) : 0
    show(divide, know)
    show(place, know, `scale(${0.6 + 0.4 * spring(know)})`)
    place.style.transformOrigin = '0 60%'
    show(placeNote, know)
    set(go, { 'stroke-dashoffset': 1 - l.place })
    show(go, l.place > 0 ? l.visible : 0)
    show(tip, span(l.place, 0.92, 0.08) * l.visible)
    const colour = l.result > 0 ? (l.second ? s.good : s.bad) : s.accent
    set(go, { stroke: colour })
    set(tip, { stroke: colour })
  })

  // Miss, hit, and the time that the hit took.
  const miss = el(inner, `${abs(0, 0)}${s.stamp(s.bad)}`, 'MISS')
  const hit = el(inner, `${abs(0, 0)}${s.stamp(s.good)}`, 'HIT')
  const fast = el(inner, `${abs(110, 850)}font:700 150px/1 '${s.title}';letter-spacing:-.04em;color:${s.good}`, '5 ms')
  const old = el(inner, `${abs(110, 372, 860)}font:600 74px/1.08 '${s.title}';letter-spacing:-.025em;color:${s.ink}`, 'Every copy has a timer.')
  const aged = el(inner, `${abs(110, 470, 720)}font:500 34px/1.3 '${s.sans}';color:${s.muted}`, 'At zero, the copy goes. The next request gets a new one.')
  const parcel = chip(inner, '<html> 48 KB', s.good, 34)
  draws.push((t) => {
    const l = lookup(t)
    const k = spring(l.result)
    const mark = put(1475, target, 1.5 - 0.5 * k, -5)
    show(miss, !l.second ? clamp(l.result * 4) * l.visible : 0, mark)
    show(hit, l.second ? clamp(l.result * 4) * (1 - span(t, 30.9, 0.3)) : 0, put(1690, target - 74, 1.5 - 0.5 * k, -5))
    // The answer goes back the way the key came.
    const ride = easeInOut(span(t, at.fast - 0.2, 0.9))
    show(parcel, ride > 0 && ride < 1 ? 1 : 0, put(lerp(1300, -260, ride), lerp(target, 800, Math.sin(ride * Math.PI) * 0.9), 1, -4))
    const f = spring(span(t, at.fast, 0.6))
    show(fast, clamp(f * 2) * (1 - span(t, at.old, 0.3)), `scale(${0.8 + 0.2 * f})`)
    fast.style.transformOrigin = '0 100%'
    const aging = easeOut(span(t, at.old + 0.2, 0.5)) * (1 - span(t, at.end, 0.4))
    show(old, aging, `translateY(${(1 - easeOut(span(t, at.old + 0.2, 0.5))) * 30}px)`)
    show(aged, easeOut(span(t, at.timer - 0.1, 0.5)) * (1 - span(t, at.end, 0.4)))
    if (t > at.old) {
      const away = 1 - smootherstep(span(t, at.old, 0.4))
      machine.style.opacity = String(away)
      heading.style.opacity = sub.style.opacity = '1'
      if (away <= 0) machine.style.visibility = 'hidden'
    }
  })

  // ---- messages between the three
  const ask = chip(world, KEY, s.accent)
  const reply = chip(world, '<html> 48 KB', s.good)
  const move = (node: HTMLElement, t: number, trips: [number, number, number, number][], y: number) => {
    const trip = trips.find(([start, length]) => t >= start && t <= start + length)
    if (!trip) return show(node, 0)
    const k = span(t, trip[0], trip[1])
    show(node, Math.min(1, k * 8, (1 - k) * 8), put(lerp(trip[2], trip[3], easeInOut(k)), y))
  }
  draws.push((t) => {
    const quick: [number, number, number, number][] = [37.2, 38.2, 39.2].map((x) => [x, 0.4, 600, 780])
    move(ask, t, [[at.leave - 0.2, 1.3, 600, 1340], [21.9, 0.75, 1080, 1345], ...quick], 512)
    move(reply, t, [[at.back - 0.2, 0.9, 1340, 600], [at.answer + 0.1, 0.85, 1345, 1080], ...quick.map(([x]): [number, number, number, number] => [x + 0.45, 0.4, 780, 600])], 568)
  })

  // ---- words over the overview
  const top = (text: string, y = 84, px = 84) => el(frame, `${abs(0, y, 1920)}text-align:center;font:600 ${px}px/1.05 '${s.title}';letter-spacing:-.03em;color:${s.ink}`, text)
  const without = top('Without a cache')
  const looks = top('It knows where to look.')
  const compare = el(world, abs(110, 905, 1690, 130))
  const bars = [
    { name: 'Search the disk', value: '200 ms', width: 1300, colour: s.warn, start: at.never },
    { name: 'Look in the cache', value: '5 ms', width: 32.5, colour: s.good, start: at.look },
  ].map((b, i) => {
    const row = el(compare, abs(0, i * 62, 1690, 46))
    el(row, `${abs(0, 0, 260, 46)}font:500 26px/46px '${s.sans}';color:${s.ink}`, b.name)
    const fill = el(row, `${abs(260, 4, 10, 38)}background:${b.colour};border-radius:${s.paper ? 0 : 8}px;${s.paper ? `border:3px solid ${s.ink}` : `box-shadow:0 0 30px ${b.colour}66`}`)
    return { ...b, row, fill, value: el(row, `${abs(0, 0)}font:600 30px/46px '${s.mono}';color:${s.paper ? s.ink : b.colour}`, b.value) }
  })
  draws.push((t) => {
    const word = (node: HTMLElement, a: number, b: number) => {
      const k = easeOut(span(t, a, 0.5))
      show(node, k * (1 - span(t, b, 0.4)), `translateY(${(1 - k) * 34}px)`)
    }
    word(without, 5.0, 7.0)
    word(looks, at.look - 0.1, 99)
    for (const b of bars) {
      show(b.row, easeOut(span(t, b.start, 0.3)))
      const width = b.width * easeOut(span(t, b.start + 0.1, b.width > 100 ? 1.5 : 0.2))
      b.fill.style.width = `${Math.max(6, width)}px`
      b.value.style.transform = `translateX(${260 + width + 20}px)`
    }
  })

  function label(x: number, y: number, text: string, note = '') {
    const node = el(world, `${abs(x, y)}font:600 32px/1.2 '${s.title}';color:${s.ink};white-space:pre`, text)
    if (note) el(node, `display:inline;margin-left:14px;font:500 20px/1 '${s.mono}';color:${s.muted}`, note)
    return node
  }

  s.over(ctx.root)

  return (t) => {
    const [zoom, x, y] = path(camera, t)
    const z = Math.exp(zoom)
    // Paper moves at 12 pictures a second, like stop motion. The camera stays smooth.
    const step = s.paper ? Math.floor(t * 12 + 1e-6) / 12 : t
    for (const draw of draws) draw(step)
    world.style.transform = `translate(${960 - x * z}px,${540 - y * z}px) scale(${z})`
    if (!s.paper) {
      const lean = 1 - smootherstep(span(z, 1, 2.6))
      tilt.style.transform = `perspective(2600px) rotateX(${9 * lean}deg) rotateY(${(-5 + t * 0.12) * lean}deg)`
    }
  }
}
