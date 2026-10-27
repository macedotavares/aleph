// A result's line starts where its match shows (Cmd+F; your Inbox, 2026-10-27).

import { describe, expect, it } from 'vitest'
import { sharedWordRanges } from '@aleph/shared'
import { matchLineStart } from './match-line.js'

const start = (text: string, query: string) => matchLineStart(text, query, sharedWordRanges(text, query))

describe("a result's line", () => {
  it('starts a few words before the query found whole, deep in a long row', () => {
    const text =
      'Your answers, 2026-10-21, the evening: Aleph stays fast at 1,000,000 blocks, every gesture a quarter second or less; the workspace becomes a folder of .org files, a save writing only the files that changed.'
    const at = start(text, 'a folder of .org files')
    const phrase = text.indexOf('a folder of .org files')
    expect(at).toBeGreaterThan(0)
    expect(phrase - at).toBeLessThanOrEqual(32)
    expect(text.slice(at)).toMatch(/^\S/u)
    expect(text[at - 1]).toMatch(/\s/u)
  })

  it('starts before the first word it shares when the whole query is nowhere', () => {
    const text = 'A long row about many things, at length, before it names the meadow, and then goes on.'
    const at = start(text, 'meadow notes')
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(text.indexOf('meadow'))
  })

  it('stays at the start when the match ends inside the line, or there is none', () => {
    expect(start('A folder of .org files for the workspace', 'a folder of .org files')).toBe(0)
    expect(start('The workspace, a folder', 'folder')).toBe(0)
    // A query found whole from the row's first words, however far it runs.
    expect(start('Agora a long phrase that runs on and on past the line itself to its end', 'a long phrase that runs on and on past the line itself to its end')).toBe(0)
    // Your screenshot's second result: its row fits the line whole.
    expect(start('Status: V1 shipped 2026-10-02. A workspace is a folder: Create makes a new one', 'a folder of .org files')).toBe(0)
    expect(start('Nothing here matches at all, however long the row runs on and on.', 'meadow')).toBe(0)
  })

  it('starts at the match itself after a word longer than its lead', () => {
    const text = `${'x'.repeat(80)} meadow and more`
    expect(start(text, 'meadow')).toBe(text.indexOf('meadow'))
  })
})
