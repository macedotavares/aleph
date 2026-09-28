import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '@aleph/shared'
import { flattenOrgLabel, parseOrgLink, parseSolePlacementHeading } from './links.js'

// docs/plans/link-label-escaping.md: a label holding `]` is written the way
// Org writes one, and every reader here gives back the label whole.
describe('a link label that holds a ]', () => {
  it('parses back to the label it was written with', () => {
    expect(parseOrgLink(formatOrgLink('W', 'Q1 [draft]'))).toEqual({ uuid: 'W', label: 'Q1 [draft]' })
    expect(parseOrgLink(formatOrgLink('W', 'a]]b'))).toEqual({ uuid: 'W', label: 'a]]b' })
  })

  it('reads as a reference heading, label whole', () => {
    expect(parseSolePlacementHeading(formatOrgLink('W', 'Q1 [draft]', 'ref'))).toEqual({
      uuid: 'W',
      label: 'Q1 [draft]',
      isReference: true,
    })
  })

  it('flattens to plain text, inner labels whole', () => {
    expect(flattenOrgLabel(`Read ${formatOrgLink('W', 'Q1 [draft]')} now`)).toBe('Read Q1 [draft] now')
  })
})
