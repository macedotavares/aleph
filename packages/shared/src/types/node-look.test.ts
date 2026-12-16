import { describe, expect, it } from 'vitest'
import { formatCoverLink, parseCoverLink, parseNodeIcon } from './node-look.js'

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
