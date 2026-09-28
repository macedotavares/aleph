import { describe, expect, it } from 'vitest'
import { escapeOrgLabel, formatOrgLink, unescapeOrgLabel } from './org-label.js'

const Z = '\u200B'

describe('org link labels', () => {
  it('breaks a trailing ] and every ]] inside, as Org does', () => {
    expect(escapeOrgLabel('Q1 [draft]')).toBe(`Q1 [draft]${Z}`)
    expect(escapeOrgLabel('a]]b')).toBe(`a]${Z}]b`)
    expect(escapeOrgLabel('plain')).toBe('plain')
  })

  it('reads back what it wrote', () => {
    for (const label of ['Q1 [draft]', 'a]]b', '[x]]]', 'plain', '']) {
      expect(unescapeOrgLabel(escapeOrgLabel(label))).toBe(label)
    }
  })

  it('builds a link whose label no scanner cuts short', () => {
    const link = formatOrgLink('W', 'Q1 [draft]')
    expect(link).toBe(`[[id:W][Q1 [draft]${Z}]]`)
    expect(link.indexOf(']]')).toBe(link.length - 2)
    expect(formatOrgLink('W', 'x', 'ref')).toBe('[[ref:W][x]]')
  })
})
