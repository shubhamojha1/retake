/**
 * The design test: one story, "inside a cache", drawn in three styles (night, paper, solid). The
 * story is here, so the styles differ only in their look. Times are seconds in the voice
 * (docs/native-video/design-test.md has the text).
 */
import { easeInOut, lerp, smootherstep, span } from '../../src/lib/math.ts'

export const meta = { durationMs: 41400 }

/** FNV-1a: the numbers on the screen are the real ones. */
export function hash(key: string) {
  let a = 0x811c9dc5
  for (const c of key) a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0
  return a
}
export const SLOTS = 8
export const KEY = 'page:home'
export const HEX = hash(KEY).toString(16)
export const SLOT = hash(KEY) % SLOTS

export interface Entry {
  key: string
  value: string
  /** How much of its time is left when we first look, 0 to 1. */
  left: number
}
export const entries: (Entry | null)[] = Array.from({ length: SLOTS }, () => null)
const stored: Entry[] = [
  { key: 'user:42', value: '{ name: "Ada" }', left: 0.82 },
  { key: 'feed:9', value: '[ 12 posts ]', left: 0.55 },
  { key: 'user:7', value: '{ name: "Lin" }', left: 0.94 },
  { key: 'user:19', value: '{ name: "Sam" }', left: 0.68 },
  { key: 'cart:17', value: '[ 3 items ]', left: 0.4 },
]
for (const entry of stored) entries[hash(entry.key) % SLOTS] = entry
export const answer: Entry = { key: KEY, value: '<html> 48 KB', left: 1 }

export const at = {
  asks: [1.3, 2.6, 3.6],
  leave: 5.9,
  search: 7.6,
  found: 9.9,
  back: 10.7,
  cache: 11.9,
  enter: 12.2,
  table: 13.6,
  memory: 14.6,
  key: 15.9,
  number: 16.7,
  place: 18.0,
  miss: 21.2,
  out: 21.9,
  answer: 22.6,
  copy: 24.1,
  again: 25.9,
  same: 27.9,
  hit: 29.3,
  fast: 30.0,
  old: 31.7,
  timer: 33.9,
  thrown: 34.7,
  end: 35.9,
  look: 37.3,
  never: 38.8,
}

/** One run of the key through the hash: the first time (a miss) and the second (a hit). */
export function lookup(t: number) {
  const second = t >= at.again - 0.1
  const [key, number, place, result, gone] = second
    ? [at.again, 27.0, at.same + 0.3, at.hit, at.old]
    : [at.key, at.number, at.place, at.miss, at.out + 0.7]
  return {
    second,
    /** The key comes in. */
    key: smootherstep(span(t, key, 0.8)),
    /** The key turns into the number. */
    number: span(t, number, second ? 0.6 : 1.1),
    /** The finger goes to the place in the table. */
    place: smootherstep(span(t, place, second ? 0.5 : 0.9)),
    result: span(t, result, 0.5),
    visible: 1 - smootherstep(span(t, gone, 0.4)),
  }
}

/** What is left of the time of an entry. All of them go down while the voice talks about age. */
export function left(entry: Entry, t: number) {
  if (entry === answer) return Math.max(0, 1 - span(t, at.copy + 0.5, 7) * 0.12 - 0.88 * span(t, at.old, at.timer - at.old + 0.3))
  return Math.max(0.05, entry.left - 0.3 * span(t, at.old, 4))
}
export const stays = (t: number) => t >= at.copy && t < at.thrown + 0.7

/** The time on the counter while the database searches. */
export const waited = (t: number) => Math.round(200 * span(t, at.leave, at.found - at.leave))

/** Values that change between moments, with a soft start and stop. */
export function path<T extends number[]>(keys: [number, number, T][], t: number): T {
  let value = keys[0][2]
  for (const [start, length, next] of keys.slice(1)) {
    if (t <= start) break
    const k = smootherstep(span(t, start, length))
    value = value.map((v, i) => lerp(v, next[i], k)) as T
  }
  return value
}

/** The hash while it works: the digits change, then stop from the left. */
export function digits(progress: number) {
  const done = Math.floor(easeInOut(progress) * (HEX.length + 0.01))
  const step = Math.floor(progress * 28)
  return [...HEX].map((c, i) => (i < done ? c : hash(`${i}/${step}`).toString(16)[0])).join('')
}
