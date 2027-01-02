import { LINK_KEEP_PURPOSE, type LinkKeep } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from './canonical-json.js'
import { checkLinkKeep, signLinkKeep } from './link-keep.js'
import { linkKeysOf, linkSecretOf, makeLinkAnswer, nodeLinkOf, sealForLink } from './node-link.js'
import { digestOf } from './shapes.js'
import { makeMemberGrant, makeRoomOpen } from './shared-node.js'
import { signAs } from './statements.js'
import { desktop, keys, laptop, proofOf, removalOf, seeds } from './vector-parties.js'

// A write of what a node's link opens: Ana's desktop keeps it for the book shops' node, whose key
// signed the two documents. Each refusal below is a write someone could make by hand.

const AT = Date.parse('2026-12-24T11:59:30Z')
const NODE = '019b4f2a-7c00-7000-8000-000000000001'
const room = seeds.bookshops
const none = { removals: [] }
const to = { turn: 1, digest: 'ab'.repeat(32) }
const open = makeRoomOpen(room, { owner: keys.ana, node: NODE, at: AT })
const link = nodeLinkOf(room, 1)
const sealed = new Uint8Array([1, 2, 3, 4])
const { live, release } = linkKeysOf(linkSecretOf(room, 1), keys.bookshops)
const key = new Uint8Array(32)
const answer = makeLinkAnswer(room, {
  to,
  opens: { opens: 'live', link, relay: 'wss://relay.example/v1/relay', epoch: 0, box: sealForLink(live, key) },
  seq: 1,
  at: AT,
})
const releasing = makeLinkAnswer(room, {
  to,
  opens: { opens: 'release', link, release: 1, digest: digestOf(sealed), box: sealForLink(release, key) },
  seq: 1,
  at: AT,
})

const written = signLinkKeep({ domain: 'aleph.example', open, answer }, desktop.seed, desktop.proof)
/** The write with another body, signed by Ana's desktop as it stands. */
const signedOver = (over: Partial<LinkKeep['keep']>, rest: Partial<LinkKeep> = {}): LinkKeep => {
  const keep = { ...written.keep, ...over }
  return { ...written, ...rest, keep, sig: signAs(LINK_KEEP_PURPOSE, keep, desktop.seed) }
}
const reasonOf = (value: unknown, known: Parameters<typeof checkLinkKeep>[1] = none) => {
  const check = checkLinkKeep(value, known)
  return check.ok ? 'kept' : check.reason
}

describe('a write of what a link opens', () => {
  it('names the instance, the owner, the node, its room and the signed answer', () => {
    const digest = digestOf(canonicalJson(answer))
    expect(written.keep).toEqual({ v: 1, domain: 'aleph.example', person: keys.ana, node: NODE, room: keys.bookshops, answer: digest })
    expect(checkLinkKeep(written, none)).toEqual({ ok: true, device: desktop.proof.device, answer: digest, sealed: null })
  })

  it('is signed by any computer of the owner that is not removed', () => {
    const byLaptop = signLinkKeep({ domain: 'aleph.example', open, answer }, laptop.seed, laptop.proof)
    expect(reasonOf(byLaptop)).toBe('kept')
    expect(reasonOf(byLaptop, { removals: [removalOf('ana', 'ana-laptop')] })).toBe('removed')
  })

  it('carries the sealed bytes of the release its answer opens, and no others', () => {
    const write = signLinkKeep({ domain: 'aleph.example', open, answer: releasing, sealed }, desktop.seed, desktop.proof)
    expect(checkLinkKeep(write, none)).toMatchObject({ ok: true, sealed })
    expect(reasonOf({ ...write, sealed: 'AQIDBQ==' })).toBe('malformed')
    expect(reasonOf({ ...write, sealed: 'AQIDBB==' })).toBe('malformed')
    expect(reasonOf({ ...written, sealed: write.sealed })).toBe('malformed')
  })

  it('is refused for a room someone else made in the owner’s name, which only their own computer can sign for', () => {
    const made = makeRoomOpen(seeds.bea, { owner: keys.ana, node: NODE, at: AT })
    const theirs = makeLinkAnswer(seeds.bea, { to, opens: { opens: 'nothing' }, seq: 1, at: AT })
    const byBea = { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') }
    expect(() => signLinkKeep({ domain: 'aleph.example', open: made, answer: theirs }, byBea.seed, byBea.proof)).toThrow('(wrong-person)')
  })

  it.each([
    ['another owner than the open names', () => signedOver({}, { open: makeRoomOpen(room, { owner: keys.bea, node: NODE, at: AT }) }), 'address-mismatch'],
    ['another node than the open names', () => signedOver({ node: '019b4f2a-7c00-7000-8000-000000000002' }), 'address-mismatch'],
    ['another room than the documents are of', () => signedOver({ room: keys.bea }), 'address-mismatch'],
    ['an answer the computer didn’t sign for', () => ({ ...written, answer: releasing }), 'address-mismatch'],
    ['an answer the node’s key didn’t sign', () => ({ ...written, answer: { ...answer, seq: 2 } }), 'bad-signature'],
    [
      'another document in the answer’s place',
      () => ({ ...written, answer: makeMemberGrant(room, { person: keys.bea, role: 'view', seq: 1, at: AT }) }),
      'malformed',
    ],
    ['a body changed after it was signed', () => ({ ...written, keep: { ...written.keep, domain: 'other.example' } }), 'bad-signature'],
    ['a version this build doesn’t know', () => ({ ...written, keep: { ...written.keep, v: 2 } }), 'unknown-version'],
    ['nothing of a write’s shape', () => ({ keep: null }), 'malformed'],
  ])('is refused with %s', (_what, make, reason) => {
    expect(reasonOf(make())).toBe(reason)
  })
})
