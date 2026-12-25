/** Style C, solid: soft 3D objects in daylight. The database is a wall of drawers that must be searched; the cache is a small tray with a finger that knows where to go. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { ShotContext } from '../../src/contract.ts'
import { el } from '../../src/lib/dom.ts'
import { clamp, easeInOut, easeOut, lerp, smootherstep, span, spring } from '../../src/lib/math.ts'
import { HEX, KEY, SLOT, SLOTS, answer, at, digits, entries, left, lookup, path, stays, waited, type Entry } from './story.ts'
export { meta } from './story.ts'

const c = { back: '#dfe5f7', floor: '#dfe5f7', white: '#ffffff', ink: '#1c2145', muted: '#6b7299', accent: '#ff6a3c', good: '#18b27a', warn: '#ffb020', bad: '#f0415f', data: '#5a7dff', body: '#4a55d6', deep: '#2f37a3' }
type Vec = [number, number, number]
let draw: (t: number) => void

// The tray of the cache is at the origin. Its places are along x.
const pitch = 1.32
const bayX = (i: number) => 1.55 + (i - (SLOTS - 1) / 2) * pitch
const machineX = -5.3
const webX = -12.6
const dbX = 13

// position, then target
const camera: [number, number, [number, number, number, number, number, number, number]][] = [
  [0, 0, [webX + 2.6, 4.4, 12.5, webX, 2.9, 0, 32]],
  [0, 4.4, [webX + 1.6, 4.2, 11.9, webX, 2.8, 0, 32]],
  [4.6, 1.4, [0.2, 11, 36, 0.2, 2.2, 0, 32]],
  [6.9, 1.5, [dbX - 5, 5.4, 15.2, dbX - 1.5, 3.3, 0, 32]],
  [10.5, 1.3, [0.2, 11, 36, 0.2, 1.9, 0, 32]],
  [at.enter, 1.8, [0, 8.4, 13.2, 0, 1.35, 0.3, 36]],
  [15.6, 1.2, [-2.4, 6.0, 11.2, -1.7, 1.45, 0.3, 36]],
  [at.place, 1.2, [0.6, 6.6, 12.4, 0, 1.4, 0.2, 36]],
  [at.out - 0.1, 0.9, [6.4, 8, 20, 6.4, 2.6, 0, 36]],
  [23.2, 1.1, [0.2, 6.8, 12.6, 0, 1.4, 0.2, 36]],
  [at.old - 0.3, 1.8, [2.8, 4.6, 10.4, 0.7, 1.5, 0, 36]],
  [at.end - 0.1, 1.6, [0.2, 11, 36, 0.2, 0.9, 0, 32]],
]

export function setup(ctx: ShotContext) {
  const u = ctx.width / 1920
  ctx.root.style.background = c.back
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(ctx.scale)
  renderer.setSize(ctx.width, ctx.height)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  ctx.root.append(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(c.back)
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.62
  const sun = new THREE.DirectionalLight('#fff3e2', 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 7
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({ color: '#39408a', opacity: 0.26 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const view = new THREE.PerspectiveCamera(32, ctx.width / ctx.height, 0.1, 200)

  const paint = (color: string, roughness = 0.55) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.35, clearcoatRoughness: 0.4 })
  const mat = { white: paint(c.white), body: paint(c.body), deep: paint(c.deep), accent: paint(c.accent), good: paint(c.good), warn: paint(c.warn), pale: paint('#c3ccf2'), ink: paint(c.ink) }
  const block = (parent: THREE.Object3D, w: number, h: number, d: number, at3: Vec, material: THREE.Material, r = 0.12) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), material)
    mesh.position.set(...at3)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const group = (x = 0, y = 0, z = 0) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    scene.add(g)
    return g
  }
  /** A flat picture drawn with a 2D pen. `paintOn` draws it again when the text changes. */
  const picture = (parent: THREE.Object3D, w: number, h: number, at3: Vec, paintOn: (pen: CanvasRenderingContext2D, W: number, H: number) => void, density = 150) => {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * density)
    canvas.height = Math.round(h * density)
    const pen = canvas.getContext('2d')!
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }))
    mesh.position.set(...at3)
    parent.add(mesh)
    let state = ''
    const update = (key: string) => {
      if (key === state) return
      state = key
      pen.setTransform(1, 0, 0, 1, 0, 0)
      pen.clearRect(0, 0, canvas.width, canvas.height)
      pen.scale(density, density)
      paintOn(pen, w, h)
      texture.needsUpdate = true
    }
    return { mesh, update }
  }
  const write = (pen: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, { font = 'Geist Mono', weight = 600, align = 'left' as CanvasTextAlign } = {}) => {
    // Small font sizes are rounded, so the text is drawn large and made smaller.
    pen.save()
    pen.translate(x, y)
    pen.scale(size / 100, size / 100)
    pen.font = `${weight} 100px '${font}'`
    pen.fillStyle = color
    pen.textAlign = align
    pen.textBaseline = 'middle'
    pen.fillText(text, 0, 0)
    pen.restore()
  }
  const round = (pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) => {
    pen.fillStyle = color
    pen.beginPath()
    pen.roundRect(x, y, w, h, r)
    pen.fill()
  }

  // ---- the browser: a thick white slab with a page on it
  const web = group(webX)
  block(web, 6.6, 5.4, 0.55, [0, 2.95, 0], mat.white, 0.28)
  block(web, 2.4, 0.26, 1.7, [0, 0.13, 0.1], mat.pale)
  const loads = [0.2, 1.6, 2.9, at.back + 0.2, at.fast + 0.2, 37.7, 38.7, 39.7]
  const asked = [0.6, ...at.asks]
  const pageAt = { stage: 0, lines: 0 }
  const page = picture(web, 6.2, 5.0, [0, 2.95, 0.285], (pen) => {
    round(pen, 0, 0, 6.2, 0.5, 0.12, '#e9edfb')
    ;['#ff5f57', '#febc2e', '#28c840'].forEach((color, i) => round(pen, 0.18 + i * 0.25, 0.17, 0.16, 0.16, 0.08, color))
    round(pen, 1.2, 0.1, 4.8, 0.3, 0.15, '#fff')
    write(pen, 'myshop.com/home', 1.38, 0.26, 0.17, c.muted)
    const parts: [number, number, number, number, string][] = [[0.2, 0.7, 5.8, 1.25, c.accent], [0.2, 2.15, 3.6, 0.17, c.ink], [0.2, 2.42, 2.5, 0.13, c.muted], [0.2, 2.72, 1.8, 0.8, c.data], [2.2, 2.72, 1.8, 0.8, c.good], [4.2, 2.72, 1.8, 0.8, c.warn]]
    parts.forEach(([x, y, w, h, color], i) => round(pen, x, y, w, h, 0.1, i < pageAt.stage ? color : '#e6eaf8'))
    if (pageAt.stage) {
      write(pen, 'Winter sale', 0.5, 1.15, 0.42, '#fff', { font: 'Geist' })
      round(pen, 0.5, 1.48, 1.2, 0.27, 0.13, '#fff')
    }
    for (let i = 0; i < pageAt.lines; i++) {
      write(pen, 'GET page:home', 0.2, 3.8 + i * 0.32, 0.2, c.ink)
      write(pen, i ? 'same again' : 'first', 6.0, 3.8 + i * 0.32, 0.2, i ? c.accent : c.muted, { align: 'right' })
    }
  }, 170)

  // ---- the database: a wall of drawers, and a head that looks in one after the other
  const db = group(dbX)
  const [columns, lines] = [10, 9]
  const drawer = { w: 0.74, h: 0.6 }
  block(db, columns * drawer.w + 0.5, lines * drawer.h + 0.5, 2, [0, 3.2, -0.6], mat.body, 0.25)
  block(db, columns * drawer.w + 0.9, 0.3, 2.5, [0, 0.15, -0.6], mat.deep)
  const cells = columns * lines
  const place3 = (i: number): [number, number] => {
    const r = Math.floor(i / columns)
    const col = r % 2 ? columns - 1 - (i % columns) : i % columns
    return [(col - (columns - 1) / 2) * drawer.w, 3.2 + ((lines - 1) / 2 - r) * drawer.h]
  }
  const fronts = new THREE.InstancedMesh(new RoundedBoxGeometry(drawer.w - 0.09, drawer.h - 0.09, 0.3, 3, 0.06), paint('#ffffff', 0.5), cells)
  const knobs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), mat.deep, cells)
  fronts.castShadow = fronts.receiveShadow = knobs.castShadow = true
  db.add(fronts, knobs)
  const FOUND = 73
  const head = new THREE.Group()
  db.add(head)
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.085, 14, 48), mat.accent)
  eye.castShadow = true
  const grip = block(head, 0.16, 0.85, 0.16, [0.62, -0.72, 0], mat.accent, 0.08)
  grip.rotation.z = 0.71
  head.add(eye)

  // ---- the cache: a tray with a hash machine, a rail and eight places
  const cache = group()
  const trayMat = mat.body
  block(cache, 14.4, 0.4, 5, [0, 0.2, 0.1], trayMat, 0.18)
  for (const [w, d, x, z] of [[14.4, 0.28, 0, -2.27], [14.4, 0.28, 0, 2.47], [0.28, 5, -7.06, 0.1], [0.28, 5, 7.06, 0.1]]) block(cache, w, 0.95, d, [x, 0.48, z], trayMat, 0.13)
  const lid = new THREE.Group()
  cache.add(lid)
  block(lid, 14.4, 0.3, 5, [0, 0, 2.5], mat.accent, 0.14)
  const lidName = picture(lid, 5, 1.3, [0, 0.16, 2.6], (pen, w, h) => write(pen, 'cache', w / 2, h / 2, 1.2, '#fff', { font: 'Geist', weight: 700, align: 'center' }))
  lidName.mesh.rotation.x = -Math.PI / 2
  lidName.update('x')
  const rail = block(cache, SLOTS * pitch, 0.07, 0.16, [bayX(3.5), 0.43, 1.62], mat.pale, 0.03)
  rail.castShadow = false

  const tile = (entry: Entry, i: number) => {
    const g = new THREE.Group()
    g.position.set(bayX(i), 0.42, -0.62)
    cache.add(g)
    const card = new THREE.Group()
    card.rotation.x = -0.32
    g.add(card)
    block(card, 1.14, 1.42, 0.2, [0, 0.74, 0], mat.white, 0.09)
    const face = picture(card, 1.06, 1.34, [0, 0.74, 0.105], (pen, w) => {
      write(pen, entry.key, w / 2, 0.22, entry.key.length > 7 ? 0.165 : 0.2, c.ink, { align: 'center', weight: 700 })
      const [head2, tail] = entry.value.startsWith('<') ? ['<html>', '48 KB'] : entry.value.startsWith('{') ? ['name', entry.value.slice(8, -2)] : [entry.value.split(' ')[1], entry.value.split(' ')[2]]
      write(pen, head2, w / 2, 0.55, 0.15, c.muted, { align: 'center' })
      write(pen, tail, w / 2, 0.76, 0.19, c.ink, { align: 'center' })
      const rest = Number(face.state)
      round(pen, 0.09, 1.1, w - 0.18, 0.13, 0.065, '#e2e6f6')
      round(pen, 0.09, 1.1, Math.max(0.13, (w - 0.18) * rest), 0.13, 0.065, rest < 0.25 ? c.bad : rest < 0.5 ? c.warn : c.good)
    }, 330) as ReturnType<typeof picture> & { state: number }
    return { g, card, face, entry, i }
  }
  const tiles = entries.flatMap((entry, i) => (entry ? [tile(entry, i)] : []))
  const fresh = tile(answer, SLOT)
  const pads = Array.from({ length: SLOTS }, (_, i) => {
    const material = new THREE.MeshStandardMaterial({ color: c.deep, roughness: 0.7 })
    const pad = block(cache, pitch - 0.12, 0.08, 1.5, [bayX(i), 0.42, -0.72], material, 0.04)
    pad.castShadow = false
    const name = picture(cache, 0.7, 0.7, [bayX(i), 0.47, 0.6], (pen, w) => write(pen, String(i), w / 2, w / 2, 0.6, '#fff', { align: 'center', weight: 700 }), 220)
    name.mesh.rotation.x = -Math.PI / 2
    name.update('x')
    return material
  })
  const finger = new THREE.Group()
  cache.add(finger)
  const tipMat = paint(c.accent)
  block(finger, 0.62, 0.26, 0.5, [0, 0.58, 1.62], tipMat, 0.1)
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 32), tipMat)
  cone.rotation.x = -Math.PI / 2
  cone.position.set(0, 0.6, 1.2)
  cone.castShadow = true
  finger.add(cone)

  const machine = new THREE.Group()
  machine.position.set(machineX, 0.4, -0.3)
  cache.add(machine)
  block(machine, 2.7, 1.75, 1.7, [0, 0.88, -0.2], mat.warn, 0.22)
  block(machine, 2.3, 1.12, 0.12, [0, 0.95, 0.66], mat.ink, 0.1)
  block(machine, 1.7, 0.12, 0.5, [0, 1.76, -0.2], mat.ink, 0.05)
  let shown = ''
  const screen = picture(machine, 2.2, 1.04, [0, 0.95, 0.73], (pen, w) => {
    write(pen, 'HASH', 0.14, 0.18, 0.14, c.warn)
    write(pen, shown || '········', w / 2, 0.47, 0.37, shown ? '#fff' : '#6b7299', { align: 'center' })
    if (shown === HEX) write(pen, `÷ ${SLOTS}, remainder ${SLOT}`, w / 2, 0.84, 0.17, '#ff9a78', { align: 'center' })
  }, 330)
  const keyTablet = new THREE.Group()
  scene.add(keyTablet)
  block(keyTablet, 1.6, 0.56, 0.2, [0, 0, 0], mat.accent, 0.12)
  picture(keyTablet, 1.5, 0.5, [0, 0, 0.105], (pen, w, h) => write(pen, KEY, w / 2, h / 2, 0.24, '#fff', { align: 'center', weight: 700 }), 330).update('x')

  // ---- messages in the overview
  const message = (text: string, material: THREE.Material) => {
    const g = new THREE.Group()
    scene.add(g)
    block(g, 3.5, 1.05, 0.42, [0, 0, 0], material, 0.28)
    picture(g, 3.4, 0.95, [0, 0, 0.215], (pen, w, h) => write(pen, text, w / 2, h / 2, 0.46, '#fff', { align: 'center', weight: 700 }), 170).update('x')
    return g
  }
  const ask = message(KEY, mat.accent)
  const reply = message('<html> 48 KB', mat.good)
  const track = new THREE.Group()
  scene.add(track)
  const dots = Array.from({ length: 34 }, (_, i) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20), mat.pale)
    mesh.position.set(lerp(webX + 3.8, dbX - 4.6, i / 33), 0.03, 0.5)
    track.add(mesh)
    return mesh
  })

  // ---- words on top of the picture, tied to places in the scene
  const words = (text: string, px: number, color: string, extra = '') => el(ctx.root, `position:absolute;left:0;top:0;white-space:nowrap;font:650 ${px * u}px/1 'Geist';letter-spacing:-.03em;color:${color};${extra}`, text)
  const pill = (color: string) => `color:#fff;background:${color};padding:${14 * u}px ${30 * u}px ${16 * u}px;border-radius:${60 * u}px;box-shadow:0 ${14 * u}px ${36 * u}px ${color}66;`
  const over = {
    without: words('Without a cache', 84, c.ink),
    inside: words('Inside the cache', 74, c.ink),
    note: words(`${SLOTS} places, all in memory`, 34, c.muted, 'letter-spacing:0;font-weight:500;'),
    clock: words('0 ms', 120, c.ink, 'font-variant-numeric:tabular-nums;'),
    miss: words('Miss', 64, '#fff', pill(c.bad)),
    hit: words('Hit', 64, '#fff', pill(c.good)),
    fast: words('5 ms', 170, c.good),
    timer: words('Every copy has a timer.', 74, c.ink),
    gone: words('At zero, the copy goes.', 40, c.muted, 'letter-spacing:-.01em;font-weight:500;'),
    looks: words('It knows where to look.', 84, c.ink),
    a: words('Browser', 36, c.ink),
    b: words('Cache', 36, c.ink),
    d: words('Database', 36, c.ink),
  }
  const onScreen = (x: number, y: number, z: number) => {
    const p = new THREE.Vector3(x, y, z).project(view)
    return [((p.x + 1) / 2) * 1920, ((1 - p.y) / 2) * 1080]
  }
  const put = (node: HTMLElement, opacity: number, x: number, y: number, { scale = 1, anchor = '-50%,-50%' } = {}) => {
    node.style.opacity = String(opacity)
    node.style.visibility = opacity <= 0 ? 'hidden' : 'visible'
    node.style.transform = `translate(${x * u}px,${y * u}px) translate(${anchor}) scale(${scale})`
  }
  const bars = [
    { name: 'Look in the cache', value: '5 ms', width: 31, colour: c.good, start: at.look },
    { name: 'Search the disk', value: '200 ms', width: 1240, colour: c.warn, start: at.never },
  ].map((b, i) => {
    const row = el(ctx.root, `position:absolute;left:${120 * u}px;top:${(908 + i * 66) * u}px;height:${48 * u}px;width:${1700 * u}px`)
    el(row, `position:absolute;font:600 ${28 * u}px/${48 * u}px 'Geist';color:${c.ink}`, b.name)
    const fill = el(row, `position:absolute;left:${270 * u}px;top:${4 * u}px;height:${40 * u}px;border-radius:${12 * u}px;background:${b.colour}`)
    const value = el(row, `position:absolute;left:0;top:0;font:650 ${32 * u}px/${48 * u}px 'Geist';color:${c.ink}`, b.value)
    return { ...b, row, fill, value }
  })

  const matrix = new THREE.Matrix4()
  const colour = new THREE.Color()
  const base = new THREE.Color('#f4f6ff')

  draw = (t) => {
    const [px, py, pz, tx, ty, tz, fov] = path(camera, t)
    view.position.set(px, py, pz)
    view.fov = fov
    view.lookAt(tx, ty, tz)
    view.updateProjectionMatrix()
    view.updateMatrixWorld()
    // The shadow map covers what the camera sees: small near an object, large in the overview.
    const reach = Math.hypot(px - tx, py - ty, pz - tz) * 0.72
    sun.position.set(tx - 12, 24, 14)
    sun.target.position.set(tx, 0, 0)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 70 })
    sun.shadow.camera.updateProjectionMatrix()

    const waiting = t > at.leave && t < at.back + 0.2
    const since = t - (loads.filter((x) => x <= t).pop() ?? 0)
    pageAt.stage = waiting ? 0 : Math.min(6, Math.floor(since / 0.08))
    pageAt.lines = asked.filter((x) => x <= t).length
    page.update(`${pageAt.stage}/${pageAt.lines}`)

    // The search opens a drawer, looks, closes it, and goes to the next one.
    const going = span(t, at.search - 0.7, at.found - at.search + 0.7)
    const where = easeInOut(going) * 0.25 * FOUND + going * 0.75 * FOUND
    const inView = smootherstep(span(t, at.search - 1, 0.4)) * (1 - smootherstep(span(t, at.back - 0.3, 0.5)))
    for (let i = 0; i < cells; i++) {
      const [x, y] = place3(i)
      const near = clamp(1 - Math.abs(i - where) / 1.6) * (going > 0 ? 1 : 0)
      const open = i === FOUND ? Math.max(near * 0.7, smootherstep(span(t, at.found - 0.1, 0.3))) : near * 0.7 * (1 - span(t, at.found, 0.2))
      fronts.setMatrixAt(i, matrix.makeTranslation(x, y, 0.42 + open * 0.75))
      knobs.setMatrixAt(i, matrix.makeTranslation(x, y, 0.6 + open * 0.75))
      const seen = going > 0 && i < where && t < at.end ? 1 : 0
      fronts.setColorAt(i, i === FOUND && t > at.found ? colour.set(c.good) : seen ? colour.set('#ffd9a0') : colour.copy(base))
    }
    fronts.instanceMatrix.needsUpdate = knobs.instanceMatrix.needsUpdate = fronts.instanceColor!.needsUpdate = true
    const [hx0, hy0] = place3(Math.floor(where))
    const [hx1, hy1] = place3(Math.min(cells - 1, Math.floor(where) + 1))
    const part = where % 1
    head.position.set(lerp(hx0, hx1, part), lerp(hy0, hy1, part), 1.9)
    head.visible = inView > 0.01
    head.scale.setScalar(Math.max(0.001, inView))

    // The tray comes down, opens, and closes at the end.
    const arrive = spring(span(t, at.cache - 0.2, 0.8))
    cache.visible = t > at.cache - 0.2
    cache.position.y = (1 - arrive) * 7
    const lift = smootherstep(span(t, at.enter + 0.1, 1.2))
    const away = smootherstep(span(t, at.enter + 0.75, 1.1))
    lid.position.set(0, 1.08 + away * 15, -2.4 - away * 6)
    lid.rotation.x = -lift * 1.95
    lid.visible = away < 1
    // What is inside stands up as the lid opens.
    const stand = (delay: number) => 0.3 + 0.7 * spring(span(t, at.enter + 0.35 + delay, 0.7))
    dots.forEach((mesh) => (mesh.visible = Math.abs(mesh.position.x) > 7.6 || t < at.cache))
    track.visible = t > 4.4

    const l = lookup(t)
    // The key comes over the wall of the tray and drops into the machine.
    const fall = l.number > 0 ? smootherstep(span(l.number, 0, 0.35)) : 0
    keyTablet.visible = l.key > 0 && fall < 1
    const kx = lerp(-13, machineX, l.key)
    keyTablet.position.set(kx, lerp(2.9 + 1.1 * Math.sin(l.key * Math.PI), 1.75, fall), -0.5 + 0.5 * (1 - fall))
    keyTablet.rotation.set(-0.25 * (1 - fall), 0, (1 - l.key) * 0.5)
    machine.scale.set(1 + 0.04 * Math.sin(l.number * Math.PI) * Math.sin(t * 40), (1 - 0.05 * Math.sin(l.number * Math.PI)) * stand(0), 1)
    for (const { g, i } of tiles) g.scale.y = stand(0.06 * i)
    shown = l.number > 0.2 && l.visible > 0 ? digits((l.number - 0.2) / 0.8) : ''
    screen.update(shown)

    const home = machineX + 1.75
    finger.position.x = lerp(home, bayX(SLOT), l.place * l.visible)
    const state = l.result > 0 && l.visible > 0 ? (l.second ? c.good : c.bad) : c.accent
    tipMat.color.set(state)
    pads.forEach((material, i) => {
      const on = i === SLOT ? smootherstep(span(l.place, 0.8, 0.2)) * l.visible : 0
      material.color.set(c.deep).lerp(colour.set(state), on)
      material.emissive.set(state).multiplyScalar(on * 0.35)
    })
    for (const item of [...tiles, fresh]) {
      const rest = left(item.entry, t)
      item.face.state = Math.round(rest * 60) / 60
      item.face.update(String(item.face.state))
    }
    // The copy drops into its place; later it jumps out of the tray.
    const drop = span(t, at.copy, 0.7)
    const out = span(t, at.thrown, 0.75)
    const hop = l.second && l.result > 0 ? Math.sin(Math.PI * span(t, at.hit, 0.5)) * 0.35 : 0
    fresh.g.visible = stays(t)
    fresh.g.position.set(bayX(SLOT) + out * 1.6, 0.42 + (1 - spring(drop)) * 5 + hop + out * 4.2 - out * out * 6.6, -0.62 + out * 6.4)
    fresh.g.rotation.set(out * 3.2, 0, out * -1.1)
    fresh.g.scale.setScalar(1 - 0.5 * out)

    const travel = (node: THREE.Object3D, trips: [number, number, number, number][], z: number) => {
      const trip = trips.find(([start, length]) => t >= start && t <= start + length)
      node.visible = !!trip
      if (!trip) return
      const k = span(t, trip[0], trip[1])
      node.position.set(lerp(trip[2], trip[3], easeInOut(k)), 1.7 + 1.9 * Math.sin(k * Math.PI), z)
      node.scale.setScalar(Math.max(0.01, Math.min(1, k * 7, (1 - k) * 7)))
      node.rotation.z = lerp(0.12, -0.12, k) * Math.sign(trip[3] - trip[2])
    }
    const quick: [number, number, number, number][] = [37.2, 38.2, 39.2].map((x) => [x, 0.45, webX + 3.5, -6])
    travel(ask, [[at.leave - 0.2, 1.3, webX + 3.5, dbX - 4.5], [21.9, 0.75, 6.5, dbX - 4.4], ...quick], 0.6)
    travel(reply, [[at.back - 0.2, 0.9, dbX - 4.5, webX + 3.5], [at.answer + 0.1, 0.85, dbX - 4.4, 5], ...quick.map(([x]): [number, number, number, number] => [x + 0.47, 0.45, -6, webX + 3.5])], 1.4)
    // The answer of the hit leaves behind the tiles, so that nothing covers them.
    const leave = span(t, at.fast - 0.1, 0.8)
    if (leave > 0 && leave < 1) {
      reply.visible = true
      reply.position.set(lerp(bayX(SLOT), -13, easeInOut(leave)), 1.6 + 0.5 * Math.sin(leave * Math.PI), -3.4)
      reply.scale.setScalar(Math.min(0.8, leave * 7))
      reply.rotation.z = 0.05
    }
    renderer.render(scene, view)

    const show = (a: number, b: number, long = 0.45) => easeOut(span(t, a, long)) * (1 - span(t, b, 0.3))
    put(over.without, show(5.2, 7.0), 960, 120)
    put(over.looks, show(at.look - 0.1, 99), 960, 120)
    const near = Math.max(1 - span(t, at.out, 0.3), span(t, 23.9, 0.3))
    put(over.inside, near * show(at.enter + 1.0, at.old), 110, 110, { anchor: '0,0' })
    put(over.note, near * show(at.memory - 0.3, at.old), 112, 200, { anchor: '0,0' })
    put(over.timer, show(at.old + 0.2, at.end), 110, 110, { anchor: '0,0' })
    put(over.gone, show(at.timer, at.end), 112, 204, { anchor: '0,0' })
    over.clock.textContent = `${waited(t)} ms`
    over.clock.style.color = t > at.found ? c.accent : c.ink
    put(over.clock, show(at.search - 0.3, at.back), 300, 430)
    const [mx, my] = onScreen(bayX(SLOT), 2.55, -0.9)
    put(over.miss, l.second ? 0 : clamp(l.result * 4) * l.visible, mx, my, { scale: 0.7 + 0.3 * spring(l.result) })
    put(over.hit, l.second ? clamp(l.result * 4) * l.visible : 0, mx, my - 40, { scale: 0.7 + 0.3 * spring(l.result) })
    const f = span(t, at.fast, 0.6)
    put(over.fast, clamp(f * 3) * (1 - span(t, at.old, 0.3)), 1520, 215, { scale: 0.75 + 0.25 * spring(f) })
    const wide = Math.max(show(4.9, 7.0), show(at.cache, at.enter + 0.1, 0.3), show(at.end + 1.1, 99))
    for (const [node, x] of [[over.a, webX], [over.d, dbX]] as const) put(node, wide, onScreen(x, 0, 3.4)[0], onScreen(x, 0, 3.4)[1])
    put(over.b, t > at.cache ? wide : 0, onScreen(0, 0, 4.4)[0], onScreen(0, 0, 4.4)[1])
    for (const b of bars) {
      b.row.style.opacity = String(easeOut(span(t, b.start, 0.3)))
      const width = b.width * easeOut(span(t, b.start + 0.1, b.width > 100 ? 1.5 : 0.2))
      b.fill.style.width = `${width * u}px`
      b.value.style.transform = `translateX(${(270 + width + 18) * u}px)`
    }
  }
}

export const seek = (t: number) => draw(t)
