/**
 * node src/cli.ts <shot> [--format vertical|horizontal] [--quality draft|standard|high] [--fps 24|25|30]
 *                 [--input scene.json] [--preview] [--stills N] [-o out.mp4]
 *
 * `--input` is a file with `{"props": {..}, "words": [{text, startMs, endMs}], "durationMs": 7000}`,
 * all optional. A template without props shows its example from templates/catalog.json.
 *
 * stdout, the same lines as the Rust renderer: `progress <done>/<total>` and `done <path>`.
 * stderr: `error: ...`, with exit code 1. `--stills N` writes one picture of N moments instead.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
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
      output: { type: 'string', short: 'o' },
    },
  })
  const [name] = positionals
  if (positionals.length !== 1 || !/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(name)) {
    throw new Error('usage: shot <name> [--format ..] [--quality ..] [--fps ..] [--preview] [--stills N] [-o ..]')
  }
  const format: Format = pick('format', values.format, formats)
  const quality: Quality = pick('quality', values.quality, qualities)
  const fps = Number(pick('fps', values.fps, { 24: 1, 25: 1, 30: 1 }))
  const base = `../.retake/shots/${name.replace('/', '-')}-${format}`
  const input = values.input ? JSON.parse(readFileSync(values.input, 'utf8')) : {}
  const props = input.props ?? examples[name]?.example
  const shot = { path: shotPath(name), format, quality, fps, props, words: input.words, durationMs: input.durationMs }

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
