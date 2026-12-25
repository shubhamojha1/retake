import { build, type Plugin } from 'esbuild'
import { existsSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const engineRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** `gpu-turn/v2` is that version; `gpu-turn` is `gpu-turn.ts`, the newest version in its folder, or a template. */
export function shotPath(name: string): string {
  const path = join(engineRoot, 'shots', name)
  if (existsSync(path)) {
    const versions = readdirSync(path)
      .map((file) => Number(/^v(\d+)\.ts$/.exec(file)?.[1] ?? 0))
      .filter(Boolean)
    if (versions.length) return join(path, `v${Math.max(...versions)}.ts`)
  }
  const template = join(engineRoot, 'templates', `${name}.ts`)
  return existsSync(template) ? template : `${path}.ts`
}

const packages = /^(three|d3)(\/|$)/
const folders = ['src/lib', 'src/contract.ts', 'parts', 'shots', 'templates'].map((path) => join(engineRoot, path))
const modules = join(engineRoot, 'node_modules') + sep
const inside = (path: string) => folders.some((dir) => path === dir || path.startsWith(dir + sep))

/** A shot can import three.js, D3, the engine's helpers, parts and other shots. Nothing else. */
const allowlist: Plugin = {
  name: 'allowlist',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => {
      // Free to import: the generated entry, and the libraries themselves.
      const trusted = args.importer === '' || args.importer === '<stdin>' || args.importer.startsWith(modules)
      if (trusted) return
      if (packages.test(args.path) && !args.path.includes('..')) return
      if (args.path.startsWith('.') && inside(resolve(args.resolveDir, args.path))) return
      return {
        errors: [{ text: `a shot cannot import ${JSON.stringify(args.path)} (${relative(engineRoot, args.importer)})` }],
      }
    })
  },
}

const banned: [RegExp, string][] = [
  [/\bDate\b|\bperformance\s*\./, 'the clock (use the t of seek)'],
  [/\bMath\s*\.\s*random\b/, 'Math.random (use ctx.random)'],
  [/\bset(Timeout|Interval)\b|\brequestAnimationFrame\b/, 'timers (draw everything in seek)'],
  [/\bfetch\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bRTCPeerConnection\b|\bimportScripts\b/, 'the network'],
  [/\bimport\s*\(/, 'a dynamic import'],
  [/@keyframes|\btransition\s*:/, 'CSS animation'],
]

/** Rules a text search can check. It gives the author clear messages; the browser enforces them. */
export function lint(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
  return banned.filter(([pattern]) => pattern.test(code)).map(([, what]) => `the shot uses ${what}`)
}

export async function bundleShot(path: string): Promise<string> {
  if (!existsSync(path)) throw new Error(`no such shot: ${path}`)
  const problems = lint(await readFile(path, 'utf8'))
  if (problems.length) throw new Error(problems.join('; '))

  const result = await build({
    stdin: {
      contents: `import { install } from './src/page.ts'\nimport * as shot from ${JSON.stringify(path)}\ninstall(shot)`,
      resolveDir: engineRoot,
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    target: 'chrome140',
    write: false,
    logLevel: 'silent',
    plugins: [allowlist],
  })
  return result.outputFiles[0].text
}
