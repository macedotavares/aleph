// The browser's reader of a link, held to the vectors the app's reader is held to, on the same
// cryptography interface a browser has. What an instance answers is judged twice, by the browser's check and by the
// app's, which refuse the same answers for the same reasons.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { parseLinkPart, ROOM_OPEN_PURPOSE, type LinkAnswer, type LinkPart, type RoomOpen } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { checkKeptLink as checkInApp } from '../kept-link.js'
import { publicKeyOf } from '../keys.js'
import { linkKeysOf, linkPartOf, linkSecretOf, makeLinkAnswer, nodeLinkOf, sealForLink } from '../node-link.js'
import { makeRoomOpen } from '../shared-node.js'
import type { SharedNodeVectors } from '../shared-node-vector-build.js'
import { unpacked } from './bytes.js'
import { boxOpens, canOpenLinks, checkKeptLink, openReleaseWith } from './index.js'

const vectors = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../shared/fixtures/shared-node-vectors.json'), 'utf8')) as SharedNodeVectors
const AT = Date.parse('2027-01-02T10:00:00Z')
const SEED = new Uint8Array(32).fill(7)
const ROOM = publicKeyOf(SEED)
const ANA = publicKeyOf(new Uint8Array(32).fill(8))
const NODE = '1f000000-0000-4000-8000-000000000001'
const ADDRESS = { person: ANA, node: NODE }

function partOf(seed: Uint8Array, number = 1): LinkPart {
  const part = parseLinkPart(linkPartOf(seed, number))
  if (part === null) throw new Error('the link has no part')
  return part
}

const open: RoomOpen = makeRoomOpen(SEED, { owner: ANA, node: NODE, at: AT })

function liveAnswer(number = 1, seed = SEED): LinkAnswer {
  const { live } = linkKeysOf(linkSecretOf(seed, number), publicKeyOf(seed))
  const box = sealForLink(live, new Uint8Array(32).fill(9))
  return makeLinkAnswer(seed, {
    to: { turn: 1, digest: 'a'.repeat(64) },
    opens: { opens: 'live', link: nodeLinkOf(seed, number), relay: 'wss://pub.example.org/relay', epoch: 1, box },
    seq: 2,
    at: AT,
  })
}

const reasonOf = async (kept: unknown, part = partOf(SEED), at = ADDRESS): Promise<string> => {
  const check = await checkKeptLink(part, kept, at)
  expect(checkInApp(part, kept, at)).toEqual(check)
  return check.ok ? 'ok' : check.reason
}

describe('a link in a browser', () => {
  it.each(vectors.link_releases.map((vector) => [vector.name, vector] as const))('opens the release of a link as the app does, %s', async (_name, vector) => {
    const part = parseLinkPart(vectors.links[0]?.part ?? '')
    const check = await openReleaseWith({ open: vector.open, answer: vector.answer }, vector.sealed, part?.secret ?? new Uint8Array(32))
    expect(check.ok ? 'ok' : check.reason).toBe(vector.expect)
    expect(check.ok ? check.release.blocks.map(({ content }) => content) : undefined).toEqual(vector.blocks)
  })

  it('takes what an instance keeps for it, and knows the link it is for from another of the node', async () => {
    const answer = liveAnswer()
    expect(await reasonOf({ open, answer })).toBe('ok')
    if (answer.opens === 'nothing') throw new Error('the answer opens nothing')
    expect(await boxOpens(answer, partOf(SEED).secret)).toBe(true)
    // After a reset the address is the same and the secret isn't.
    expect(await boxOpens(answer, partOf(SEED, 2).secret)).toBe(false)
  })

  it('refuses a room the instance made up, even with a box that opens', async () => {
    const own = new Uint8Array(32).fill(5)
    const made = { open: makeRoomOpen(own, { owner: ANA, node: NODE, at: AT }), answer: liveAnswer(1, own) }
    expect(await reasonOf(made)).toBe('wrong-room')
    expect(await reasonOf({ open, answer: made.answer })).toBe('wrong-room')
  })

  it('refuses documents that are changed, another kind, for another address, or none', async () => {
    const answer = liveAnswer()
    expect(await reasonOf({ open, answer: { ...answer, turn: 2 } })).toBe('bad-signature')
    expect(await reasonOf({ open: { ...open, node: 'another' }, answer })).toBe('bad-signature')
    expect(await reasonOf({ open, answer: open })).toBe('malformed')
    expect(await reasonOf({ open: { ...open, purpose: `${ROOM_OPEN_PURPOSE}s` }, answer })).toBe('malformed')
    expect(await reasonOf({ open, answer }, partOf(SEED), { ...ADDRESS, node: 'another' })).toBe('wrong-address')
    expect(await reasonOf({ open, answer }, partOf(SEED), { ...ADDRESS, person: ROOM })).toBe('wrong-address')
    for (const none of [null, [], {}, { open }, { open: [], answer }, { open: { issuer: 'no key' }, answer }]) expect(await reasonOf(none)).toBe('malformed')
  })

  it('refuses a release that isn’t base64', async () => {
    const [vector] = vectors.link_releases
    const part = parseLinkPart(vectors.links[0]?.part ?? '')
    if (vector === undefined || part === null) throw new Error('the vectors hold no release')
    const check = await openReleaseWith({ open: vector.open, answer: vector.answer }, 'not base64!', part.secret)
    expect(check).toEqual({ ok: false, reason: 'wrong-digest' })
  })

  it('unpacks no more than it is allowed', async () => {
    const packed = new Uint8Array(gzipSync('a'.repeat(100_000)))
    expect((await unpacked(packed, 100_000))?.length).toBe(100_000)
    expect(await unpacked(packed, 99_999)).toBeNull()
  })

  it('says whether the browser can', async () => {
    expect(await canOpenLinks()).toBe(true)
  })
})
