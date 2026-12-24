/** Small time helpers for shots. All are pure functions of time. */
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** Progress of `t` from `start` over `length` seconds, 0 to 1. */
export const span = (t: number, start: number, length: number) => clamp((t - start) / length)

export const easeOut = (k: number) => 1 - (1 - k) ** 3
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2)
/** Zero speed and zero acceleration at both ends: for cameras and heavy objects. */
export const smootherstep = (k: number) => k ** 3 * (k * (k * 6 - 15) + 10)
/** A spring that has settled by k = 1, with one small overshoot. */
export const spring = (k: number) =>
  k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-6.5 * k) * Math.cos(k * Math.PI * 2.2) * (1 - k * k)

/** Mulberry32: the same seed gives the same numbers on every computer. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
