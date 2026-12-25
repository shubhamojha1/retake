/** Runs inside the page, before the shot. The engine calls `window.__shot` (src/render.ts). */
import type { Placements, Shot, ShotContext, Theme, Word } from './contract.ts'
import { seeded } from './lib/math.ts'

export interface Boot {
  width: number
  height: number
  fps: number
  scale: number
  seed: number
  theme: Theme
  props: Record<string, unknown>
  words: Word[]
  /** Replaces the length in the shot's `meta`. */
  durationMs?: number
}

declare global {
  interface Window {
    __shot: {
      durationMs: number
      setup: (boot: Boot) => Promise<void>
      seek: (t: number) => Promise<void>
      describe: (t: number) => Placements | null
    }
  }
}

// Libraries may ask for the time or a random number (three.js makes ids); a shot must not depend on
// either. Both are fixed, so a mistake gives a still picture instead of a different one each run.
const fixed = 1_700_000_000_000
const RealDate = Date
globalThis.Date = class extends RealDate {
  constructor(...args: unknown[]) {
    super(...((args.length ? args : [fixed]) as [number]))
  }
  static now() {
    return fixed
  }
} as DateConstructor
performance.now = () => 0
Math.random = seeded(1)

export function install(shot: Shot) {
  window.__shot = {
    durationMs: shot.meta.durationMs,
    async setup(boot) {
      await Promise.all([...document.fonts].map((font) => font.load()))
      const ctx: ShotContext = {
        ...boot,
        root: document.getElementById('root')!,
        vertical: boot.height > boot.width,
        durationMs: boot.durationMs ?? shot.meta.durationMs,
        random: seeded(boot.seed),
      }
      await shot.setup(ctx)
    },
    async seek(t) {
      shot.seek(t)
      // One full frame, so that layout and WebGL output are on the screen before the capture.
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    },
    describe: (t) => shot.describe?.(t) ?? null,
  }
}
