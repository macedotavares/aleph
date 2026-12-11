// The heading and drawer readers that History's scan, the version page and the
// merge share (O9 of the test audit): each shape of a heading's `:ID:` a file
// edited outside Aleph can hold, read once here for the three that call them.

import { describe, expect, it } from 'vitest'
import { drawerId, headingLevel } from './drawer-id.js'

const lines = (text: string) => text.split('\n')

describe('headingLevel', () => {
  it('counts the stars of a heading, and of stars with nothing after them', () => {
    expect(headingLevel('* a row')).toBe(1)
    expect(headingLevel('*** a row')).toBe(3)
    expect(headingLevel('**')).toBe(2)
  })

  it('gives 0 for a line that is no heading', () => {
    expect(headingLevel('*stressed* text')).toBe(0)
    expect(headingLevel(' * indented')).toBe(0)
    expect(headingLevel('plain text')).toBe(0)
    expect(headingLevel('')).toBe(0)
  })
})

describe('drawerId', () => {
  it('reads the id of the drawer under the heading', () => {
    expect(drawerId(lines('* a\n:PROPERTIES:\n:ID: a1\n:END:'), 1)).toBe('a1')
  })

  it('reads it under a planning line, indented or not', () => {
    expect(drawerId(lines('* a\nSCHEDULED: <2026-12-05 Sat>\n:PROPERTIES:\n:ID: a1\n:END:'), 1)).toBe('a1')
    expect(drawerId(lines('* a\n  DEADLINE: <2026-12-05 Sat>\n:PROPERTIES:\n:ID: a1\n:END:'), 1)).toBe('a1')
  })

  it('reads an indented drawer, its key in any case', () => {
    expect(drawerId(lines('* a\n  :PROPERTIES:\n  :id:   a1  \n  :END:'), 1)).toBe('a1')
  })

  it('finds none in a drawer with no :ID:, or one that a note line comes before', () => {
    expect(drawerId(lines('* a\n:PROPERTIES:\n:CREATED: [2026-12-05 Sat 09:00]\n:END:'), 1)).toBeNull()
    expect(drawerId(lines('* a\na note\n:PROPERTIES:\n:ID: a1\n:END:'), 1)).toBeNull()
    expect(drawerId(lines('* a'), 1)).toBeNull()
  })

  it('reads no id from a line past the drawer’s end', () => {
    expect(drawerId(lines('* a\n:PROPERTIES:\n:END:\n:ID: stray'), 1)).toBeNull()
  })

  it('stops a drawer left open at the next heading, so the id under that heading is its own', () => {
    expect(drawerId(lines('* a\n:PROPERTIES:\n* b\n:PROPERTIES:\n:ID: b1\n:END:'), 1)).toBeNull()
  })
})
