import { gzipSync } from 'node:zlib'
import { LINK_RELEASE_TEXT_BYTES, linkReleaseProblems } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { sealWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { openLinkRelease, packLinkRelease, sealLinkRelease, unsealLinkRelease, type ReleaseAnswer } from './link-release.js'
import { linkKeysOf, linkSecretOf, sealForLink } from './node-link.js'
import { linkDocuments, roomDocuments } from './room-vector-parts.js'
import { digestOf } from './shapes.js'
import { publishedBlock } from './signed-block.js'
import { keys, seeds } from './vector-parties.js'

// The release a link for viewing opens, sealed by Ana's computer and read by someone who has the link. Each refusal has
// its case in the vectors (link-release-vector-build.ts). Here is what the vectors can't hold.

const AT = Date.parse('2026-12-27T10:00:00Z')
const { open } = roomDocuments()
const { release: under } = linkKeysOf(linkSecretOf(seeds.bookshops, 1), keys.bookshops)
const body = publishedBlock({ id: open.node, author: keys.ana, content: 'Book shops, “by the harbour”', createdAt: AT, updatedAt: AT, publishedAt: AT })
const head = { number: 3, released_at: '2026-12-27T10:00:00Z' }

/** The answer that opens `sealed` by link 1, with its key. */
const answerOf = ({ digest, key }: { digest: string; key: Uint8Array }): ReleaseAnswer => ({
  ...(linkDocuments().release as ReleaseAnswer),
  release: head.number,
  digest,
  box: sealForLink(under, key),
})

describe('a release sealed for a link', () => {
  it('is read back as it was made, from canonical JSON', async () => {
    const packed = await packLinkRelease(head, [canonicalJson(body)])
    const made = sealLinkRelease(packed)
    const check = await openLinkRelease({ open, answer: answerOf(made), sealed: made.sealed, under })
    expect(check).toEqual({ ok: true, release: { v: 1, ...head, blocks: [body] } })
    expect(gzipSync(canonicalJson({ v: 1, ...head, blocks: [body] })).equals(Buffer.from(packed))).toBe(true)
  })

  it('sealed again, has other bytes and another key, and the key from before opens nothing of it', async () => {
    const packed = await packLinkRelease(head, [canonicalJson(body)])
    const [first, second] = [sealLinkRelease(packed), sealLinkRelease(packed)]
    expect(second.digest).not.toBe(first.digest)
    expect(second.key).not.toEqual(first.key)
    expect(unsealLinkRelease(answerOf(second), second.sealed, under)).toEqual(new Uint8Array(packed))
    expect(unsealLinkRelease({ ...answerOf(second), box: answerOf(first).box }, second.sealed, under)).toBe('wrong-key')
  })

  it('that unpacks to more than a reader takes, is refused before it fills their memory', async () => {
    const key = new Uint8Array(32).fill(7)
    const sealed = sealWith(key, new Uint8Array(12), gzipSync(Buffer.alloc(LINK_RELEASE_TEXT_BYTES + 1, ' ')))
    expect(sealed.length).toBeLessThan(1024 * 1024)
    expect(await openLinkRelease({ open, answer: answerOf({ digest: digestOf(sealed), key }), sealed, under })).toEqual({ ok: false, reason: 'malformed' })
  }, 30_000)
})

describe('the shape of a release', () => {
  const release = { v: 1, ...head, blocks: [body] }
  it.each([
    ['nothing', null, 'the release is not an object'],
    ['another version', { ...release, v: 2 }, 'v is not 1'],
    ['number 0', { ...release, number: 0 }, 'number is not an integer from 1'],
    ['no time', { ...release, released_at: 'today' }, 'released_at is not a time such as 2027-01-02T10:15:00Z'],
    ['no blocks', { ...release, blocks: [] }, 'blocks is not a list of one block or more'],
    ['a block of no id', { ...release, blocks: [body, { ...body, id: '' }] }, 'blocks[1]: '],
  ])('with %s, is refused', (_what, value, problem) => {
    expect(linkReleaseProblems(value)[0]).toContain(problem)
  })

  it('as it is made, has no problem', () => {
    expect(linkReleaseProblems(release)).toEqual([])
  })
})
