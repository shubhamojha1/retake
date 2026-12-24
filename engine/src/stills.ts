import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { launch } from './browser.ts'
import { openShot, type ShotOptions } from './render.ts'

/** One picture with `count` moments of a shot, evenly spaced, first and last frame included. */
export async function writeStills({ count, output, ...options }: ShotOptions & { count: number; output: string }) {
  const browser = await launch()
  try {
    const shot = await openShot(browser, options)
    const last = (shot.frames - 1) / shot.fps
    const pictures: string[] = []
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? last / 2 : (last * i) / (count - 1)
      pictures.push((await shot.capture(t)).toString('base64'))
    }
    // The capture page runs shot code, so the sheet is put together in a page of its own.
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 100 } })).newPage()
    const columns = shot.height > shot.width ? Math.min(count, 5) : Math.min(count, 3)
    const cells = pictures.map((data) => `<img src="data:image/png;base64,${data}">`).join('')
    await page.setContent(
      `<style>body{margin:0;background:#000;display:grid;gap:8px;grid-template-columns:repeat(${columns},1fr)}img{width:100%;display:block}</style>${cells}`,
    )
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, await page.screenshot({ fullPage: true }))
  } finally {
    await browser.close()
  }
}
