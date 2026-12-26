import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium, type Browser } from 'playwright-core'
import { launch, openStage } from '../src/browser.ts'
import { bundleShot, engineRoot, lint, shotPath } from '../src/bundle.ts'
import type { ShotContext } from '../src/contract.ts'
import type { Format } from '../src/formats.ts'
import { captionAt, captionGroups, lineWords, silentWords } from '../src/lib/captions.ts'
import { cues, moment } from '../src/lib/kit.ts'
import { openShot, renderShot } from '../src/render.ts'

let browser: Browser
let folder: string
before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'retake-engine-'))
  browser = await launch()
})
after(async () => {
  await browser.close()
  rmSync(folder, { recursive: true })
})

const flat = join(engineRoot, 'test/shots/flat.ts')
function shot(name: string, body: string) {
  const path = join(folder, `${name}.ts`)
  writeFileSync(path, body)
  return path
}
const empty = `export const meta = { durationMs: 100 }\nexport function setup() {}\n`
const probe = (path: string) =>
  JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', path], { encoding: 'utf8' }),
  ).streams

for (const [format, width, height] of [
  ['vertical', 1080, 1920],
  ['horizontal', 1920, 1080],
] as [Format, number, number][]) {
  test(`a ${format} clip has the right size, frames, colour tags and no sound`, async () => {
    const output = join(folder, `${format}.mp4`)
    await renderShot({ path: flat, format, output })
    const streams = probe(output)
    assert.equal(streams.length, 1)
    const { codec_name, pix_fmt, nb_read_frames, r_frame_rate, color_space, color_primaries, color_transfer, color_range, ...video } = streams[0]
    assert.deepEqual([video.width, video.height, nb_read_frames, r_frame_rate], [width, height, '15', '30/1'])
    assert.deepEqual([codec_name, pix_fmt], ['h264', 'yuv444p'])
    assert.deepEqual([color_space, color_primaries, color_transfer, color_range], ['bt709', 'bt709', 'bt709', 'tv'])
  })
}

test('a clip is the same when several browsers draw it', async () => {
  const [one, three] = [join(folder, 'one.mp4'), join(folder, 'three.mp4')]
  await renderShot({ path: flat, output: one, quality: 'draft' })
  await renderShot({ path: flat, output: three, quality: 'draft', jobs: 3 })
  assert.ok(readFileSync(one).equals(readFileSync(three)))
})

test('a clip with a voice has sound, and the picture gives its length', async () => {
  const voice = join(folder, 'voice.wav')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', voice])
  const output = join(folder, 'voice.mp4')
  await renderShot({ path: flat, output, quality: 'draft', preview: true, audio: { path: voice, offsetMs: 100 } })
  const [video, sound] = probe(output)
  assert.deepEqual([video.codec_name, video.nb_read_frames, sound.codec_name], ['h264', '15', 'aac'])
  assert.ok(Math.abs(Number(sound.duration) - 0.5) < 0.06, `got ${sound.duration}`)
})

test('captions and lines follow the words of the voice', () => {
  const script = ['[calm] Two systems. Both failed.', 'It is DNS.']
  const words = 'Two systems. Both failed. It is DNS.'.split(' ').map((text, i) => ({ text, startMs: i * 1000, endMs: i * 1000 + 500 }))
  assert.deepEqual(lineWords(script, words).map((line) => line.length), [4, 3])
  assert.deepEqual(silentWords(script).map(({ text }) => text), words.map(({ text }) => text))
  const groups = captionGroups(words)
  assert.deepEqual(groups.map((group) => group.map(({ text }) => text).join(' ')), ['Two systems.', 'Both failed.', 'It is DNS.'])
  assert.equal(captionAt(groups, 3100)?.spoken, 1)
  assert.equal(captionAt(groups, 3100)?.group[0].text, 'Both')
  assert.equal(captionAt(groups, 9000), null)
})

test('a colour in a shot is the same colour in the clip', async () => {
  const output = join(folder, 'colour.mp4')
  await renderShot({ path: flat, output, quality: 'draft', props: { color: '#22c55e' } })
  const args = ['-v', 'error', '-i', output, '-frames:v', '1', '-vf', 'crop=2:2:100:400,format=rgb24', '-f', 'rawvideo', '-']
  const pixel = [...execFileSync('ffmpeg', args).subarray(0, 3)]
  ;[0x22, 0xc5, 0x5e].forEach((value, i) => assert.ok(Math.abs(pixel[i] - value) <= 2, `got ${pixel}`))
})

test('high quality is drawn at two times the size', async () => {
  const shot = await openShot(browser, { path: flat, format: 'horizontal', quality: 'high' })
  const png = await shot.capture(0)
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [3840, 2160])
  assert.deepEqual([shot.width, shot.height], [1920, 1080])
  await shot.close()
})

const catalog = JSON.parse(readFileSync(join(engineRoot, 'templates/catalog.json'), 'utf8'))
const shots = ['gpu-turn', 'gpu-rack', 'data-pipeline', 'time-breakdown', 'randomness']
for (const name of [...Object.keys(catalog), ...shots]) {
  test(`${name}: the same time gives the same picture, in any order and in a new page`, async () => {
    const options = { path: shotPath(name), quality: 'draft', format: 'horizontal', props: catalog[name]?.example } as const
    const first = await openShot(browser, options)
    const middle = first.durationMs / 2000
    const picture = await first.capture(middle)
    await first.capture(first.durationMs / 1000)
    await first.capture(0)
    assert.ok(picture.equals(await first.capture(middle)), 'the picture depends on earlier frames')
    await first.close()
    const second = await openShot(browser, options)
    assert.ok(picture.equals(await second.capture(middle)), 'the picture differs in a new page')
    await second.close()
  })
}

for (const format of ['vertical', 'horizontal'] as const) {
  test(`${format}: the GPU does not jump at the cut from gpu-turn to gpu-rack`, async () => {
    const from = await openShot(browser, { path: shotPath('gpu-turn'), format, quality: 'draft' })
    const to = await openShot(browser, { path: shotPath('gpu-rack'), format, quality: 'draft' })
    const a = (await from.describe(from.durationMs / 1000))!.gpu
    const b = (await to.describe(0))!.gpu
    for (const key of ['x', 'y', 'size'] as const) assert.ok(Math.abs(a[key] - b[key]) < 0.002, `${key}: ${a[key]} and ${b[key]}`)
    assert.ok(a.x - a.size / 2 > 0 && a.x + a.size / 2 < 1, 'the GPU is cut off by the frame')
    await from.close()
    await to.close()
  })
}

const spoken = (text: string, durationMs = 8000) =>
  ({ durationMs, words: text.split(' ').map((word, i) => ({ text: word, startMs: 300 + i * 500, endMs: 700 + i * 500 })) }) as ShotContext

test('items appear when the voice says them, and in order', () => {
  const ctx = spoken('First the cache fails, then clients retry, and the load grows.')
  // "cache" is word 3 (1.3 s), "retry" word 7 (3.3 s), "load" word 10 (4.8 s); each 0.2 s early.
  const times = cues(ctx, ['Cache error', 'Retries from clients', 'Load'])
  assert.deepEqual(times.map((t) => +t.toFixed(2)), [1.1, 2.6, 4.6])
  // One that is not said comes between its neighbours; without a voice they spread out.
  const [a, b, c] = cues(ctx, ['Cache error', 'Something else', 'Load'])
  assert.ok(a < b && b < c)
  const silent = cues(spoken('', 6000), ['One', 'Two', 'Three'])
  assert.ok(silent[0] === 0.5 && silent[1] > 0.6 && silent[2] > silent[1] && silent[2] <= 4.6)
  // The last one leaves time to read it.
  assert.ok(cues(spoken('a a a a a a load', 3600), ['Load'])[0] <= 2.2)
})

test('a change occurs when the voice says its words', () => {
  const ctx = spoken('The balancer then moved traffic to the other side')
  assert.equal(moment(ctx, 'moved traffic').toFixed(2), '1.60')
  assert.equal(moment(ctx, 'not said', 0.5), 4)
})

test('a page cannot reach the network with fetch, WebSocket, WebRTC, images or navigation', async () => {
  let contacts = 0
  const tcp = createServer((socket) => {
    contacts++
    socket.destroy()
  }).listen(0, '127.0.0.1')
  const udp = createSocket('udp4').on('message', () => contacts++)
  await new Promise<void>((done) => udp.bind(0, '127.0.0.1', done))
  const port = (tcp.address() as { port: number }).port

  try {
    // Not through addScriptTag: Playwright reports the page's own refusals as errors of that call.
    const attack = `
      const url = '127.0.0.1:${port}'
      const attempt = (f) => { try { Promise.resolve(f()).catch(() => {}) } catch {} }
      attempt(() => fetch('http://' + url))
      attempt(() => new WebSocket('ws://' + url))
      attempt(() => new EventSource('http://' + url))
      attempt(() => navigator.sendBeacon('http://' + url, 'x'))
      attempt(() => { new Image().src = 'http://' + url })
      attempt(() => { const f = document.createElement('iframe'); f.src = 'http://' + url; document.body.append(f) })
      attempt(async () => {
        const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udp.address().port}' }] })
        peer.createDataChannel('x')
        await peer.setLocalDescription(await peer.createOffer())
      })
      setTimeout(() => { location.href = 'http://' + url }, 1500)`
    const stage = await openStage(browser, 400, 400, 1)
    await stage.page.evaluate(attack)
    await new Promise((done) => setTimeout(done, 2500))
    await stage.page.context().close()
    assert.equal(contacts, 0)

    // The same attack must reach the servers from an ordinary browser, or this test proves nothing.
    const open = await chromium.launch({ chromiumSandbox: true })
    const page = await open.newPage()
    await page.evaluate(attack)
    await new Promise((done) => setTimeout(done, 2500))
    await open.close()
    assert.ok(contacts > 2, `only ${contacts} contacts from an open browser`)
  } finally {
    tcp.close()
    udp.close()
  }
})

test('a shot can import only the libraries, helpers, parts and other shots', async () => {
  const from = (path: string) => bundleShot(shot('import', `import x from '${path}'\nconsole.log(x)\n${empty}export function seek() {}`))
  for (const path of ['node:fs', 'playwright-core', '/etc/hostname', '../../../package.json', 'three/../../package.json']) {
    await assert.rejects(from(path), /cannot import/, path)
  }
})

test('the code check names what is not allowed', () => {
  const bad = {
    'the clock': 'Date.now()',
    'Math.random': 'Math.random()',
    timers: 'setTimeout(f, 1)',
    'the network': 'fetch(url)',
    'a dynamic import': 'import("three")',
    'CSS animation': 'transition: opacity 1s',
  }
  for (const [what, code] of Object.entries(bad)) assert.match(lint(code).join(), new RegExp(what.replace('.', '\\.')))
  assert.deepEqual(lint('// fetch(url)\nexport const seek = (t: number) => t'), [])
})

test('a shot that throws or never ends gives a clear error', async () => {
  const thrower = shot('throws', `${empty}export function seek() { throw new Error('no such mesh') }`)
  await assert.rejects(renderShot({ path: thrower, output: join(folder, 'x.mp4') }), /frame at 0\.000 s failed: .*no such mesh/)
  const loop = shot('loops', `${empty}export function seek() { for (;;) {} }`)
  await assert.rejects(renderShot({ path: loop, output: join(folder, 'y.mp4'), frameTimeoutMs: 1500 }), /longer than 1500 ms/)
})
