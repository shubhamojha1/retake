/** Style A, night lab: glass and light on black, with small technical detail. */
import type { ShotContext } from '../../src/contract.ts'
import { el } from '../../src/lib/dom.ts'
import { flat } from './flat.ts'
export { meta } from './story.ts'

let draw: (t: number) => void

export function setup(ctx: ShotContext) {
  const lights: HTMLElement[] = []
  const scene = flat(ctx, {
    paper: false,
    ink: '#f3f5ff',
    muted: '#8b93b4',
    accent: '#ff7a45',
    good: '#3fe0a0',
    warn: '#ffc24d',
    bad: '#ff5470',
    data: '#5b9dff',
    title: 'Geist',
    sans: 'Geist',
    mono: 'Geist Mono',
    background(root) {
      root.style.background = '#06070d'
      for (const [x, y, size, colour] of [[18, 20, 60, '#ff6a3d2e'], [86, 78, 70, '#3b6dff33'], [60, 0, 50, '#8a4dff26']] as const) {
        lights.push(el(root, `position:absolute;left:${x - size / 2}%;top:${y - size}%;width:${size}%;height:${size * 2}%;background:radial-gradient(closest-side, ${colour}, transparent)`))
      }
      el(root, 'position:absolute;inset:0;background-image:linear-gradient(#ffffff0b 1px,transparent 1px),linear-gradient(90deg,#ffffff0b 1px,transparent 1px);background-size:64px 64px;-webkit-mask-image:radial-gradient(70% 70% at 50% 50%,#000,transparent)')
    },
    panel: 'border-radius:24px;background:linear-gradient(160deg,#20253bf2,#0e1120f5);border:1.5px solid #ffffff24;box-shadow:inset 0 1.5px 0 #ffffff33,0 30px 80px #000000b3,0 0 60px #4a6dff1c;',
    card: 'border-radius:14px;background:linear-gradient(160deg,#2c3352,#191d31);border:1.5px solid #ffffff26;box-shadow:inset 0 1.5px 0 #ffffff33,0 8px 24px #00000080;',
    chip: (c) => `border-radius:99px;color:#0b0503;background:${c};box-shadow:0 0 14px ${c},0 0 50px ${c}99;white-space:nowrap;`,
    stamp: (c) => `font:750 64px/1 'Geist';letter-spacing:.06em;color:${c};padding:16px 28px;border-radius:18px;border:3px solid ${c};background:#0b0d18ee;box-shadow:0 0 60px ${c}88;text-shadow:0 0 26px ${c}aa;`,
    over: (root) => void el(root, 'position:absolute;inset:0;background:radial-gradient(95% 95% at 50% 50%,transparent 62%,#00000080)'),
  })
  draw = (t) => {
    scene(t)
    lights.forEach((node, i) => (node.style.transform = `translate(${40 * Math.sin(t * 0.2 + i * 2)}px,${30 * Math.cos(t * 0.17 + i)}px)`))
  }
}

export const seek = (t: number) => draw(t)
