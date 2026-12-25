/**
 * The shot contract (docs/native-video/spec.md, section 5.1). A shot is one module:
 *
 *   export const meta = { durationMs: 7000 }
 *   export function setup(ctx: ShotContext) { ... make the objects ... }
 *   export function seek(t: number) { ... draw the frame at t seconds ... }
 *   export function describe(t: number): Placements { ... }   // only for handoffs
 *
 * `seek(t)` must depend on `t` alone: not on the previous frame, the clock or the network.
 */

export interface Theme {
  name: string
  version: string
  color: {
    background: string
    surface: string
    line: string
    text: string
    muted: string
    accent: string
    /** "You", or correct. */
    good: string
    /** Attention. */
    warn: string
    /** Failure. */
    bad: string
    /** "Everyone else". */
    crowd: string
    /** Neutral data. */
    data: string
  }
  font: { sans: string; mono: string }
}

/** Where a named object is in the frame. x, y and size are fractions of the frame. */
export interface Placement {
  x: number
  y: number
  size: number
}
export type Placements = Record<string, Placement>

export interface Word {
  text: string
  startMs: number
  endMs: number
}

export interface ShotContext {
  /** The element to draw in: it fills the frame. */
  root: HTMLElement
  /** Layout size in CSS pixels. Use it instead of fixed sizes. */
  width: number
  height: number
  vertical: boolean
  fps: number
  durationMs: number
  /** Device pixels per CSS pixel: 2 at `high` quality. Canvases must be drawn at this scale. */
  scale: number
  theme: Theme
  props: Record<string, unknown>
  /** What the voice says in this scene and when, in scene time. Empty without a voice. */
  words: Word[]
  /** A repeatable random number generator, seeded from the shot's seed. */
  random: () => number
}

export interface Shot {
  meta: { durationMs: number }
  setup: (ctx: ShotContext) => void | Promise<void>
  seek: (t: number) => void
  describe?: (t: number) => Placements
}
