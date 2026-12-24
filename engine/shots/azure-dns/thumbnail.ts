/**
 * Thumbnail: a load balancer between two DNS clusters. The left one is dead, and its traffic floods
 * the right one. A still picture: it is the same at every time.
 */
import * as THREE from 'three'
import type { ShotContext } from '../../src/contract.ts'
import { el } from '../../src/lib/dom.ts'
import { createStage, type Stage3D } from '../../parts/stage3d.ts'

export const meta = { durationMs: 1000 }

const RED = '#ff2a2f'
const ORANGE = '#ff7a1a'
const AZURE = ['#114a8b', '#0078d4', '#3ccbf4']
// The three shapes of the Azure logo, on a 96 x 96 grid.
const LOGO = [
  'M33.338 6.544h26.038l-27.03 80.087a4.152 4.152 0 0 1-3.933 2.824H8.149a4.145 4.145 0 0 1-3.928-5.47L29.404 9.368a4.152 4.152 0 0 1 3.934-2.825z',
  'M71.175 60.261h-41.29a1.911 1.911 0 0 0-1.305 3.309l26.532 24.764a4.171 4.171 0 0 0 2.846 1.121h23.38z',
  'M66.595 9.364a4.145 4.145 0 0 0-3.928-2.82H33.648a4.146 4.146 0 0 1 3.928 2.82l25.184 74.62a4.146 4.146 0 0 1-3.928 5.472h29.02a4.146 4.146 0 0 0 3.927-5.472z',
]

let stage: Stage3D

export function setup(ctx: ShotContext) {
  stage = createStage(ctx, { floorY: -1.5 })
  const { scene, key, fog } = stage
  fog.near = 60
  fog.far = 90
  key.intensity = 1.5
  scene.environmentIntensity = 0.55

  const picture = (size: number, draw: (pen: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    draw(canvas.getContext('2d')!)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }
  const softDot = picture(256, (pen) => {
    const g = pen.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `rgba(255,255,255,${(1 - i / 12) ** 2.4})`)
    pen.fillStyle = g
    pen.fillRect(0, 0, 256, 256)
  })
  const glow = (color: string, size: number, x: number, y: number, z: number, opacity: number) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: softDot, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    )
    sprite.scale.setScalar(size)
    sprite.position.set(x, y, z)
    scene.add(sprite)
  }

  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.6),
    new THREE.MeshBasicMaterial({
      map: picture(1024, (pen) => {
        pen.scale(1024 / 96, 1024 / 96)
        LOGO.forEach((path, i) => {
          pen.fillStyle = AZURE[i]
          pen.fill(new Path2D(path))
        })
      }),
      transparent: true,
      opacity: 0.8,
      toneMapped: false,
      fog: false,
    }),
  )
  logo.position.set(0, 1.12, -5)
  scene.add(logo)
  glow(AZURE[1], 11, 0, 1.3, -5.2, 0.35)

  // Server racks: a dark box with drawers, and a row of lamps on each drawer.
  const body = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.4, metalness: 0.7 })
  const drawer = new THREE.MeshStandardMaterial({ color: 0x34343f, roughness: 0.35, metalness: 0.7 })
  const cluster = (side: number, color: string, lit: (random: number) => number) => {
    const group = new THREE.Group()
    group.position.set(side * 3.15, 0, 0)
    group.rotation.y = -side * 0.36
    const lamp = new THREE.Color()
    for (let r = 0; r < 3; r++) {
      const x = (r - 1) * 1.12
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.04, 2.9, 1), body)
      rack.position.set(x, -0.05, 0)
      rack.castShadow = rack.receiveShadow = true
      group.add(rack)
      for (let d = 0; d < 9; d++) {
        const y = 1.2 - d * 0.31
        const front = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.25, 0.06), drawer)
        front.position.set(x, y, 0.51)
        front.receiveShadow = true
        group.add(front)
        for (let k = 0; k < 6; k++) {
          const level = lit(ctx.random())
          const light = new THREE.Mesh(
            new THREE.BoxGeometry(k === 0 ? 0.2 : 0.075, 0.07, 0.02),
            new THREE.MeshBasicMaterial({ color: lamp.set(color).multiplyScalar(level).clone(), toneMapped: false }),
          )
          light.position.set(x - 0.33 + (k === 0 ? 0 : 0.12 + k * 0.105), y, 0.55)
          group.add(light)
        }
      }
    }
    scene.add(group)
  }
  cluster(-1, RED, (n) => (n < 0.3 ? 1 : 0.16))
  cluster(1, ORANGE, (n) => 0.65 + 0.35 * n)
  glow(RED, 7.5, -3.1, 0.2, -1.2, 0.75)
  glow(RED, 5, -3, 0, 1.4, 0.3)
  glow(ORANGE, 8.5, 3.1, 0.2, -1.2, 0.8)
  glow(ORANGE, 5, 2.4, 0.1, 1.4, 0.45)
  for (const [color, x] of [[RED, -2.6], [ORANGE, 2.3]] as const) {
    const light = new THREE.PointLight(color, 26, 9)
    light.position.set(x, 0.5, 2.4)
    scene.add(light)
  }

  // The load balancer.
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.3, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a5468, roughness: 0.35, metalness: 0.7 }),
  )
  hub.rotation.set(Math.PI / 2 - 0.12, Math.PI / 6, 0)
  hub.position.set(0, 0.12, 0.6)
  hub.castShadow = true
  scene.add(hub)
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 12, 64), new THREE.MeshBasicMaterial({ color: AZURE[2], toneMapped: false }))
  edge.position.set(0, 0.12, 0.8)
  edge.rotation.x = -0.12
  scene.add(edge)
  glow(AZURE[2], 1.7, 0, 0.12, 0.9, 0.3)

  // The flood: every arrow goes from the load balancer to the right cluster.
  const flow = new THREE.MeshBasicMaterial({ color: ORANGE, toneMapped: false })
  const hot = new THREE.MeshBasicMaterial({ color: '#ffb35c', toneMapped: false })
  for (let i = 0; i < 26; i++) {
    const spread = (i / 25) * 2 - 1
    const end = new THREE.Vector3(1.75 + 0.95 * ctx.random(), spread * 1.35 + 0.08, 1.15 + 0.5 * ctx.random())
    const start = new THREE.Vector3(0.38, 0.12 + spread * 0.24, 0.75)
    const middle = start.clone().lerp(end, 0.5).add(new THREE.Vector3(-0.15, spread * 0.55, 0.45 * ctx.random()))
    const curve = new THREE.QuadraticBezierCurve3(start, middle, end)
    const thick = 0.02 + 0.022 * ctx.random()
    const material = i % 4 === 0 ? hot : flow
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, thick, 8), material))
    const head = new THREE.Mesh(new THREE.ConeGeometry(thick * 3.4, thick * 8, 16), material)
    head.position.copy(end)
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(1).normalize())
    scene.add(head)
  }

  // The dead link: a few grey pieces, and a red cross.
  const dead = new THREE.MeshBasicMaterial({ color: '#8a3035', toneMapped: false })
  for (const x of [-0.62, -0.84, -1.84, -2.06]) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.05), dead)
    piece.position.set(x, 0.12, 1)
    scene.add(piece)
  }
  for (const turn of [1, -1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.08), new THREE.MeshBasicMaterial({ color: RED, toneMapped: false }))
    bar.position.set(-1.4, 0.12, 1.1)
    bar.rotation.z = (turn * Math.PI) / 4
    scene.add(bar)
  }

  // Text: one line, across the picture, over a dark base. Not in the last 5% (the length badge).
  const u = ctx.height / 1080
  el(ctx.root, `position:absolute;inset:auto 0 0 0;height:46%;background:linear-gradient(transparent, #060608f2 62%)`)
  const text = el(ctx.root, `position:absolute;left:0;right:0;bottom:${66 * u}px;text-align:center;white-space:nowrap;font:900 ${204 * u}px/1 '${ctx.theme.font.sans}';letter-spacing:-0.045em;color:#fff;text-shadow:0 ${6 * u}px ${40 * u}px #000`)
  const word = (content: string, color: string) => {
    const span = document.createElement('span')
    span.textContent = content
    span.style.color = color
    text.append(span)
  }
  word('FAILOVER ', '#ffffff')
  word('FAILED.', RED)
}

export function seek() {
  stage.pose({ position: [0, 0.75, 8.1], target: [0, -0.42, 0], fov: 34 })
  stage.render()
}
