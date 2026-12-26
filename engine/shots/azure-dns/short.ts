/**
 * The short about the Azure DNS outage (docs/native-video/azure-short.md). The movements start on
 * the words of the voice (`--input`). Without a voice, the script runs at an even speed.
 * Facts: docs/native-video/first-video.md.
 */
import * as THREE from 'three'
import type { ShotContext, Word } from '../../src/contract.ts'
import { captionAt, captionGroups, lineWords, silentWords } from '../../src/lib/captions.ts'
import { el } from '../../src/lib/dom.ts'
import { clamp, easeInOut, easeOut, lerp, smootherstep, span, spring } from '../../src/lib/math.ts'
import { block, createStudio, glow, paint, palette as c, type Look, type Vec } from '../../parts/solid.ts'
import { balancer, card, GLASS, monitor, pile, region, setHealth, stack } from '../../parts/traffic.ts'
import script from './short.txt'

const lines = script.trim().split('\n')
const silent = silentWords(lines)
export const meta = { durationMs: Math.round(silent[silent.length - 1].endMs + 900) }

const own = c.body
const moved = c.accent
const again = c.warn
const RADIUS = 0.19
const GRAVITY = 24
/** How high the other regions are, so that West Europe does not hide them. */
const HIGH = 3.5
/** The surface of an island. */
const GROUND = 0.62

/** Where a marble is, and how large: null when it is not in the scene. */
type Path = (t: number) => { at: THREE.Vector3; size: number } | null
interface Marble {
  color: string
  path: Path
}

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const studio = createStudio(ctx)
  const u = ctx.width / 1080
  const random = ctx.random
  const words = ctx.words.length ? ctx.words : silent
  const said = lineWords(lines, words)
  const start = said.map((line) => line[0].startMs / 1000 - 0.18)
  start[0] = 0
  const end = [...start.slice(1), ctx.durationMs / 1000]
  /** When the voice says a word in a line (counted from 1), a little early. */
  const cue = (line: number, word: string, share = 0.5) => {
    const found = said[line - 1].find(({ text }: Word) => text.toLowerCase().startsWith(word))
    return found ? found.startMs / 1000 - 0.1 : lerp(start[line - 1], end[line - 1], share)
  }
  const add = <T extends THREE.Object3D>(parent: THREE.Object3D, object: T, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0], scale = 1) => {
    object.position.set(...at)
    object.rotation.set(...turn)
    object.scale.setScalar(scale)
    parent.add(object)
    return object
  }
  const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const between = (a: number, b: number) => a + (b - a) * random()

  // ---- marbles: each one is a function of time
  const swarm = (scene: THREE.Object3D, marbles: Marble[]) => {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(RADIUS, 24, 18), paint('#ffffff', 0.3), marbles.length)
    mesh.name = 'loose'
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    marbles.forEach(({ color }, i) => mesh.setColorAt(i, new THREE.Color(color)))
    scene.add(mesh)
    const matrix = new THREE.Matrix4()
    const still = new THREE.Quaternion()
    const size = new THREE.Vector3()
    return (t: number) => {
      marbles.forEach(({ path }, i) => {
        const now = path(t)
        size.setScalar(now ? Math.max(1e-4, now.size) : 1e-4)
        mesh.setMatrixAt(i, matrix.compose(now ? now.at : vec(0, -50, 0), still, size))
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  const fallTime = (height: number) => Math.sqrt((2 * Math.max(0.01, height)) / GRAVITY)
  /** A small bounce after a landing: height over the ground. */
  const bounce = (s: number, height = 0.22) => {
    const length = 2 * fallTime(height)
    return s <= 0 || s >= length ? 0 : 4 * height * (s / length) * (1 - s / length)
  }
  /** From one point to the ground at another: thrown up at `lift`, then a bounce and a short roll. */
  const toss = (from: THREE.Vector3, to: THREE.Vector3, lift: number) => {
    const flight = (lift + Math.sqrt(lift * lift + 2 * GRAVITY * Math.max(0, from.y - to.y))) / GRAVITY
    return (s: number) => {
      const k = Math.min(1, s / flight)
      const roll = easeOut(clamp((s - flight) / 0.7)) * 0.12
      return vec(lerp(from.x, to.x, k * (0.88 + roll)), s < flight ? from.y + lift * s - (GRAVITY / 2) * s * s : to.y + bounce(s - flight), lerp(from.z, to.z, k * (0.88 + roll)))
    }
  }

  // ==== 1. Two systems stand, then both fail
  const hook = studio.scene()
  const fallA = add(hook, new THREE.Group(), [-3.05, 0, 0])
  const hookA = add(fallA, stack({ name: 'A', color: c.accent, random }), [1.35, 0, 0])
  const hookB = add(hook, stack({ name: 'B', random }), [1.75, 0, 0.2])
  const failA = cue(1, 'both', 0.8)
  const failB = failA + 0.28
  const topple = (t: number) => {
    const k = span(t, failA, 0.62)
    return k < 1 ? 1.5 * k ** 2.4 : 1.5 - 0.1 * Math.sin(Math.min(1, (t - failA - 0.62) / 0.3) * Math.PI)
  }
  const hookMarbles: Marble[] = []
  const boxOf = (group: THREE.Object3D, place: Vec) => vec(place[0], GLASS.base + place[1], place[2]).applyMatrix4(group.matrixWorld)
  for (const place of pile(46, GLASS, random)) {
    const leave = failA + between(0.34, 0.5)
    const to = vec(between(-5.6, -0.2), RADIUS, between(0.9, 3.4))
    let thrown: ((s: number) => THREE.Vector3) | null = null
    hookMarbles.push({
      color: moved,
      path(t) {
        if (t < leave) return { at: boxOf(hookA, place), size: 1 }
        if (!thrown) {
          // The place at the moment of leaving, whatever frame is drawn first.
          const now = fallA.rotation.z
          fallA.rotation.z = topple(leave)
          fallA.updateMatrixWorld(true)
          thrown = toss(boxOf(hookA, place), to, between(0.5, 2.5))
          fallA.rotation.z = now
          fallA.updateMatrixWorld(true)
        }
        return { at: thrown(t - leave), size: 1 }
      },
    })
  }
  pile(152, GLASS, random).forEach((place, i) => {
    const lands = failB - 0.15 + ((i - 46) / 106) * 0.75 + between(-0.06, 0.06)
    hookMarbles.push({
      color: i < 60 ? own : i < 112 ? moved : again,
      path(t) {
        const at = boxOf(hookB, place)
        const early = Math.max(0, lands - t)
        if (i >= 46 && early > 0.62) return null
        return { at: i < 46 ? at : at.setY(at.y + 14 * early), size: 1 }
      },
    })
  })
  for (let i = 0; i < 26; i++) {
    const leave = failB + 0.3 + i * 0.045
    const side = i % 3 ? 1 : -1
    const from = vec(1.75 + side * 1.1, GLASS.base + GLASS.h + 0.3, between(-0.2, 0.8))
    const thrown = toss(from, vec(1.75 + side * between(1.6, 2.5), RADIUS, between(1.2, 3.0)), between(1, 3))
    hookMarbles.push({ color: [again, moved, own][i % 3], path: (t) => (t < leave ? null : { at: thrown(t - leave), size: 1 }) })
  }
  const drawHookMarbles = swarm(hook, hookMarbles)

  // ==== 2. A name goes in, an address comes out
  const lookup = studio.scene()
  const dns = add(lookup, stack({ name: 'DNS ', load: [{ count: 56, color: own }], random }), [0, 0, -0.6])
  const nameCard = add(lookup, card([{ text: 'name', size: 0.2, color: '#ffd9cc' }, { text: 'graph.microsoft.com', size: 0.235, color: c.white }], { w: 3.1, h: 0.95, color: c.accent }), [-0.85, 3.3, 1.6], [0, 0.22, 0.07])
  const addressCard = add(lookup, card([{ text: 'address', size: 0.2, color: '#c9f5e2' }, { text: '203.0.113.7', size: 0.34, color: c.white }], { w: 3.1, h: 1.05, color: c.good }), [0.85, 0.95, 2.2], [0, -0.2, -0.05])
  const noCard = add(lookup, card([{ text: 'no address', size: 0.36, color: c.white }], { w: 3.1, h: 1.05, color: c.bad }), [0.85, 0.95, 2.2], [0, -0.2, 0.06])

  // ==== 3 and 5 to 8: one place. The region, its two stacks, and the other regions behind it
  const world = studio.scene()
  const europe = add(world, region('West Europe', { w: 8.4, d: 5 }), [0, 0, 0])
  const site = add(world, new THREE.Group(), [0, GROUND, 0])
  const lb = balancer({ reach: 1.9 })
  add(site, lb.group, [0, 6.6, -0.2])
  const a = add(site, stack({ name: 'A', color: c.accent, random }), [-1.95, 0, -0.3])
  const b = add(site, stack({ name: 'B', random }), [1.95, 0, -0.3])
  const healthy = add(site, monitor('good'), [-1.95, 0, 1.75], [0, 0.12, 0], 1.25)
  const unhealthy = add(site, monitor('bad'), [-1.95, 0, 1.75], [0, 0.12, 0], 1.25)
  const others = [-1, 1].map((side) => {
    const group = add(world, new THREE.Group(), [side * 4.3, HIGH, -9.5])
    add(group, region('other region', { w: 5.2, d: 4.4 }))
    const servers = add(group, stack({ name: 'DNS ', color: c.good, random }), [0, GROUND, -0.2])
    return { group, servers }
  })
  world.updateMatrixWorld(true)

  const stops = cue(5, 'stopped', 0.3)
  const sees = cue(5, 'health', 0.55)
  const moves = Math.max(sees + 0.4, cue(5, 'moved', 0.8))
  const gotOwn = cue(6, 'own', 0.4)
  const gotMoved = Math.max(gotOwn + 0.3, cue(6, 'moved', 0.65))
  const gotRetries = Math.max(gotMoved + 0.3, cue(6, 'retries', 0.9))
  const tooSmall = cue(7, 'capacity', 0.5)
  const fails = Math.max(tooSmall + 0.3, cue(7, 'failed', 0.85))
  const repair = cue(8, 'move', 0.2)
  const calm = cue(8, 'regions', 0.4)

  const marbles: Marble[] = []
  const IN = 0.42 // to the funnel
  const THROUGH = 0.16 // in the funnel
  const PIPE = 0.5
  const outlet = (side: 'left' | 'right') => lb.ways[side].getPointAt(1).applyMatrix4(lb.group.matrixWorld)
  /** Through the load balancer to a height above a container. `spawn` is when it enters the picture. */
  const through = (side: 'left' | 'right', spawn: number) => {
    const angle = random() * Math.PI * 2
    const lip = vec(Math.cos(angle) * 0.55, 2.3, Math.sin(angle) * 0.5).applyMatrix4(lb.group.matrixWorld)
    const sky = lip.clone().add(vec(between(-0.4, 0.4), 5, 0))
    const first = lb.ways[side].getPointAt(0).applyMatrix4(lb.group.matrixWorld)
    return (t: number): THREE.Vector3 | null => {
      const s = t - spawn
      if (s < 0) return null
      if (s < IN) return sky.clone().lerp(lip, (s / IN) ** 1.6)
      if (s < IN + THROUGH) return lip.clone().lerp(first, (s - IN) / THROUGH)
      return lb.ways[side].getPointAt(clamp((s - IN - THROUGH) / PIPE) ** 1.25).applyMatrix4(lb.group.matrixWorld)
    }
  }
  const TRIP = IN + THROUGH + PIPE
  const inBox = (group: THREE.Object3D, place: Vec) => boxOf(group, place)

  /** A request that the stack answers: it goes into the pile and is gone. */
  const answered = (side: 'left' | 'right', spawn: number, color: string) => {
    const way = through(side, spawn)
    const top = (side === 'left' ? a : b).localToWorld(vec(between(-0.8, 0.8), GLASS.base + 0.75, between(-0.4, 0.4)))
    const exit = outlet(side)
    const drop = fallTime(exit.y - top.y)
    marbles.push({
      color,
      path(t) {
        const s = t - spawn - TRIP
        if (s < 0) {
          const at = way(t)
          return at && { at, size: 1 }
        }
        const k = Math.min(1, s / drop)
        const gone = span(s, drop, 0.18)
        return gone >= 1 ? null : { at: vec(lerp(exit.x, top.x, k), exit.y - (exit.y - top.y) * k * k, lerp(exit.z, top.z, k)), size: 1 - gone }
      },
    })
  }
  for (let t = start[2] - 1.4; t < moves; t += 0.3) {
    answered('left', t, own)
    answered('right', t + 0.15, own)
  }

  // The pile of B: its own requests, then the moved ones, then the retries. The upper part leaves at the repair.
  const counts = { first: 46, own: 60, moved: 54, again: 40 }
  const total = counts.own + counts.moved + counts.again
  const keep = 56
  const home = others.map(({ servers }) => ({ servers, places: pile(50 + Math.ceil((total - keep) / 2), GLASS, random) }))
  const spread = (i: number, from: number, count: number, t0: number, t1: number) => lerp(t0, Math.max(t1, t0 + 0.8), (i - from) / count)
  pile(total, GLASS, random).forEach((place, i) => {
    const color = i < counts.own ? own : i < counts.own + counts.moved ? moved : again
    const lands =
      i < counts.first ? -10
      : i < counts.own ? spread(i, counts.first, counts.own - counts.first, start[2] + 1, moves)
      : i < counts.own + counts.moved ? spread(i, counts.own, counts.moved, moves + 1.5, gotMoved + 0.5)
      : spread(i, counts.own + counts.moved, counts.again, gotRetries, tooSmall - 0.1)
    const exit = outlet('right')
    const drop = fallTime(exit.y - (GROUND + GLASS.base + place[1]))
    const spawn = lands - drop - TRIP
    const way = through('right', spawn)
    const leaves = i < keep ? Infinity : repair + (total - i) * 0.022
    const target = i < keep ? null : home[i % 2]
    const goal = target?.places[50 + Math.floor((i - keep) / 2)]
    marbles.push({
      color,
      path(t) {
        if (t < spawn) return null
        if (t < spawn + TRIP) {
          const at = way(t)
          return at && { at, size: 1 }
        }
        const rest = inBox(b, place)
        if (t < lands) {
          const k = (t - spawn - TRIP) / drop
          return { at: vec(lerp(exit.x, rest.x, k), lerp(exit.y, rest.y, k * k), lerp(exit.z, rest.z, k)), size: 1 }
        }
        if (t < leaves || !target || !goal) return { at: rest.setY(rest.y + bounce(t - lands, 0.12)), size: 1 }
        const k = span(t, leaves, 1.25)
        const to = inBox(target.servers, goal)
        const at = rest.clone().lerp(to, easeInOut(k) * 0.4 + k * 0.6)
        return { at: at.setY(lerp(rest.y, to.y, k) + 4.6 * 4 * k * (1 - k)), size: 1 }
      },
    })
  })
  for (const { servers, places } of home) {
    for (const place of places.slice(0, 50)) marbles.push({ color: own, path: (t) => (t > repair - 0.5 ? { at: inBox(servers, place), size: 1 } : null) })
  }
  for (const place of pile(30, GLASS, random)) marbles.push({ color: own, path: () => ({ at: inBox(a, place), size: 1 }) })

  // What has no space falls over the rim.
  const spillEnd = repair + 0.3
  const spills = Math.min(90, Math.round((spillEnd - tooSmall) * 17))
  for (let i = 0; i < spills; i++) {
    const over = lerp(tooSmall - 0.2, spillEnd, i / spills)
    const side = random() < 0.42 ? -1 : 1
    const top = vec(1.95 + between(-0.6, 0.6), GROUND + GLASS.base + GLASS.h + 0.32, between(-0.5, 0.5))
    const rim = vec(1.95 + side * (GLASS.w / 2 + 0.12), top.y, between(-0.3, 0.7))
    const exit = outlet('right')
    const drop = fallTime(Math.max(0.1, exit.y - top.y))
    const spawn = over - TRIP - drop
    const way = through('right', spawn)
    const thrown = toss(rim, vec(1.95 + side * between(1.5, side > 0 ? 2.05 : 2.3), GROUND + RADIUS, between(0.9, 2.2)), between(0.4, 1.8))
    const fades = calm + between(0, 0.8)
    marbles.push({
      color: [again, moved, again, own][i % 4],
      path(t) {
        if (t < spawn) return null
        if (t < over - drop) {
          const at = way(t)
          return at && { at, size: 1 }
        }
        if (t < over) return { at: exit.clone().lerp(top, (t - over + drop) / drop), size: 1 }
        if (t < over + 0.22) return { at: top.clone().lerp(rim, (t - over) / 0.22), size: 1 }
        const size = 1 - span(t, fades, 0.35)
        return size <= 0 ? null : { at: thrown(t - over - 0.22), size }
      },
    })
  }
  // After the repair, new requests go to all regions in the normal way.
  for (let t = calm; t < ctx.durationMs / 1000; t += 0.34) {
    answered('right', t, own)
    answered('left', t + 0.17, own)
  }
  const drawMarbles = swarm(world, marbles)

  // ==== 4. Inside A: the answer is in the cache, and the stack asks upstream
  const inside = studio.scene()
  const chassis = add(inside, new THREE.Group())
  block(chassis, [6, 2.2, 3], [0, 1.1, -2.6], paint(c.accent), 0.25)
  block(chassis, [5.4, 1.1, 0.1], [0, 0.72, -1.1], paint(c.ink, 0.4), 0.08)
  const lamp = glow('#35e29a')
  chassis.userData.lamp = lamp
  for (const x of [-2.45, 2.45]) add(chassis, new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), lamp), [x, 1.72, -1.1])
  const drawer = add(inside, new THREE.Group(), [0, 0.05, 0.6])
  block(drawer, [5, 0.3, 2.7], [0, 0.15, 0], paint(c.accent), 0.1)
  for (const [w, d, x, z] of [[5, 0.2, 0, 1.3], [5, 0.2, 0, -1.3], [0.2, 2.7, -2.45, 0], [0.2, 2.7, 2.45, 0]]) block(drawer, [w, 0.6, d], [x, 0.42, z], paint(c.accent), 0.08)
  const frame = paint(c.good)
  const tiles = ['login', 'graph', 'mail'].map((name, i) => {
    const holder = add(drawer, new THREE.Group(), [(i - 1) * 1.56, 1.05, 0])
    add(holder, card([{ text: name, size: 0.27 }, { text: i === 1 ? '203.0.113.7' : `203.0.113.${i + 20}`, size: 0.17, color: c.muted }], { w: 1.4, h: 1.5 }), [0, 0, 0], [-0.22, 0, 0])
    if (i === 1) block(holder, [1.62, 1.72, 0.1], [0, -0.01, -0.08], frame, 0.15).rotation.x = -0.22
    return holder
  })
  const upstream = add(inside, new THREE.Group(), [0, 6.2, -2.4])
  block(upstream, [4.4, 1.15, 1.2], [0, 0, 0], paint(c.deep), 0.25)
  add(upstream, card([{ text: 'upstream servers', size: 0.32, color: c.white }], { w: 4, h: 0.8, color: c.deep }), [0, 0, 0.62])
  const release = add(inside, card([{ text: 'new release', size: 0.32 }], { w: 2.7, h: 0.75, color: c.warn }), [0, 2.6, -1.4], [-0.12, 0, -0.05])
  const brings = cue(4, 'release', 0.15)
  const breaks = Math.max(brings + 0.25, cue(4, 'broke', 0.25))
  const asks = cue(4, 'kept', 0.55)
  const has = cue(4, 'answers', 0.75)
  const questions: { group: THREE.Group; from: number; x: number; turn: number }[] = []
  for (let t = asks - 0.1; t < end[3]; t += 0.19) {
    const group = add(inside, card([{ text: 'graph?', size: 0.24, color: c.white }], { w: 1.2, h: 0.52, color: c.bad }))
    group.name = 'loose'
    questions.push({ group, from: t, x: Math.sin(questions.length * 2.4) * 1.9, turn: Math.sin(questions.length * 3.1) * 0.18 })
  }

  // ==== the camera
  const room = { left: 0.06, right: 0.94, top: 0.125, bottom: 0.625 }
  const standing = studio.fit([hookA, hookB], [0.05, 0.26, 1], { ...room, left: 0.12, right: 0.88 })
  fallA.rotation.z = 1.5
  hookB.rotation.set(0, -0.12, -0.15)
  const fallen = studio.fit([hookA, hookB], [0.05, 0.3, 1], room)
  fallA.rotation.z = 0
  hookB.rotation.set(0, 0, 0)
  const lookName = studio.fit([dns, nameCard, addressCard], [0, 0.24, 1], room)
  const lookInside = studio.fit([drawer, upstream], [0, 0.27, 1], room)
  // The front edge of the island, below B: it must be above the captions.
  const edge = add(world, new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.1)), [1.95, 0.05, 2.5])
  edge.visible = false
  const lookAll = studio.fit([europe, lb.group, a, b], [0, 0.2, 1], room)
  const lookB = studio.fit([b, edge], [-0.12, 0.3, 1], { ...room, left: 0.2 })
  const lookRegion = studio.fit([europe, a, b], [0, 0.3, 1], room)
  const lookRegions = studio.fit([europe, a, b, ...others.map(({ group }) => group)], [0, 0.5, 1], room)
  const closeA: Look = { from: [-1.95, GROUND + 1.9, 6.2], to: [-1.95, GROUND + 1.6, 0], fov: 34 }
  const blend = (x: Look, y: Look, k: number): Look => ({
    from: x.from.map((v, i) => lerp(v, y.from[i], k)) as Vec,
    to: x.to.map((v, i) => lerp(v, y.to[i], k)) as Vec,
    fov: lerp(x.fov, y.fov, k),
  })
  /** Nearer (under 1) or further, on the same line. */
  const nearer = (look: Look, by: number): Look => ({ ...look, from: look.from.map((v, i) => look.to[i] + (v - look.to[i]) * by) as Vec })
  const follow = (first: Look, keys: [number, number, Look][], t: number) => keys.reduce((look, [at, length, next]) => (t <= at ? look : blend(look, next, smootherstep(span(t, at, length)))), first)

  // ==== text
  const tag = el(ctx.root, `position:absolute;left:0;right:0;top:${120 * u}px;text-align:center`)
  const tagText = el(tag, `display:inline-block;font:700 ${40 * u}px/1 'Geist Mono';color:${c.ink};background:#fff;padding:${18 * u}px ${30 * u}px;border-radius:${50 * u}px;box-shadow:0 ${10 * u}px ${30 * u}px #39408a2e`)
  const tags = [
    { text: '14 December', from: cue(1, 'december', 0.4), to: end[0] },
    { text: '10:55 UTC', from: breaks, to: end[3] },
    { text: '16:00 UTC', from: calm + 0.6, to: 1e9 },
  ]
  // Below the middle, and above the part that Shorts and Reels cover with their buttons.
  const caption = el(ctx.root, `position:absolute;left:${70 * u}px;right:${70 * u}px;top:${1255 * u}px;text-align:center;font:800 ${104 * u}px/1.16 'Geist';letter-spacing:-.035em;color:${c.ink};text-wrap:balance`)
  const groups = captionGroups(words)
  const note = (text: string, color: string) => el(ctx.root, `position:absolute;left:0;top:0;white-space:nowrap;font:700 ${40 * u}px/1 'Geist';color:#fff;background:${color};padding:${14 * u}px ${22 * u}px;border-radius:${40 * u}px`, text)
  const notes = [
    { node: note('the answer is here', c.good), at: vec(0, 0.3, 2.1), from: has, to: end[3], middle: true },
    { node: note('its own', own), at: vec(0.62, GROUND + 3.5, 0.5), from: gotOwn, to: end[5] - 0.1, middle: false },
    { node: note('moved', '#d8481c'), at: vec(0.62, GROUND + 4.3, 0.5), from: gotMoved, to: end[5] - 0.1, middle: false },
    { node: note('retries', '#b87400'), at: vec(0.62, GROUND + 5.0, 0.5), from: gotRetries, to: end[5] - 0.1, middle: false },
  ]
  const islandName = europe.children[2] as THREE.Mesh
  const islandTop = (europe.children[1] as THREE.Mesh).material as THREE.MeshPhysicalMaterial
  const shake = (t: number, from: number, length: number, by: number) => (t < from || t > from + length ? 0 : Math.sin((t - from) * 46) * by * (1 - (t - from) / length))

  draw = (t) => {
    const line = Math.max(0, start.filter((at) => at <= t).length - 1)
    // Each new place starts a little too near or too far, and settles.
    const settle = (from: number, by: number) => 1 + by * (1 - easeOut(span(t, from, 0.6))) - 0.03 * span(t, from, 6)

    if (line === 0) {
      fallA.rotation.z = topple(t)
      const lean = spring(span(t, failB + 0.1, 0.8))
      hookB.rotation.set(0, -0.12 * lean, -0.13 * lean + shake(t, failB, 0.7, 0.012))
      setHealth(hookA, t > failA ? 'bad' : 'good')
      setHealth(hookB, t > failB ? 'bad' : 'good')
      hook.updateMatrixWorld(true)
      drawHookMarbles(t)
      studio.render(hook, nearer(blend(standing, fallen, smootherstep(span(t, failA - 0.15, 0.9))), 1 - 0.04 * span(t, 0, failA)))
    } else if (line === 1) {
      const [name, into, address, without, nothing] = [cue(2, 'name', 0.2), cue(2, 'into', 0.3), cue(2, 'address', 0.4), cue(2, 'without', 0.6), cue(2, 'nothing', 0.8)]
      const come = spring(span(t, name - 0.35, 0.7))
      const enter = smootherstep(span(t, into, 0.45))
      const back = spring(span(t, without, 0.7))
      nameCard.position.set(lerp(-7, -0.85, t < without ? come : back) * (1 - (t < without ? enter : 0)), 3.3 - (t < without ? enter * 1.3 : 0), lerp(1.6, -0.6, t < without ? enter : 0))
      nameCard.scale.setScalar(t < without ? 1 - 0.75 * enter : 1)
      nameCard.visible = t >= without || enter < 1
      nameCard.rotation.z = 0.07 + shake(t, nothing, 0.6, 0.05)
      const out = spring(span(t, address, 0.65))
      const drop = span(t, without, 0.55)
      addressCard.visible = t > address && drop < 1
      addressCard.position.set(0.85 * out + drop * 2.5, lerp(1.6, 0.95, out) + drop * 1.6 - drop * drop * 9, lerp(-0.4, 2.2, out) + drop * 2)
      addressCard.scale.setScalar(0.35 + 0.65 * out)
      addressCard.rotation.z = -0.05 - drop * 1.6
      const no = spring(span(t, nothing, 0.6))
      noCard.visible = t > nothing
      noCard.scale.setScalar(Math.max(0.01, no))
      setHealth(dns, t > without ? 'bad' : 'good')
      studio.render(lookup, nearer(lookName, settle(start[1], 0.35)))
    } else if (line === 3) {
      const open = spring(span(t, start[3] + 0.05, 0.9))
      const broken = t > breaks
      drawer.position.set(shake(t, breaks, 0.6, 0.09), 0.05, lerp(-2.9, 0.6, open))
      setHealth(chassis, broken ? 'bad' : 'good')
      const land = span(t, brings - 0.3, 0.32)
      const gone = smootherstep(span(t, asks - 0.35, 0.3))
      release.visible = land > 0 && gone < 1
      release.scale.setScalar(Math.max(0.01, 1 - gone))
      release.position.y = 2.62 + 6 * (1 - land * land)
      release.rotation.z = -0.05 + shake(t, brings, 0.4, 0.05)
      const mark = spring(span(t, has, 0.6))
      tiles.forEach((tile, i) => {
        tile.position.y = 1.05 + (i === 1 ? 0.22 * mark : 0)
        tile.rotation.z = shake(t, breaks + i * 0.04, 0.7, 0.07)
      })
      frame.color.set(c.white).lerp(new THREE.Color(c.good), clamp(mark))
      for (const { group, from, x, turn } of questions) {
        const k = span(t, from, 1.35)
        group.visible = k > 0 && k < 1
        group.position.set(x * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (1 - 0.35 * k), lerp(1.9, 5.9, k), lerp(0.7, -1.9, k))
        group.rotation.set(0, turn, turn * 0.8)
        group.scale.setScalar(Math.max(0.01, Math.min(1, k * 6, (1 - k) * 6)))
      }
      const hum = t > asks ? 0.02 * Math.sin(t * 34) : 0
      upstream.position.x = hum
      studio.render(inside, nearer(lookInside, settle(start[3], -0.42)))
    } else {
      // A stops for short periods, more than one time.
      const down = t > stops && t < calm && (t > moves || Math.sin((t - stops) * 9) > -0.35)
      setHealth(a, t > calm ? 'good' : down ? 'bad' : 'good')
      setHealth(b, t > calm ? 'good' : t > fails ? 'bad' : t > gotRetries - 0.2 ? 'warn' : 'good')
      a.rotation.z = shake(t, stops, 0.9, 0.012)
      const lean = spring(span(t, fails, 0.8)) * (1 - smootherstep(span(t, repair + 0.4, 1.2)))
      b.rotation.z = 0.075 * lean + shake(t, tooSmall, fails - tooSmall + 0.6, 0.008)
      lb.gate(easeOut(span(t, moves, 0.28)) * (1 - smootherstep(span(t, calm, 0.5))))
      const up = spring(span(t, sees - 0.3, 0.7)) * (1 - smootherstep(span(t, start[5] - 0.3, 0.4)))
      const sick = t > sees + 0.35
      healthy.visible = up > 0.01 && !sick
      unhealthy.visible = up > 0.01 && sick
      healthy.scale.setScalar(1.25 * Math.max(0.01, up))
      unhealthy.scale.setScalar(1.25 * Math.max(0.01, up) * (1 + 0.12 * Math.sin(Math.PI * span(t, sees + 0.35, 0.3))))
      const red = smootherstep(span(t, start[6], 0.6)) * (1 - smootherstep(span(t, calm, 1)))
      islandTop.color.set('#8fd9b6').lerp(new THREE.Color('#f7b3bf'), red)
      islandName.visible = t >= start[6] - 0.3
      others.forEach(({ group }, i) => {
        group.visible = t > repair - 0.5
        group.position.y = HIGH + 13 * (1 - easeOut(span(t, repair - 0.5 + i * 0.12, 0.7)))
      })
      world.updateMatrixWorld(true)
      drawMarbles(t)
      const first = t < start[3] + 0.5 ? nearer(lookAll, settle(start[2], 0.3)) : closeA
      const look = follow(first, t < start[3] + 0.5 ? [[start[3] - 0.6, 0.65, closeA]] : [
        [start[4] - 0.05, 0.9, lookAll],
        [start[5] - 0.25, 1.1, lookB],
        [start[6] - 0.25, 1.1, lookRegion],
        [repair - 0.35, 1.7, lookRegions],
        [calm + 1, 7, nearer(lookRegions, 0.94)],
      ], t)
      studio.render(world, look)
    }

    const label = tags.find(({ from, to }) => t >= from && t < to)
    tag.style.visibility = label ? 'visible' : 'hidden'
    if (label) {
      tagText.textContent = label.text
      tagText.style.transform = `scale(${0.7 + 0.3 * spring(span(t, label.from, 0.5))})`
    }
    for (const { node, at, from, to, middle } of notes) {
      const k = spring(span(t, from, 0.5))
      node.style.visibility = t >= from && t < to ? 'visible' : 'hidden'
      const [x, y] = studio.locate(at)
      node.style.transform = `translate(${x}px,${y}px) translate(${middle ? '-50%' : '-100%'},-50%) scale(${0.6 + 0.4 * k})`
    }
    const now = captionAt(groups, t * 1000)
    caption.replaceChildren()
    now?.group.forEach(({ text }, i) => {
      const word = document.createElement('span')
      word.textContent = text.replace(/[.,;:]$/, '')
      if (i === now.spoken) word.style.cssText = `color:#fff;background:${c.accent};border-radius:${26 * u}px;padding:0 ${24 * u}px ${8 * u}px`
      caption.append(word, ' ')
    })
    if (now) caption.style.transform = `scale(${0.93 + 0.07 * easeOut(span(t, now.group[0].startMs / 1000 - 0.06, 0.14))})`
  }
}

export const seek = (t: number) => draw(t)
