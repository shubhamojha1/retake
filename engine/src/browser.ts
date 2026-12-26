/**
 * The headless Chromium that draws shots. Shot code can come from a model, so the page is treated as
 * hostile (docs/native-video/spec.md, section 5.5): the sandbox stays on, the process gets none of our
 * environment variables, and the network is closed four times, because no single control covers
 * fetch, WebSocket and WebRTC (measured: request blocking alone lets the last two out).
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { chromium, type Browser, type CDPSession, type Page } from 'playwright-core'

const args = [
  // 1. every connection goes to a proxy that is not there, local addresses included
  '--proxy-server=127.0.0.1:9',
  '--proxy-bypass-list=<-loopback>',
  // 2. WebRTC may not send UDP around the proxy
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--disable-lcd-text',
  '--font-render-hinting=none',
  '--force-color-profile=srgb',
]
const software = [
  // the same picture on every computer: software WebGL
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  // (the GPU paths for 2D drawing round a few values differently from one page to the next: measured)
  '--disable-gpu-rasterization',
  '--disable-accelerated-2d-canvas',
]
// Faster, but the pictures can differ a little from one computer to another (DECISIONS.md, D32).
const hardware = [
  '--use-gl=angle',
  '--use-angle=gl-egl',
  '--ignore-gpu-blocklist',
  '--enable-gpu-rasterization',
  // The sandbox of the GPU process blocks /dev/dxg, the GPU under WSL. The page keeps its sandbox.
  '--disable-gpu-sandbox',
]

/** Where Chromium finds the driver. `RETAKE_GPU_LIBS` is `<mesa>:<libglvnd>`, set by flake.nix. */
function driver(): Record<string, string> {
  const [mesa, glvnd] = (process.env.RETAKE_GPU_LIBS ?? '').split(':')
  if (!mesa || !glvnd) throw new Error('--gpu needs RETAKE_GPU_LIBS: leave the Nix shell and enter it again')
  const wsl = existsSync('/dev/dxg')
  const env: Record<string, string> = {
    LD_LIBRARY_PATH: [`${glvnd}/lib`, `${mesa}/lib`, ...(wsl ? ['/usr/lib/wsl/lib'] : [])].join(':'),
    LIBGL_DRIVERS_PATH: `${mesa}/lib/dri`,
    __EGL_VENDOR_LIBRARY_FILENAMES: `${mesa}/share/glvnd/egl_vendor.d/50_mesa.json`,
  }
  const kind = process.env.GALLIUM_DRIVER ?? (wsl ? 'd3d12' : '')
  if (kind) env.GALLIUM_DRIVER = kind
  // With two GPUs, a part of the name selects one, for example NVIDIA.
  const name = process.env.MESA_D3D12_DEFAULT_ADAPTER_NAME
  if (name) env.MESA_D3D12_DEFAULT_ADAPTER_NAME = name
  return env
}

/** The name of what draws WebGL, for example `D3D12 (NVIDIA GeForce RTX 4060)`. */
export async function rendererName(browser: Browser): Promise<string> {
  const page = await (await browser.newContext()).newPage()
  try {
    return await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      const info = gl?.getExtension('WEBGL_debug_renderer_info')
      return gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL'
    })
  } finally {
    await page.context().close()
  }
}

// 3. a content security policy
const policy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; webrtc 'block'"

const require = createRequire(import.meta.url)

async function fontFace(family: string, pkg: string, file: string) {
  const path = join(dirname(require.resolve(`${pkg}/package.json`)), 'files', file)
  const data = (await readFile(path)).toString('base64')
  return `@font-face{font-family:'${family}';font-weight:100 900;src:url(data:font/woff2;base64,${data}) format('woff2')}`
}

async function html(width: number, height: number) {
  const fonts = await Promise.all([
    fontFace('Geist', '@fontsource-variable/geist', 'geist-latin-wght-normal.woff2'),
    fontFace('Geist Mono', '@fontsource-variable/geist-mono', 'geist-mono-latin-wght-normal.woff2'),
    fontFace('Fraunces', '@fontsource-variable/fraunces', 'fraunces-latin-wght-normal.woff2'),
  ])
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${policy}">
<style>${fonts.join('\n')}
*{box-sizing:border-box;margin:0;animation:none!important;transition:none!important}
html,body{background:#000;overflow:hidden}
#root{position:relative;width:${width}px;height:${height}px;overflow:hidden;font-family:Geist}
</style></head><body><div id="root"></div></body></html>`
}

export async function launch(gpu = false): Promise<Browser> {
  const { PATH = '', HOME = '', TMPDIR = '/tmp', FONTCONFIG_FILE } = process.env
  const env: Record<string, string> = { PATH, HOME, TMPDIR, ...(gpu ? driver() : {}) }
  if (FONTCONFIG_FILE) env.FONTCONFIG_FILE = FONTCONFIG_FILE
  try {
    return await chromium.launch({ chromiumSandbox: true, args: [...args, ...(gpu ? hardware : software)], env })
  } catch (error) {
    if (String(error).includes('sandbox')) {
      throw new Error(
        'the Chromium sandbox did not start, and the engine does not run without it. Do not run as root; ' +
          'on Ubuntu 24.04 allow user namespaces: sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0',
      )
    }
    throw error
  }
}

export interface Stage {
  page: Page
  cdp: CDPSession
  errors: string[]
}

export async function openStage(browser: Browser, width: number, height: number, scale: number): Promise<Stage> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // 4. request blocking
  await context.route('**/*', (route) => route.abort())
  await page.setContent(await html(width, height))
  return { page, cdp: await context.newCDPSession(page), errors }
}
