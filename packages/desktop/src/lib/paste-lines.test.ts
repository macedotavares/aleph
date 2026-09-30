import { describe, expect, it } from 'vitest'
import { pasteLines, startsRow } from './paste-lines.js'

describe('pasteLines', () => {
  it('drops the leading spaces of a line that starts a row, and keeps them mid-row', () => {
    expect(pasteLines('   indented', true)).toEqual(['indented'])
    expect(pasteLines('  and more', false)).toEqual(['  and more'])
  })

  it('makes each later line a row, without its leading spaces', () => {
    expect(pasteLines('one\n  two\n\tthree', false)).toEqual(['one', 'two', 'three'])
  })

  it('makes no row of a blank line', () => {
    expect(pasteLines('one\n\n   \ntwo\n', true)).toEqual(['one', 'two'])
  })

  it('lets a blank first line give way to the next when the caret starts its row', () => {
    expect(pasteLines('\n  first\nsecond', true)).toEqual(['first', 'second'])
    // Mid-row the break is real: the text before the caret keeps its row.
    expect(pasteLines('\nnext', false)).toEqual(['', 'next'])
  })

  it('reads line endings from any system', () => {
    expect(pasteLines('a\r\nb\rc', false)).toEqual(['a', 'b', 'c'])
  })
})

describe('startsRow', () => {
  it('is true with nothing, spaces or the caret anchor before the caret', () => {
    expect(startsRow('')).toBe(true)
    expect(startsRow('​')).toBe(true)
    expect(startsRow('  ')).toBe(true)
    expect(startsRow('word ')).toBe(false)
  })
})
