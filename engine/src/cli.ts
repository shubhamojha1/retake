/**
 * node src/cli.ts <shot> [--format vertical|horizontal] [--quality draft|standard|high] [--fps 24|25|30]
 *                 [--input scene.json] [--preview] [--stills N] [--gpu] [--jobs N] [-o out.mp4]
 * node src/cli.ts --gpu-check
 *
 * `--input` is a file with `{"props": {..}, "words": [{text, startMs, endMs}], "durationMs": 7000,
 * "audio": {"path": "voice.wav", "offsetMs": 300}}`, all optional (`just voice --save` writes the last three). A template without props shows its example from templates/catalog.json.
 *
 * stdout, the same lines as the Rust renderer: `progress <done>/<total>` and `done <path>`.
 * stderr: `error: ...`, with exit code 1. `--stills N` writes one picture of N moments instead.
 *
 * `--gpu` draws with the graphics card, `--jobs N` draws N frames at the same time.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { launch, rendererName } from './browser.ts'
import { engineRoot, shotPath } from './bundle.ts'
import { formats, qualities, type Format, type Quality } from './formats.ts'
import { renderShot } from './render.ts'
import { writeStills } from './stills.ts'

function pick<T extends string>(name: string, value: string, allowed: Record<T, unknown>): T {
  if (value in allowed) return value as T
  throw new Error(`--${name} must be one of ${Object.keys(allowed).join(', ')}`)
}

const examples = JSON.parse(readFileSync(join(engineRoot, 'templates/catalog.json'), 'utf8'))

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      format: { type: 'string', default: 'vertical' },
      quality: { type: 'string', default: 'standard' },
      fps: { type: 'string', default: '30' },
      preview: { type: 'boolean', default: false },
      input: { type: 'string' },
      stills: { type: 'string' },
      gpu: { type: 'boolean', default: false },
      'gpu-check': { type: 'boolean', default: false },
      jobs: { type: 'string', default: '1' },
      output: { type: 'string', short: 'o' },
    },
  })
  if (values.gpu || values['gpu-check']) {
    const browser = await launch(true)
    const name = await rendererName(browser).finally(() => browser.close())
    if (/swiftshader|llvmpipe|softpipe|no webgl/i.test(name)) throw new Error(`the graphics card is not in use (found: ${name})`)
    console.error(`graphics card: ${name}`)
    if (values['gpu-check']) return
  }
  const [name] = positionals
  if (positionals.length !== 1 || !/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(name)) {
    throw new Error('usage: shot <name> [--format ..] [--quality ..] [--fps ..] [--preview] [--stills N] [--gpu] [--jobs N] [-o ..]')
  }
  const jobs = Number(values.jobs)
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16) throw new Error('--jobs must be 1 to 16')
  const format: Format = pick('format', values.format, formats)
  const quality: Quality = pick('quality', values.quality, qualities)
  const fps = Number(pick('fps', values.fps, { 24: 1, 25: 1, 30: 1 }))
  const base = `../.retake/shots/${name.replace('/', '-')}-${format}`
  const input = values.input ? JSON.parse(readFileSync(values.input, 'utf8')) : {}
  const props = input.props ?? examples[name]?.example
  const shot = { path: shotPath(name), format, quality, fps, props, words: input.words, durationMs: input.durationMs, gpu: values.gpu }

  if (values.stills) {
    const count = Number(values.stills)
    if (!Number.isInteger(count) || count < 1 || count > 24) throw new Error('--stills must be 1 to 24')
    const output = resolve(values.output ?? `${base}.png`)
    await writeStills({ ...shot, count, output })
    console.log(`done ${output}`)
    return
  }

  const output = resolve(values.output ?? `${base}-${quality}.mp4`)
  const { frames, msPerFrame } = await renderShot({
    ...shot,
    output,
    preview: values.preview,
    audio: input.audio,
    jobs,
    onProgress: (done, total) => {
      if (done % 10 === 0 || done === total) console.log(`progress ${done}/${total}`)
    },
  })
  console.error(`${frames} frames, ${msPerFrame.toFixed(0)} ms each`)
  console.log(`done ${output}`)
}

main().catch((error: Error) => {
  console.error(`error: ${error.message}`)
  process.exitCode = 1
})
