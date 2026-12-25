import { readFileSync } from 'node:fs'
import type { Theme } from './contract.ts'

/** The look of the channel: colours with one fixed meaning each, and fonts. Edit config/look.json. */
export const theme: Theme = JSON.parse(readFileSync(new URL('../../config/look.json', import.meta.url), 'utf8'))
