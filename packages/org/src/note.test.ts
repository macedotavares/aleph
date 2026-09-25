import { describe, expect, it } from 'vitest'
import { escapeNoteLine, normalizeNote, noteBodyLines, unescapeNoteLine } from './note.js'

describe('note lines (O6)', () => {
  it('escapes exactly the lines the parser would read as structure', () => {
    expect(escapeNoteLine('* item')).toBe(',* item')
    expect(escapeNoteLine('**')).toBe(',**')
    expect(escapeNoteLine(':PROPERTIES:')).toBe(',:PROPERTIES:')
    expect(escapeNoteLine(':END:')).toBe(',:END:')
    expect(escapeNoteLine(',* already')).toBe(',,* already')
    expect(escapeNoteLine('*bold* text')).toBe('*bold* text')
    expect(escapeNoteLine(':not a marker:')).toBe(':not a marker:')
    expect(escapeNoteLine(',plain')).toBe(',plain')
  })

  it('unescapes what it escaped, and nothing else', () => {
    for (const line of ['* item', '**', ':END:', ',* already', '*bold*', ',plain', '']) {
      expect(unescapeNoteLine(escapeNoteLine(line))).toBe(line)
    }
  })

  it('normalises the way the parser reads a note back', () => {
    expect(normalizeNote('\r\n\n  first  \r\n\nsecond\t\n\n')).toBe('  first\n\nsecond')
    expect(normalizeNote('   ')).toBe('')
  })

  it('writes an empty note as no lines', () => {
    expect(noteBodyLines('')).toEqual([])
    expect(noteBodyLines('a\n\n* b')).toEqual(['a', '', ',* b'])
  })
})
