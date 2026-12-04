import { describe, expect, it } from 'vitest'
import { closingOfLabel, escapeOrgLabel, formatOrgLink, unescapeOrgLabel } from './org-label.js'

const Z = '\u200B'

describe('org link labels', () => {
  it('breaks a trailing ] and every ]] inside, as Org does', () => {
    expect(escapeOrgLabel('Q1 [draft]')).toBe(`Q1 [draft]${Z}`)
    expect(escapeOrgLabel('a]]b')).toBe(`a]${Z}]b`)
    expect(escapeOrgLabel('plain')).toBe('plain')
  })

  it('breaks every [[ inside, so no scanner takes it for a link', () => {
    expect(escapeOrgLabel('see [[id:x][X]] there')).toBe(`see [${Z}[id:x][X]${Z}] there`)
    expect(escapeOrgLabel('[[[a')).toBe(`[${Z}[${Z}[a`)
  })

  it('reads back what it wrote', () => {
    for (const label of ['Q1 [draft]', 'a]]b', '[x]]]', 'plain', '', 'see [[id:x][X]] there', '[[[a]]]']) {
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

describe('closingOfLabel', () => {
  const content = '[[id:a][see [[id:b][inner]] now]] after'
  it('finds the closing ]] of the outer link, counting the link inside its label', () => {
    expect(closingOfLabel(content, content.indexOf('][') + 2)).toBe(content.indexOf(']] after'))
  })
  it('finds the first ]] of a label with no link inside', () => {
    expect(closingOfLabel('[[file:x.png][pic]] tail', '[[file:x.png]['.length)).toBe('[[file:x.png][pic'.length)
  })
  it('is -1 when the label never closes', () => {
    expect(closingOfLabel('[[id:a][open [[id:b][x]]', '[[id:a]['.length)).toBe(-1)
  })
})
