/** Captions, and the times of the lines of a script, from the words that the voice says. */
import type { Word } from '../contract.ts'

const tokens = (line: string) => line.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word))

/**
 * The words of each line. They come from the same script, so counting them is sufficient;
 * a transcription can have a few more or fewer, so the count is a share of the total.
 */
export function lineWords(lines: string[], words: Word[]): Word[][] {
  const counts = lines.map((line) => tokens(line).length)
  const total = counts.reduce((a, b) => a + b, 0)
  let before = 0
  return counts.map((count) => {
    const from = Math.min(words.length - 1, Math.round((before / total) * words.length))
    before += count
    return words.slice(from, Math.max(from + 1, Math.round((before / total) * words.length)))
  })
}

/** Words at an even speed, to draw a script before it has a voice. */
export const silentWords = (lines: string[], msPerWord = 400): Word[] =>
  lines.flatMap(tokens).map((text, i) => ({ text, startMs: 300 + i * msPerWord, endMs: 300 + (i + 0.85) * msPerWord }))

/** Groups of words to show together: short, and never across the end of a sentence or a comma. */
export function captionGroups(words: Word[], { most = 4, letters = 24 } = {}): Word[][] {
  const groups: Word[][] = []
  let group: Word[] = []
  for (const word of words) {
    const length = group.reduce((sum, { text }) => sum + text.length + 1, 0) + word.text.length
    if (group.length && (group.length >= most || length > letters)) {
      groups.push(group)
      group = []
    }
    group.push(word)
    if (/[.,;:?!]["')]*$/.test(word.text)) {
      groups.push(group)
      group = []
    }
  }
  if (group.length) groups.push(group)
  return groups
}

/** The group on the screen at `ms`, and which of its words the voice says. A group stays until the next one. */
export function captionAt(groups: Word[][], ms: number): { group: Word[]; spoken: number } | null {
  const group = groups.filter((words) => words[0].startMs - 60 <= ms).pop()
  if (!group || ms > group[group.length - 1].endMs + 900) return null
  return { group, spoken: Math.max(0, group.filter((word) => word.startMs - 60 <= ms).length - 1) }
}
