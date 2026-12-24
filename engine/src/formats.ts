export const formats = {
  vertical: { width: 1080, height: 1920 },
  horizontal: { width: 1920, height: 1080 },
} as const
export type Format = keyof typeof formats

/**
 * `scale` is device pixels drawn per output pixel at 1080p, `output` the clip's size against 1080p.
 * The layout is 1080p at every level, so a draft and a final look the same.
 */
export const qualities = {
  draft: { scale: 0.5, output: 0.5 },
  standard: { scale: 1, output: 1 },
  high: { scale: 2, output: 1 },
} as const
export type Quality = keyof typeof qualities
