import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface EncodeOptions {
  output: string
  width: number
  height: number
  fps: number
  /** The length of the clip. Only a clip with `audio` needs it. */
  durationMs?: number
  /** For watching in any player: ordinary 4:2:0. Clips for the renderer keep full colour detail. */
  preview?: boolean
  /** A voice-over for the clip, and how long after the start it begins. */
  audio?: { path: string; offsetMs?: number }
}

/**
 * PNG frames in, a near-lossless H.264 clip out. The colours are converted to BT.709 and tagged so:
 * without this FFmpeg uses BT.601 untagged, and HD players show every colour slightly wrong.
 * The tags are set on the frames, because FFmpeg 8 ignores the output options for PNG input.
 */
export async function startEncoder({ output, width, height, fps, preview, audio, durationMs = 0 }: EncodeOptions) {
  await mkdir(dirname(output), { recursive: true })
  const format = preview ? 'yuv420p' : 'yuv444p'
  const filter = `scale=${width}:${height}:flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,format=${format},setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`
  const child = spawn(
    'ffmpeg',
    [
      ...['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', 'pipe:0'],
      ...(audio ? ['-i', audio.path] : []),
      ...['-vf', filter, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', preview ? '16' : '10'],
      // The sound is padded with silence, to the length of the picture.
      ...(audio ? ['-map', '0:v', '-map', '1:a', '-af', `adelay=${audio.offsetMs ?? 0}:all=1,apad`, '-c:a', 'aac', '-b:a', '192k', '-t', String(durationMs / 1000)] : []),
      ...['-movflags', '+faststart', output],
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  )
  let log = ''
  child.stderr.on('data', (chunk) => (log += chunk))
  const closed = new Promise<number | null>((done, fail) => {
    child.on('error', (error) => fail(new Error(`cannot start ffmpeg: ${error.message}`)))
    child.on('close', done)
  })
  closed.catch(() => {})
  child.stdin.on('error', () => {}) // the exit code explains it

  return {
    async write(png: Buffer) {
      if (!child.stdin.write(png)) await Promise.race([once(child.stdin, 'drain'), closed])
    },
    async finish() {
      child.stdin.end()
      const code = await closed
      if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${log.trim().slice(-400)}`)
    },
    kill: () => child.kill('SIGKILL'),
  }
}
