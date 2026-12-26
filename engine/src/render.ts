import type { Browser } from 'playwright-core'
import { launch, openStage, type Stage } from './browser.ts'
import { bundleShot } from './bundle.ts'
import type { Placements, Theme, Word } from './contract.ts'
import { startEncoder } from './encode.ts'
import { formats, qualities, type Format, type Quality } from './formats.ts'
import { theme } from './theme.ts'

export interface ShotOptions {
  /** Path of the shot's module. */
  path: string
  format?: Format
  quality?: Quality
  fps?: number
  seed?: number
  theme?: Theme
  props?: Record<string, unknown>
  words?: Word[]
  /** Replaces the length in the shot's `meta`: the length of the scene. */
  durationMs?: number
  /** Draw with the graphics card. */
  gpu?: boolean
  /** Longest time one frame, or the setup, may take. */
  frameTimeoutMs?: number
}

export interface OpenShot {
  durationMs: number
  frames: number
  fps: number
  width: number
  height: number
  capture: (t: number) => Promise<Buffer>
  describe: (t: number) => Promise<Placements | null>
  close: () => Promise<void>
}

/** Loads a shot in a browser, ready to be captured at any time. */
export async function openShot(browser: Browser, options: ShotOptions): Promise<OpenShot> {
  const { format = 'vertical', quality = 'standard', fps = 30, seed = 1, frameTimeoutMs = 20_000 } = options
  const { width, height } = formats[format]
  const { scale, output } = qualities[quality]
  const code = await bundleShot(options.path)
  const stage = await openStage(browser, width, height, scale)

  const run = <T>(what: string, work: Promise<T>) => guard(stage, what, frameTimeoutMs, work)
  await run('loading', stage.page.addScriptTag({ content: code }))
  const boot = { width, height, fps, scale, seed, theme: options.theme ?? theme, props: options.props ?? {}, words: options.words ?? [], durationMs: options.durationMs }
  await run('setup', stage.page.evaluate((b) => window.__shot.setup(b), boot))
  const durationMs = options.durationMs ?? (await stage.page.evaluate(() => window.__shot.durationMs))

  return {
    durationMs,
    frames: Math.round((durationMs * fps) / 1000),
    fps,
    width: width * output,
    height: height * output,
    async capture(t) {
      return run(
        `the frame at ${t.toFixed(3)} s`,
        (async () => {
          await stage.page.evaluate((at) => window.__shot.seek(at), t)
          // The clip's scale is what makes `high` real: without it Chromium captures at 1x.
          const clip = { x: 0, y: 0, width, height, scale }
          const { data } = await stage.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip })
          return Buffer.from(data, 'base64')
        })(),
      )
    },
    describe: (t) => stage.page.evaluate((at) => window.__shot.describe(at), t),
    close: () => stage.page.context().close(),
  }
}

async function guard<T>(stage: Stage, what: string, ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`${what} took longer than ${ms} ms`)), ms)
  })
  try {
    const value = await Promise.race([work, late])
    if (stage.errors.length) throw new Error(stage.errors[0])
    return value
  } catch (error) {
    work.catch(() => {})
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${what} failed: ${message.split('\n')[0]}`)
  } finally {
    clearTimeout(timer)
  }
}

export interface RenderResult {
  frames: number
  msPerFrame: number
}

/**
 * Draws every frame of a shot into a clip, silent unless it gets `audio`. With `jobs`, that many browsers draw at the same
 * time: a frame depends on its time alone, so the clip is the same.
 */
export async function renderShot(
  options: ShotOptions & { output: string; preview?: boolean; audio?: { path: string; offsetMs?: number }; jobs?: number; onProgress?: (done: number, total: number) => void },
): Promise<RenderResult> {
  const browsers: Browser[] = []
  let encoder: Awaited<ReturnType<typeof startEncoder>> | undefined
  try {
    const shots = await Promise.all(
      Array.from({ length: options.jobs ?? 1 }, async () => {
        const browser = await launch(options.gpu)
        browsers.push(browser)
        return openShot(browser, options)
      }),
    )
    const [shot] = shots
    encoder = await startEncoder({ ...shot, output: options.output, preview: options.preview, audio: options.audio })
    const started = process.hrtime.bigint()
    for (let i = 0; i < shot.frames; i += shots.length) {
      const group = shots.slice(0, shot.frames - i)
      const pictures = await Promise.all(group.map((one, n) => one.capture((i + n) / shot.fps)))
      for (const [n, picture] of pictures.entries()) {
        await encoder.write(picture)
        options.onProgress?.(i + n + 1, shot.frames)
      }
    }
    const ms = Number(process.hrtime.bigint() - started) / 1e6
    await encoder.finish()
    return { frames: shot.frames, msPerFrame: ms / shot.frames }
  } catch (error) {
    encoder?.kill()
    throw error
  } finally {
    await Promise.all(browsers.map((browser) => browser.close()))
  }
}
