import { describe, expect, it } from 'vitest'
import { escapeNoteLine, normalizeNote, noteBodyLines, unescapeNoteLine } from './note.js'

describe('note lines (O6)', () => {
  it('escapes exactly the lines the parser would read as structure', () => {
    expect(escapeNoteLine('* item')).toBe(',* item')
    expect(escapeNoteLine('**')).toBe(',**')
    expect(escapeNoteLine(':PROPERTIES:')).toBe(',:PROPERTIES:')
    expect(escapeNoteLine('  :PROPERTIES:')).toBe(',  :PROPERTIES:')
    expect(escapeNoteLine('SCHEDULED: <2026-09-28 Mon>')).toBe(',SCHEDULED: <2026-09-28 Mon>')
    expect(escapeNoteLine('  DEADLINE: <2026-09-28 Mon>')).toBe(',  DEADLINE: <2026-09-28 Mon>')
    // `:END:` closes only the property drawer, which a note never sits in,
    // so an Emacs `:LOGBOOK:` drawer in a note keeps its own as written.
    expect(escapeNoteLine(':END:')).toBe(':END:')
    expect(escapeNoteLine(':LOGBOOK:')).toBe(':LOGBOOK:')
    expect(escapeNoteLine(',* already')).toBe(',,* already')
    expect(escapeNoteLine('*bold* text')).toBe('*bold* text')
    expect(escapeNoteLine(':not a marker:')).toBe(':not a marker:')
    expect(escapeNoteLine(',plain')).toBe(',plain')
  })

  it('unescapes what it escaped, and nothing else', () => {
    for (const line of ['* item', '**', ':END:', ',:END:', '  :PROPERTIES:', 'SCHEDULED: <x>', ',* already', '*bold*', ',plain', '']) {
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

  it('escapes a line only at its start, and reads a comma back only there', () => {
    expect(escapeNoteLine('f(a,* b)')).toBe('f(a,* b)')
    expect(escapeNoteLine('see SCHEDULED: <2026-09-28 Mon>')).toBe('see SCHEDULED: <2026-09-28 Mon>')
    expect(unescapeNoteLine('x,* y')).toBe('x,* y')
    expect(unescapeNoteLine('a,  SCHEDULED: <2026-09-28 Mon>')).toBe('a,  SCHEDULED: <2026-09-28 Mon>')
    // An indented planning line is escaped, and reads back as it was.
    const planning = '  SCHEDULED: <2026-09-28 Mon>'
    expect(unescapeNoteLine(escapeNoteLine(planning))).toBe(planning)
  })
})
