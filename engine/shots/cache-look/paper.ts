/** Style B, printed paper: ink lines, flat colours and cut cards, moved by hand. */
import type { ShotContext } from '../../src/contract.ts'
import { el } from '../../src/lib/dom.ts'
import { flat } from './flat.ts'
export { meta } from './story.ts'

let draw: (t: number) => void
const ink = '#1b1a17'

export function setup(ctx: ShotContext) {
  const noise = (frequency: number, alpha: number) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='500' height='500'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='3' seed='4' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .25  0 0 0 0 .2  0 0 0 0 .12  0 0 0 ${alpha} 0'/></filter><rect width='500' height='500' filter='url(#n)'/></svg>`)}")`
  draw = flat(ctx, {
    paper: true,
    ink,
    muted: '#776d5c',
    accent: '#e8472b',
    good: '#3f9d6b',
    warn: '#f2b632',
    bad: '#e8472b',
    data: '#6aa5d8',
    title: 'Fraunces',
    sans: 'Geist',
    mono: 'Geist Mono',
    background(root) {
      root.style.background = '#f7eedc'
      el(root, `position:absolute;inset:0;background-image:radial-gradient(#e8472b 2.6px,transparent 3px);background-size:15px 15px;opacity:.38;-webkit-mask-image:linear-gradient(215deg,#000,transparent 38%)`)
      el(root, `position:absolute;inset:0;background-image:radial-gradient(#4b8fca 2.6px,transparent 3px);background-size:15px 15px;opacity:.38;-webkit-mask-image:linear-gradient(35deg,#000,transparent 34%)`)
    },
    panel: `background:#fbf6ea;border:4px solid ${ink};box-shadow:12px 12px 0 ${ink};`,
    card: `background:#fffdf6;border:3px solid ${ink};box-shadow:6px 6px 0 ${ink}38;`,
    chip: (c) => `background:${c};color:${c === '#f2b632' ? ink : '#fff'};border:3px solid ${ink};box-shadow:5px 5px 0 ${ink};white-space:nowrap;`,
    stamp: (c) => `font:800 84px/1 'Fraunces';letter-spacing:.02em;color:#fff;background:${c};padding:12px 30px 18px;border:5px solid ${ink};box-shadow:9px 9px 0 ${ink};`,
    over: (root) => void el(root, `position:absolute;inset:0;background-image:${noise(0.75, 0.4)};mix-blend-mode:multiply;opacity:.38`),
  })
}

export const seek = (t: number) => draw(t)
