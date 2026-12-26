/**
 * The short about the Azure DNS outage: one picture for each line of the script (short.txt, and
 * docs/native-video/azure-short.md). With a voice (`--input`), the pictures and the captions follow
 * it. Without one, `--stills 8` makes all pictures. Facts: first-video.md.
 */
import * as THREE from 'three'
import type { ShotContext } from '../../src/contract.ts'
import { captionAt, captionGroups, lineStarts } from '../../src/lib/captions.ts'
import { el } from '../../src/lib/dom.ts'
import { createStudio, palette as c, block, paint, type Look, type Vec } from '../../parts/solid.ts'
import script from './short.txt'
import { balancer, card, GLASS, marbles, monitor, region, stack } from '../../parts/traffic.ts'

export const meta = { durationMs: 8000 }

const own = c.body
const moved = c.accent
const again = c.warn

interface Still {
  look: Look
  /** The words on the screen at this moment, and the one that the voice says now. */
  caption: [string, string, string]
  clock?: string
  scene: THREE.Scene
  notes?: { text: string; at: Vec; color?: string }[]
}
let stills: Still[]
let show: (still: Still, caption: [string, boolean][]) => void
let at: (t: number) => { still: Still; caption: [string, boolean][] }

export function setup(ctx: ShotContext) {
  const studio = createStudio(ctx)
  const u = ctx.width / 1080
  const random = ctx.random
  const add = <T extends THREE.Object3D>(scene: THREE.Object3D, object: T, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0], scale = 1) => {
    object.position.set(...at)
    object.rotation.set(...turn)
    object.scale.setScalar(scale)
    scene.add(object)
    return object
  }
  /** Marbles that the camera does not have to show completely. */
  const loose = (places: Vec[], color: string) => Object.assign(marbles(places, color), { name: 'loose' })
  /** Marbles along a way, with some space between them. */
  const along = (curve: THREE.Curve<THREE.Vector3>, count: number, from = 0, to = 1): Vec[] =>
    Array.from({ length: count }, (_, i) => curve.getPointAt(from + ((to - from) * (i + 0.5)) / count).toArray() as Vec)
  const spill = (count: number, x: number, z: number, wide: number): Vec[] =>
    Array.from({ length: count }, () => {
      const a = random() * Math.PI * 2
      const r = Math.sqrt(random()) * wide
      return [x + Math.cos(a) * r, 0.19, z + Math.sin(a) * r * 0.6] as Vec
    })
  /** Marbles that fall over the rim of a full container. */
  const over = (count: number): Vec[] =>
    Array.from({ length: count }, (_, i) => {
      const side = i % 2 ? 1 : -1
      const k = random()
      const far = 0.35 + random() * 0.9
      return [side * (GLASS.w / 2 - 0.1 + k * far), GLASS.base + GLASS.h + 0.3 - k * k * 4.8, -0.4 + random() * 1.5] as Vec
    })

  // 1. The hook: both stacks are down.
  const s1 = studio.scene()
  add(s1, stack({ name: 'A', color: c.accent, health: 'bad', random }), [-1.0, 1.36, -0.9], [0, 0.25, 1.5])
  add(s1, stack({ name: 'B', health: 'bad', load: [{ count: 70, color: own }, { count: 52, color: moved }, { count: 30, color: again }], random }), [1.45, 0.02, 0.4], [0, -0.2, -0.13])
  s1.add(loose(spill(30, -2.2, 1.5, 2.3), moved), loose(spill(9, 1.0, 2.3, 1.5), again), loose(spill(8, 1.6, 2.2, 1.6), own))

  // 2. What DNS does: a name goes in, an address comes out.
  const s2 = studio.scene()
  add(s2, stack({ name: 'DNS ', load: [{ count: 56, color: own }], random }), [0, 0, -0.6])
  add(s2, card([{ text: 'name', size: 0.2, color: '#ffd9cc' }, { text: 'graph.microsoft.com', size: 0.235, color: c.white }], { w: 3.1, h: 0.95, color: c.accent }), [-0.85, 3.3, 1.6], [0, 0.22, 0.07])
  add(s2, card([{ text: 'address', size: 0.2, color: '#c9f5e2' }, { text: '203.0.113.7', size: 0.34, color: c.white }], { w: 3.1, h: 1.05, color: c.good }), [0.85, 0.95, 2.2], [0, -0.2, -0.05])

  // 3. Two stacks behind one load balancer.
  const s3 = studio.scene()
  const both = balancer({ reach: 1.9 })
  add(s3, both.group, [0, 6.6, 0])
  both.group.add(marbles([...along(both.ways.left, 5, 0.1, 0.98), ...along(both.ways.right, 5, 0.1, 0.98), [0, 2.9, 0], [0.5, 2.65, 0.3], [-0.45, 2.7, 0.35]], own), loose([[0.1, 3.5, 0.1], [-0.3, 4.3, 0], [0.2, 5.2, 0]], own))
  add(s3, stack({ name: 'A', color: c.accent, load: [{ count: 46, color: own }], random }), [-1.9, 0, 0])
  add(s3, stack({ name: 'B', load: [{ count: 46, color: own }], random }), [1.9, 0, 0])

  // 4. The cause: the answer is in the cache, and the stack asks upstream again.
  const s4 = studio.scene()
  const drawer = new THREE.Group()
  block(drawer, [5, 0.3, 2.7], [0, 0.15, 0], paint(c.accent), 0.1)
  for (const [w, d, x, z] of [[5, 0.2, 0, 1.3], [5, 0.2, 0, -1.3], [0.2, 2.7, -2.45, 0], [0.2, 2.7, 2.45, 0]]) block(drawer, [w, 0.6, d], [x, 0.42, z], paint(c.accent), 0.08)
  ;['login', 'graph', 'mail'].forEach((name, i) => {
    const hit = i === 1
    const tile = card([{ text: name, size: 0.27 }, { text: hit ? '203.0.113.7' : '203.0.113.' + (i + 20), size: 0.17, color: c.muted }], { w: 1.4, h: 1.5 })
    add(drawer, tile, [(i - 1) * 1.56, hit ? 1.25 : 1.05, 0], [-0.22, 0, 0])
    if (hit) block(drawer, [1.62, 1.72, 0.1], [0, 1.24, -0.08], paint(c.good), 0.15).rotation.x = -0.22
  })
  add(s4, drawer, [0, 0, 0.6])
  const upstream = block(s4, [4.4, 1.15, 1.2], [0, 6.2, -2.4], paint(c.deep), 0.25)
  add(s4, card([{ text: 'upstream servers', size: 0.32, color: c.white }], { w: 4, h: 0.8, color: c.deep }), [0, 6.2, -1.78])
  upstream.castShadow = true
  for (let i = 0; i < 9; i++) {
    const k = i / 8
    add(s4, card([{ text: 'graph?', size: 0.24, color: c.white }], { w: 1.2, h: 0.52, color: c.bad }), [Math.sin(i * 2.3) * 1.75, 2.55 + k * 2.75, 0.2 - k * 1.7], [0, Math.sin(i * 1.7) * 0.25, Math.sin(i * 3.1) * 0.16], 1 - k * 0.15)
  }

  // 5. The health check sees it, and the gate sends all traffic to B.
  const s5 = studio.scene()
  const right = balancer({ reach: 1.9, turn: 1 })
  add(s5, right.group, [0, 6.6, 0])
  right.group.add(marbles([...along(right.ways.right, 9, 0.12, 0.99), [0, 2.9, 0], [0.5, 2.65, 0.3], [-0.45, 2.7, 0.35]], moved), loose([[0.1, 3.7, 0.1], [0.35, 3.2, 0.4], [-0.3, 4.4, 0], [0.2, 5.1, 0]], moved))
  add(s5, stack({ name: 'A', color: c.accent, health: 'bad', load: [{ count: 9, color: moved }], random }), [-1.9, 0, 0], [0, 0, 0.035])
  add(s5, stack({ name: 'B', load: [{ count: 52, color: own }, { count: 34, color: moved }], random }), [1.9, 0, 0])
  add(s5, monitor('bad'), [-1.95, 0, 2.5], [0, 0.12, 0], 1.3)

  // 6. Three loads in one container.
  const s6 = studio.scene()
  add(s6, stack({ name: 'B', health: 'warn', load: [{ count: 60, color: own }, { count: 50, color: moved }, { count: 40, color: again }], random }), [0, 0, 0], [0, -0.16, 0])
  s6.add(loose([[-0.3, 5.7, 0.2], [0.35, 6.1, 0], [0.0, 6.6, 0.2], [-0.5, 7.0, 0], [0.5, 7.4, 0.1], [-0.1, 7.9, 0]], again))

  // 7. In West Europe, B is too small.
  const s7 = studio.scene()
  const europe = add(s7, region('West Europe', { w: 5.4, d: 4.2, color: '#f7b3bf' }))
  const full = add(europe, stack({ name: 'B', health: 'bad', load: [{ count: 70, color: own }, { count: 55, color: moved }, { count: 34, color: again }], random }), [0, 0.62, -0.3], [0, 0, 0.06])
  full.add(marbles(over(9), own), marbles(over(12), moved), marbles(over(17), again))
  s7.add(loose(spill(16, -2.7, 3.0, 1.4), again), loose(spill(11, 2.7, 3.0, 1.3), moved))

  // 8. The repair: the traffic goes to other regions, which have space.
  const s8 = studio.scene()
  const islands: [Vec, number][] = [[[-2.15, 0, -4.6], 0.8], [[2.15, 0, -4.6], 0.8]]
  add(s8, region('West Europe', { color: '#f7b3bf' }), [0, 0, 1.6], [0, 0, 0], 0.95)
  add(s8, stack({ name: 'B', health: 'warn', load: [{ count: 40, color: own }], random }), [0, 0.58, 1.4], [0, 0, 0], 0.62)
  for (const [at, scale] of islands) {
    add(s8, region('other region'), at, [0, 0, 0], scale)
    add(s8, stack({ name: 'DNS ', color: c.good, load: [{ count: 50, color: own }, { count: 18, color: moved }], random }), [at[0], 0.5, at[2] - 0.1], [0, 0, 0], 0.56)
    const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(Math.sign(at[0]) * 0.35, 3.75, 1.4), new THREE.Vector3(at[0] * 0.7, 7.4, -1.8), new THREE.Vector3(at[0], 3.4, at[2]))
    s8.add(marbles(along(arc, 12, 0.02, 0.97), moved, 0.15))
  }

  const room = { left: 0.06, right: 0.94, top: 0.125, bottom: 0.625 }
  stills = [
    { scene: s1, look: studio.fit(s1, [0.05, 0.3, 1], room), caption: ['in West Europe', 'both failed', ''], clock: '14 December' },
    { scene: s2, look: studio.fit(s2, [0, 0.24, 1], room), caption: ['a name into', 'an address', ''] },
    { scene: s3, look: studio.fit(s3, [0, 0.2, 1], room), caption: ['two different', 'DNS stacks', ''] },
    { scene: s4, look: studio.fit(s4, [0, 0.27, 1], room), caption: ['answers it', 'already had', ''], clock: '10:55 UTC', notes: [{ text: 'the answer is here', at: [0, 0.3, 2.1], color: c.good }] },
    { scene: s5, look: studio.fit(s5, [0, 0.2, 1], room), caption: ['health checks', 'moved the traffic', ''] },
    { scene: s6, look: studio.fit(s6, [0, 0.3, 1], room), caption: ['and the', 'retries', ''], notes: [{ text: 'retries', at: [-1.25, 4.95, 0.9], color: '#b87400' }, { text: 'moved', at: [-1.25, 4.25, 0.9], color: '#d8481c' }, { text: 'its own', at: [-1.25, 3.4, 0.9], color: own }] },
    { scene: s7, look: studio.fit(s7, [0, 0.33, 1], room), caption: ['did not have', 'the capacity', ''] },
    { scene: s8, look: studio.fit(s8, [0, 0.72, 1], room), caption: ['if it can carry', 'everything', ''], clock: '16:00 UTC' },
  ]

  const tag = el(ctx.root, `position:absolute;left:0;right:0;top:${120 * u}px;text-align:center`)
  const tagText = el(tag, `display:inline-block;font:700 ${40 * u}px/1 'Geist Mono';color:${c.ink};background:#fff;padding:${18 * u}px ${30 * u}px;border-radius:${50 * u}px;box-shadow:0 ${10 * u}px ${30 * u}px #39408a2e`)
  // Below the middle, and above the part that Shorts and Reels cover with their buttons.
  const caption = el(ctx.root, `position:absolute;left:${70 * u}px;right:${70 * u}px;top:${1255 * u}px;text-align:center;font:800 ${104 * u}px/1.16 'Geist';letter-spacing:-.035em;color:${c.ink};text-wrap:balance`)
  const notes = el(ctx.root, 'position:absolute;inset:0')

  const lines = script.trim().split('\n')
  const starts = ctx.words.length ? lineStarts(lines, ctx.words) : []
  const groups = captionGroups(ctx.words)
  at = (t) => {
    if (!starts.length) {
      const still = stills[Math.min(stills.length - 1, Math.floor(t + 1e-6))]
      return { still, caption: still.caption.filter(Boolean).map((text, i) => [text, i === 1]) }
    }
    // A picture comes just before its line.
    const index = Math.max(0, starts.filter((start) => start - 180 <= t * 1000).length - 1)
    const now = captionAt(groups, t * 1000)
    return { still: stills[index], caption: now ? now.group.map(({ text }, i) => [text.replace(/[.,;:]$/, ''), i === now.spoken]) : [] }
  }

  let drawn: Still | null = null
  show = (still, words) => {
    if (still !== drawn) studio.render(still.scene, still.look)
    drawn = still
    tag.style.visibility = still.clock ? 'visible' : 'hidden'
    tagText.textContent = still.clock ?? ''
    caption.replaceChildren()
    words.forEach(([text, spoken]) => {
      const word = document.createElement('span')
      word.textContent = text
      if (spoken) word.style.cssText = `color:#fff;background:${c.accent};border-radius:${26 * u}px;padding:0 ${24 * u}px ${8 * u}px;box-decoration-break:clone;-webkit-box-decoration-break:clone`
      caption.append(word, ' ')
    })
    notes.replaceChildren()
    for (const { text, at, color } of still.notes ?? []) {
      const [x, y] = studio.locate(new THREE.Vector3(...at))
      const middle = at[0] === 0
      el(notes, `position:absolute;left:${x}px;top:${y}px;transform:translate(${middle ? '-50%' : `calc(-100% - ${22 * u}px)`},-50%);white-space:nowrap;font:700 ${40 * u}px/1 'Geist';color:#fff;background:${color};padding:${14 * u}px ${22 * u}px;border-radius:${40 * u}px`, text)
    }
  }
}

export const seek = (t: number) => {
  const { still, caption } = at(t)
  show(still, caption)
}
