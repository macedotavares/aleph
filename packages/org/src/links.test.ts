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

// Attachments (A1, docs/plans/attachments.md): a `[[file:…]]` link is
// content, never a placement. A heading whose whole text is one file link
// must load as an ordinary block — the placement rule keys on `id:` and
// `ref:` alone — and the link text passes through parsing verbatim.
describe('file links stay content', () => {
  it('flattens to its label, beside id links', () => {
    expect(flattenOrgLabel('see [[file:assets/shot.png][shot.png]] here')).toBe('see shot.png here')
    expect(
      flattenOrgLabel('[[id:00000000-0000-0000-0000-000000000001][a]] and [[file:assets/b.pdf][b]]'),
    ).toBe('a and b')
  })


  it('a sole [[file:…]] heading is no placement', () => {
    expect(parseSolePlacementHeading('[[file:assets/shot.png][shot.png]]')).toBeNull()
  })

  it('a sole id link still is one', () => {
    expect(
      parseSolePlacementHeading('[[id:00000000-0000-0000-0000-000000000001][x]]'),
    ).not.toBeNull()
  })
})

// Inline code (C2, docs/plans/code-and-type.md): a label, a breadcrumb and
// search read code as its text, with no markers.
describe('inline code in a label', () => {
  it('flattens to its text', () => {
    expect(flattenOrgLabel('Run ~npm install~ then =x=.')).toBe('Run npm install then x.')
    expect(flattenOrgLabel('foo​~bar~​s')).toBe('foobars')
    // After a link's `]` a marker opens nothing, as in Org and in the editor.
    expect(flattenOrgLabel('[[id:00000000-0000-0000-0000-000000000001][a]]~b~')).toBe('a~b~')
    expect(flattenOrgLabel('[[id:00000000-0000-0000-0000-000000000001][~a~]] ~b~')).toBe('a b')
  })
})
