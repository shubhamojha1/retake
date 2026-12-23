import type { Theme } from './contract.ts'

/** Retake's own look, the same tokens as web/src/index.css. The channel packs (A2b) replace it. */
export const retakeTheme: Theme = {
  name: 'retake',
  version: '1',
  color: {
    background: '#0a0a0c',
    surface: '#1a1a20',
    line: '#34343e',
    text: '#ededf0',
    muted: '#9a9aa6',
    accent: '#ff6a3d',
    good: '#5bd68a',
    warn: '#f5b544',
    bad: '#f2555a',
    crowd: '#6e6e7a',
    data: '#5b9dff',
  },
  font: { sans: 'Geist', mono: 'Geist Mono' },
}
