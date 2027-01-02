// A text that names another person's node, made the reference once read
// (`remote-paste.ts`, docs/plans/n5-remote-nodes.md 4.1). Every name is invented.

import { describe, expect, it } from 'vitest'
import { formatOrgWebLink, referenceAddress, soleReference, type RemoteReference } from '@aleph/shared'
import { mayNameNode, withResolvedText } from './remote-paste.js'

const ID = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
const KEY = 'a'.repeat(64)
const reference: RemoteReference = { domain: 'pub.example.org', author: KEY, id: ID }
const PAGE = `https://pub.example.org/@ana/${ID}`
const TYPED = `@ana@pub.example.org/${ID}`
const read = { reference, name: 'Reading list', own: null }

describe('a text that names another person’s node', () => {
  it('is a page address, a reference’s address or the typed form, and nothing else', () => {
    expect(mayNameNode(PAGE)).toBe(true)
    expect(mayNameNode(`${PAGE}?from=2#top`)).toBe(true)
    expect(mayNameNode(referenceAddress(reference))).toBe(true)
    expect(mayNameNode(TYPED)).toBe(true)
    expect(mayNameNode('https://pub.example.org/about')).toBe(false)
    expect(mayNameNode('Reading list')).toBe(false)
  })

  it('becomes the reference named with the node’s name, when the pasted link was labelled with its address', () => {
    const linked = withResolvedText(formatOrgWebLink(PAGE, PAGE), PAGE, read)
    expect(linked).toBe(formatOrgWebLink(referenceAddress(reference), 'Reading list'))
    expect(soleReference(linked)).toEqual(reference)
  })

  it('keeps the words it was pasted over as the link’s name', () => {
    const linked = withResolvedText(`See ${formatOrgWebLink(PAGE, 'my books')} today`, PAGE, read)
    expect(linked).toBe(`See ${formatOrgWebLink(referenceAddress(reference), 'my books')} today`)
  })

  it('reads a query and a fragment as part of the address the link holds', () => {
    const address = `${PAGE}?from=2#top`
    expect(withResolvedText(formatOrgWebLink(address, address), address, read)).toBe(formatOrgWebLink(referenceAddress(reference), 'Reading list'))
  })

  it('turns the typed form, typed as words, into the reference’s link', () => {
    expect(withResolvedText(`Read ${TYPED}`, TYPED, read)).toBe(`Read ${formatOrgWebLink(referenceAddress(reference), 'Reading list')}`)
  })

  it('turns the typed form the caret is after when the row holds it twice', () => {
    const link = formatOrgWebLink(referenceAddress(reference), 'Reading list')
    expect(withResolvedText(`${TYPED} and ${TYPED}`, TYPED, read, 2)).toBe(`${TYPED} and ${link}`)
  })

  it('becomes an ordinary link to the reader’s own node, when the node is theirs', () => {
    const own = { ...read, own: 'block-1' }
    expect(withResolvedText(formatOrgWebLink(PAGE, PAGE), PAGE, own)).toBe('[[id:block-1][Reading list]]')
    expect(withResolvedText(TYPED, TYPED, own)).toBe('[[id:block-1][Reading list]]')
  })

  it('writes a hostile name on one line, cut, with nothing in it that ends the link', () => {
    const name = `${'x'.repeat(300)}\n* Heading ]] "`
    const linked = withResolvedText(TYPED, TYPED, { ...read, name })
    expect(linked).not.toContain('\n')
    expect(soleReference(linked)).toEqual(reference)
  })

  it('leaves a text that no longer holds what was pasted as it is', () => {
    expect(withResolvedText('Something else', TYPED, read)).toBe('Something else')
    expect(withResolvedText('Something else', PAGE, read)).toBe('Something else')
  })
})
