/**
 * Parts for stories about traffic, in the solid style. A request is a marble. A server stack has a
 * glass container on top: how full it is shows how much of its capacity is in use.
 */
import * as THREE from 'three'
import { block, glow, paint, palette as c, picture, write, type Vec } from './solid.ts'

export type Health = 'good' | 'warn' | 'bad' | 'off'
const lamp: Record<Health, string> = { good: '#35e29a', warn: c.warn, bad: '#ff4d6d', off: '#565c85' }
export const GLASS = { w: 2.5, h: 2.1, d: 1.7, base: 2.98 }
const R = 0.19

const glass = () => new THREE.MeshPhysicalMaterial({ color: '#eaf0ff', roughness: 0.35, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide })

/** Marbles of one colour. */
export function marbles(places: Vec[], color: string, radius = R) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 24, 18), paint(color, 0.3), Math.max(1, places.length))
  mesh.count = places.length
  places.forEach((at, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...at)))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  return mesh
}

/** Resting places in a container, from the floor up. Rows are moved by half a marble, as in a real pile. */
export function pile(count: number, { w, d }: { w: number; d: number }, random: () => number): Vec[] {
  const places: Vec[] = []
  const step = R * 2.03
  for (let layer = 0; places.length < count; layer++) {
    const shift = layer % 2 ? step / 2 : 0
    const level: Vec[] = []
    for (let x = -w / 2 + R + 0.06 + shift; x <= w / 2 - R - 0.05; x += step) {
      for (let z = -d / 2 + R + 0.06 + shift; z <= d / 2 - R - 0.05; z += step) {
        level.push([x + (random() - 0.5) * 0.03, R + layer * step * 0.8 + (random() - 0.5) * 0.05, z + (random() - 0.5) * 0.03])
      }
    }
    // The top layer is not complete: its marbles lie in random places.
    if (places.length + level.length > count) level.sort((a, b) => ((a[0] * 7919.7 + a[2] * 104.3) % 1) - ((b[0] * 7919.7 + b[2] * 104.3) % 1))
    places.push(...level.slice(0, count - places.length))
  }
  return places
}

export interface StackOptions {
  name: string
  color?: string
  health?: Health
  /** Groups of marbles in the container, from the bottom up. */
  load?: { count: number; color: string }[]
  random: () => number
}

/** Changes the lamps of a stack or a server. */
export function setHealth(object: THREE.Object3D, health: Health) {
  ;(object.userData.lamp as THREE.MeshBasicMaterial).color.set(lamp[health])
}

/** Three servers on top of each other, with the container for their requests. */
export function stack({ name, color = c.body, health = 'good', load = [], random }: StackOptions) {
  const group = new THREE.Group()
  const shell = paint(health === 'off' ? '#8f97c4' : color)
  const dark = paint(c.ink, 0.4)
  const lamps = glow(lamp[health])
  group.userData.lamp = lamps
  block(group, [2.95, 0.22, 2.3], [0, 0.11, 0], paint(c.deep), 0.1)
  for (let i = 0; i < 3; i++) {
    const y = 0.66 + i * 0.89
    block(group, [2.7, 0.82, 2.05], [0, y, 0], shell, 0.14)
    block(group, [2.3, 0.5, 0.08], [0, y, 1.02], dark, 0.06)
    for (let n = 0; n < 7; n++) block(group, [0.07, 0.28, 0.05], [0.05 + n * 0.15, y, 1.07], paint('#4a5080'), 0.02).castShadow = false
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), lamps)
    light.position.set(-0.93, y, 1.07)
    group.add(light)
    picture(group, [0.75, 0.3], [-0.48, y, 1.075], (pen, w, h) => write(pen, `${name}${i + 1}`, w / 2, h / 2, name.length > 1 ? 0.19 : 0.24, '#aeb6e4'))
  }
  const box = new THREE.Group()
  box.position.y = GLASS.base
  group.add(box)
  const { w, h, d } = GLASS
  const pane = glass()
  for (const [pw, pd, x, z] of [[w, 0.05, 0, d / 2], [w, 0.05, 0, -d / 2], [0.05, d, -w / 2, 0], [0.05, d, w / 2, 0]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(pw, h, pd), pane)
    wall.position.set(x, h / 2, z)
    box.add(wall)
  }
  const rim = paint(c.white)
  for (const [pw, pd, x, z] of [[w + 0.16, 0.1, 0, d / 2], [w + 0.16, 0.1, 0, -d / 2], [0.1, d, -w / 2, 0], [0.1, d, w / 2, 0]]) block(box, [pw, 0.1, pd], [x, h, z], rim, 0.045)
  const total = load.reduce((sum, part) => sum + part.count, 0)
  const places = pile(total, GLASS, random)
  let from = 0
  for (const part of load) {
    box.add(marbles(places.slice(from, from + part.count), part.color))
    from += part.count
  }
  return group
}

/** The load balancer: a funnel with a pipe to each side. `gate(1)` closes the left pipe. */
export function balancer({ reach = 2.5, drop = 1.9 } = {}) {
  const group = new THREE.Group()
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 0.36, 1.15, 48, 1, true), Object.assign(paint(c.warn), { side: THREE.DoubleSide }))
  funnel.position.y = 1.95
  funnel.castShadow = funnel.receiveShadow = true
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.075, 14, 64), paint(c.warn))
  lip.rotation.x = Math.PI / 2
  lip.position.y = 2.52
  lip.castShadow = true
  group.add(funnel, lip)
  block(group, [2.5, 0.95, 1.1], [0, 0.95, 0], paint(c.warn), 0.2)
  picture(group, [2.4, 0.8], [0, 0.95, 0.56], (pen, w) => {
    write(pen, 'LOAD', w / 2, 0.24, 0.31, c.ink, { font: 'Geist', weight: 800 })
    write(pen, 'BALANCER', w / 2, 0.56, 0.31, c.ink, { font: 'Geist', weight: 800 })
  })
  const ways: Record<'left' | 'right', THREE.Curve<THREE.Vector3>> = { left: way(-1), right: way(1) }
  function way(side: number) {
    return new THREE.CatmullRomCurve3([[0.5 * side, 0.5, 0], [0.62 * side, 0.05, 0], [reach * 0.72 * side, -drop * 0.3, 0], [reach * side, -drop * 0.6, 0], [reach * side, -drop, 0]].map((p) => new THREE.Vector3(...(p as Vec))))
  }
  const left = paint(c.good)
  for (const [side, curve] of [[-1, ways.left], [1, ways.right]] as const) {
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.3, 24), Object.assign(glass(), { opacity: 0.22 }))
    group.add(pipe)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.06, 12, 40), side < 0 ? left : paint(c.good))
    ring.position.copy(curve.getPoint(0.1))
    ring.rotation.set(Math.PI / 2, 0.35 * side, 0)
    ring.castShadow = true
    group.add(ring)
  }
  const place = ways.left.getPoint(0.1)
  const stop = block(group, [0.78, 0.1, 0.78], place.toArray() as Vec, paint(c.bad), 0.04)
  stop.rotation.z = -0.35
  const gate = (closed: number) => {
    stop.visible = closed > 0
    stop.position.set(place.x - (1 - closed) * 1.4, place.y + (1 - closed) * 0.5, place.z)
    left.color.set(c.good).lerp(new THREE.Color(c.bad), closed)
  }
  gate(0)
  return { group, ways, gate }
}

/** The health check: a small screen with the heartbeat of a stack, on a pole. */
export function monitor(health: Health) {
  const group = new THREE.Group()
  block(group, [0.9, 0.14, 0.7], [0, 0.07, 0], paint(c.pale), 0.06)
  block(group, [0.14, 0.9, 0.14], [0, 0.5, 0], paint(c.pale), 0.06)
  block(group, [2.1, 1.35, 0.3], [0, 1.5, 0], paint(c.white), 0.16)
  block(group, [1.86, 1.1, 0.05], [0, 1.5, 0.15], paint(c.ink, 0.35), 0.08)
  const color = lamp[health]
  picture(group, [1.8, 1.05], [0, 1.5, 0.185], (pen, w) => {
    write(pen, 'HEALTH CHECK', w / 2, 0.17, 0.15, '#aeb6e4')
    pen.strokeStyle = color
    pen.lineWidth = 0.055
    pen.lineJoin = pen.lineCap = 'round'
    pen.beginPath()
    const beat: [number, number][] = health === 'bad' ? [[0.12, 0.52], [0.35, 0.52], [0.43, 0.36], [0.53, 0.68], [0.6, 0.52], [1.68, 0.52]] : [[0.12, 0.52], [0.4, 0.52], [0.5, 0.32], [0.62, 0.72], [0.7, 0.52], [1.05, 0.52], [1.15, 0.32], [1.27, 0.72], [1.35, 0.52], [1.68, 0.52]]
    beat.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
    pen.stroke()
    write(pen, health === 'bad' ? 'UNHEALTHY' : 'HEALTHY', w / 2, 0.88, 0.17, color)
  })
  return group
}

/** A card with text, thick enough to hold. */
export function card(lines: { text: string; size?: number; color?: string }[], { w = 2.6, h = 1.1, color = c.white } = {}) {
  const group = new THREE.Group()
  block(group, [w, h, 0.18], [0, 0, 0], paint(color), 0.13)
  picture(group, [w - 0.1, h - 0.06], [0, 0, 0.095], (pen, pw, ph) => {
    const total = lines.reduce((sum, line) => sum + (line.size ?? 0.26) * 1.35, 0)
    let y = (ph - total) / 2
    for (const { text, size = 0.26, color: ink = c.ink } of lines) {
      write(pen, text, pw / 2, y + (size * 1.35) / 2, size, ink)
      y += size * 1.35
    }
  })
  return group
}

/** A region: an island with its name on the front edge. */
export function region(name: string, { w = 4.4, d = 3.4, color = '#8fd9b6' } = {}) {
  const group = new THREE.Group()
  block(group, [w, 0.5, d], [0, 0.25, 0], paint(c.white), 0.2)
  block(group, [w - 0.16, 0.18, d - 0.16], [0, 0.53, 0], paint(color), 0.09)
  picture(group, [w - 0.4, 0.42], [0, 0.24, d / 2 + 0.006], (pen, pw, ph) => write(pen, name, pw / 2, ph / 2, 0.34, c.ink, { font: 'Geist' }))
  return group
}
