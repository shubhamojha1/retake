/**
 * What all templates share: the backdrop, the header, the layout area, entrances, and cues that
 * follow the voice. Every template uses these, so scenes of one video look like one video.
 */
import type { ShotContext } from '../contract.ts'
import { el } from './dom.ts'
import { easeOut, smootherstep, span } from './math.ts'

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'data'
export interface Common {
  kicker?: string
  title?: string
  source?: string
}

/** Seconds that the content takes to leave at the end of a scene. The backdrop stays. */
const EXIT = 0.3
/** An item appears this long before its word, so it is there when the word is heard. */
const LEAD = 0.2

export interface Kit {
  /** One unit is one pixel of a 1080-pixel short side. */
  u: number
  /** The element for the content. It moves slowly, and leaves at the end. */
  stage: HTMLDivElement
  /** The free area below the header. */
  area: { x: number; y: number; width: number; height: number }
  tone: (tone?: Tone) => string
  /** Draws the shared parts at time t. Call it first in `seek`. */
  frame: (t: number) => void
}

interface Options {
  /** The content stays at the end, because the next scene goes on with it. Only the header leaves. */
  hold?: boolean
  /** The content does not grow slowly: it must be in the same place in two scenes. */
  still?: boolean
  /** Keep the space for this many lines of title, so the area is the same in two scenes. */
  lines?: number
}

export function createKit(ctx: ShotContext, p: Common, { hold = false, still = false, lines = 0 }: Options = {}): Kit {
  const { width, height, vertical, root } = ctx
  const { color, font } = ctx.theme
  const u = Math.min(width, height) / 1080
  const seconds = ctx.durationMs / 1000

  // The backdrop is the same in every scene and does not move, so a cut between scenes is not seen.
  root.style.background = color.background
  root.style.overflow = 'hidden'
  el(root, `position:absolute;inset:0;background:radial-gradient(${vertical ? '110% 60%' : '70% 90%'} at 50% -10%, ${color.accent}1f, transparent 70%),radial-gradient(60% 60% at 100% 110%, ${color.data}14, transparent 70%)`)
  el(root, `position:absolute;inset:0;background-image:radial-gradient(#ffffff ${1.7 * u}px, transparent ${2.5 * u}px);background-size:${54 * u}px ${54 * u}px;background-position:center;opacity:.11;-webkit-mask-image:radial-gradient(80% 80% at 50% 50%, #000 30%, transparent 100%)`)

  const stage = el(root, 'position:absolute;inset:0')
  const side = (vertical ? 84 : 140) * u
  const top = (vertical ? 250 : 96) * u
  // Shorts and Reels put their buttons over the last part of a vertical frame.
  const bottom = (vertical ? 400 : 100) * u

  const header = el(stage, `position:absolute;left:${side}px;right:${side}px;top:${top}px`)
  const kicker = p.kicker
    ? el(header, `font:600 ${32 * u}px/1 '${font.mono}';letter-spacing:.12em;text-transform:uppercase;color:${color.accent};margin-bottom:${22 * u}px`, p.kicker)
    : null
  const title = p.title
    ? el(header, `font:600 ${(vertical ? 76 : 68) * u}px/1.08 '${font.sans}';letter-spacing:-.03em;color:${color.text};text-wrap:balance`, p.title)
    : null
  if (title && lines) title.style.minHeight = `${lines * 1.08}em`
  const used = header.offsetHeight ? header.offsetHeight + (vertical ? 70 : 52) * u : 0
  const source = p.source
    ? el(root, `position:absolute;right:${side}px;bottom:${(vertical ? 330 : 40) * u}px;font:400 ${24 * u}px '${font.mono}';color:${color.muted}`, `Source: ${p.source}`)
    : null

  const tones = { neutral: color.accent, good: color.good, warn: color.warn, bad: color.bad, data: color.data }
  return {
    u,
    stage,
    area: { x: side, y: top + used, width: width - 2 * side, height: height - top - used - bottom },
    tone: (tone) => tones[tone ?? 'neutral'] ?? color.accent,
    frame(t) {
      const out = smootherstep(span(t, seconds - EXIT, EXIT))
      const leaving = hold ? header : stage
      leaving.style.opacity = String(1 - out)
      stage.style.transform = `translateY(${hold ? 0 : -26 * u * out}px) scale(${still ? 1 : 1 + 0.018 * (t / seconds)})`
      if (kicker) enter(kicker, t, 0, 24 * u)
      if (title) enter(title, t, 0.08, 40 * u)
      if (source) source.style.opacity = String(Math.min(span(t, 0.6, 0.5), 1 - out))
    },
  }
}

/** Fades and moves a node in from below, starting at `start`. */
export function enter(node: HTMLElement | SVGElement, t: number, start: number, distance: number, length = 0.6) {
  const k = easeOut(span(t, start, length))
  node.style.opacity = String(k)
  node.style.transform = `translateY(${(1 - k) * distance}px)`
}

/** The unit after a number. A word such as "ms" needs a space, "%", "x" and "K" do not. */
export const unit = (suffix = '') => (/^\p{L}{2}/u.test(suffix) ? ` ${suffix}` : suffix)

/** Makes the text smaller until the node fits in the given size. */
export function fit(node: HTMLElement, width: number, height: number, size: number, least = size * 0.45) {
  let px = size
  node.style.fontSize = `${px}px`
  while (px > least && (node.scrollWidth > width + 1 || node.offsetHeight > height)) {
    px *= 0.95
    node.style.fontSize = `${px}px`
  }
  return px
}

const COMMON_WORDS = new Set(
  'the and for with that this from into then than they them their have has had was were are not but you your its our all one two out can will when what which while over more most each other some just like after before same still first'.split(' '),
)
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
const same = (a: string, b: string) => a === b || (a.length > 4 && b.length > 4 && a.slice(0, 5) === b.slice(0, 5))

/**
 * The time at which each text should appear: just before the voice says one of its words. A text
 * that the voice does not say gets a time between its neighbours. Times always increase, and the
 * last one leaves time to read it.
 */
export function cues(ctx: ShotContext, texts: string[], first = 0.5): number[] {
  const seconds = ctx.durationMs / 1000
  const last = Math.max(first, seconds - 1.4)
  const spoken = ctx.words.flatMap((word) => plain(word.text).map((text) => ({ text, at: word.startMs / 1000 })))
  const found: (number | null)[] = []
  let from = 0
  for (const text of texts) {
    const wanted = plain(text).filter((word) => (word.length > 2 || /\d/.test(word)) && !COMMON_WORDS.has(word))
    const index = spoken.findIndex((word, i) => i >= from && wanted.some((w) => same(w, word.text)))
    found.push(index < 0 ? null : Math.min(last, Math.max(first, spoken[index].at - LEAD)))
    if (index >= 0) from = index + 1
  }

  const times: number[] = []
  for (let i = 0; i < texts.length; i++) {
    const before = i ? times[i - 1] : first
    let time = found[i]
    if (time === null) {
      const next = found.findIndex((value, j) => j > i && value !== null)
      // Without any word to follow, use the first 60% of the scene.
      const end = next < 0 ? Math.max(before, Math.min(last, Math.max(before + 0.5 * (texts.length - i), seconds * 0.6))) : found[next]!
      const steps = (next < 0 ? texts.length - (i ? 0 : 1) : next + (i ? 1 : 0)) - i
      time = i === 0 ? first : before + (end - before) / Math.max(1, steps)
    }
    times.push(i ? Math.max(time, before + 0.12) : time)
  }
  return times
}

/** The time of the moment that a scene turns on: a text the voice says, or a share of the scene. */
export function moment(ctx: ShotContext, phrase: string | undefined, share = 0.45): number {
  const seconds = ctx.durationMs / 1000
  if (phrase) {
    const wanted = plain(phrase)
    const spoken = ctx.words.flatMap((word) => plain(word.text).map((text) => ({ text, at: word.startMs / 1000 })))
    const index = spoken.findIndex((_, i) => wanted.length > 0 && wanted.every((w, j) => spoken[i + j] && same(w, spoken[i + j].text)))
    if (index >= 0) return Math.min(seconds - 1, Math.max(0.8, spoken[index].at - LEAD))
  }
  return seconds * share
}

/** The style of a card: a surface with a thin edge and a little light at the top. */
export const card = (ctx: ShotContext, u: number, edge = ctx.theme.color.line) =>
  `background:linear-gradient(${ctx.theme.color.surface}, ${ctx.theme.color.surface}d0);border:${2 * u}px solid ${edge};border-radius:${26 * u}px;box-shadow:inset 0 ${2 * u}px 0 #ffffff0d, 0 ${20 * u}px ${50 * u}px #00000066`
