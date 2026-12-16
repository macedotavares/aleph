import { describe, expect, it } from 'vitest'
import { formatCoverLink, parseCoverLink, parseNodeIcon, takesLookFacts } from './node-look.js'
import { dayBlockId, monthBlockId, yearBlockId } from '../block-id.js'
import { DAYS_BLOCK_ID, HOME_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from '../constants/index.js'

describe("a node's icon in its drawer", () => {
  it('reads the emoji as written, toned ones whole', () => {
    expect(parseNodeIcon(' 🧭 ')).toBe('🧭')
    expect(parseNodeIcon('👋🏽')).toBe('👋🏽')
    expect(parseNodeIcon('👩‍🔬')).toBe('👩‍🔬')
  })

  it('reads an empty value as none', () => {
    expect(parseNodeIcon('')).toBeNull()
    expect(parseNodeIcon('   ')).toBeNull()
    expect(parseNodeIcon(null)).toBeNull()
  })
})

describe("a node's cover in its drawer", () => {
  it('writes a link to its file, with no label', () => {
    expect(formatCoverLink('assets/river-bend.jpg')).toBe('[[file:assets/river-bend.jpg]]')
  })

  it('reads the path back from the link it writes', () => {
    expect(parseCoverLink(formatCoverLink('assets/river-bend.jpg'))).toBe('assets/river-bend.jpg')
  })

  it('reads a link with a label, and a path written by hand', () => {
    expect(parseCoverLink('[[file:assets/dune.png][The dune]]')).toBe('assets/dune.png')
    expect(parseCoverLink('file:assets/dune.png')).toBe('assets/dune.png')
    expect(parseCoverLink(' assets/dune.png ')).toBe('assets/dune.png')
  })

  it('reads none from an empty value or a link to anything but a file', () => {
    expect(parseCoverLink('')).toBeNull()
    expect(parseCoverLink(undefined)).toBeNull()
    expect(parseCoverLink('[[file:]]')).toBeNull()
    expect(parseCoverLink('[[id:01aa0000-0000-4000-a000-000000000001]]')).toBeNull()
    expect(parseCoverLink('[[https://example.com/a.png]]')).toBeNull()
  })
})

describe('the nodes that take an icon and a cover', () => {
  const node = { id: '01aa0000-0000-7000-8000-000000000001', tag: false, definition: false, file: null }

  it("takes them on a node, a section's page and a file that is no picture", () => {
    expect(takesLookFacts(node)).toBe(true)
    expect(takesLookFacts({ ...node, id: HOME_BLOCK_ID })).toBe(true)
    expect(takesLookFacts({ ...node, file: 'assets/field-notes.pdf' })).toBe(true)
  })

  it('takes none on a tag, a field, the Calendar and its years, months and days, the anchors holding tags and fields, or an image or video', () => {
    expect(takesLookFacts({ ...node, tag: true })).toBe(false)
    expect(takesLookFacts({ ...node, definition: true })).toBe(false)
    for (const id of [DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, yearBlockId(2026), monthBlockId(2026, 9), dayBlockId(2026, 9, 25)]) {
      expect(takesLookFacts({ ...node, id }), id).toBe(false)
    }
    expect(takesLookFacts({ ...node, file: 'assets/ridge-at-dawn.jpg' })).toBe(false)
    expect(takesLookFacts({ ...node, file: 'assets/the-climb.mp4' })).toBe(false)
  })
})
