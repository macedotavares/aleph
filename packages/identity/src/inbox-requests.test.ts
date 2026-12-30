import { INBOX_DELETE_PURPOSE, INBOX_READ_PURPOSE } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from './canonical-json.js'
import { checkInboxDelete, checkInboxRead, signInboxDelete, signInboxRead } from './inbox-requests.js'
import { digestOf } from './shapes.js'
import { signAs } from './statements.js'
import { desktop, keys, laptop, proofOf, removalOf, seeds, sha256 } from './vector-parties.js'

// The two requests about an inbox and their checks, with the parties of the vectors, which hold
// every refusal (instance-vectors.test.ts). Here: what the makers write and what they refuse.

/** A moment with a part of a second, which each maker cuts off. */
const AT = Date.parse('2026-12-24T11:59:30.750Z')
const nonce = sha256('a request of these tests')
const asked = { domain: 'aleph.example', person: keys.ana, askedAt: AT, nonce }
const named = { ...asked, from: keys.bea, room: keys.bookshops, sentAt: '2026-12-23T10:15:00Z' }
const byBea = { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') }
const byCai = { seed: seeds['cai-laptop'], proof: proofOf('cai', 'cai-laptop') }
const none = { removals: [] }

describe('a request to read an inbox', () => {
  it('names the instance, the inbox, the second it was signed in and its nonce, and passes its check', () => {
    const request = signInboxRead(asked, desktop.seed, desktop.proof)
    expect(request.read).toEqual({ v: 1, domain: 'aleph.example', person: keys.ana, asked_at: '2026-12-24T11:59:30Z', nonce })
    expect(request.sig).toBe(signAs(INBOX_READ_PURPOSE, request.read, desktop.seed))
    expect(checkInboxRead(request, none)).toEqual({
      ok: true,
      person: keys.ana,
      signer: keys.ana,
      device: desktop.proof.device,
      fingerprint: digestOf(canonicalJson(request.read)),
    })
  })

  it('has a fingerprint of its own for each nonce, so that an instance tells two requests of one second apart', () => {
    const one = checkInboxRead(signInboxRead(asked, desktop.seed, desktop.proof), none)
    const other = checkInboxRead(signInboxRead({ ...asked, nonce: sha256('another request') }, desktop.seed, desktop.proof), none)
    expect(one.ok && other.ok && one.fingerprint !== other.fingerprint).toBe(true)
  })

  it('is signed by any computer of the person that is not removed', () => {
    const request = signInboxRead(asked, laptop.seed, laptop.proof)
    expect(checkInboxRead(request, none)).toMatchObject({ ok: true, device: laptop.proof.device })
    expect(checkInboxRead(request, { removals: [removalOf('ana', 'ana-laptop')] })).toEqual({ ok: false, reason: 'removed' })
  })

  it.each([
    ['a computer of someone else', () => signInboxRead(asked, byBea.seed, byBea.proof), 'wrong-person'],
    ['a seed that isn’t the proof’s', () => signInboxRead(asked, laptop.seed, desktop.proof), 'bad-signature'],
    ['a nonce of another form', () => signInboxRead({ ...asked, nonce: 'once' }, desktop.seed, desktop.proof), 'malformed'],
    ['a name that is no domain', () => signInboxRead({ ...asked, domain: 'Aleph' }, desktop.seed, desktop.proof), 'malformed'],
  ])('is not made with %s', (_what, make, reason) => {
    expect(make).toThrow(`an instance would refuse the request (${reason})`)
  })
})

describe('a request to delete an invitation', () => {
  it('names the invitation by its sender, its room and when it was signed', () => {
    const request = signInboxDelete(named, desktop.seed, desktop.proof)
    expect(request.delete).toEqual({
      v: 1,
      domain: 'aleph.example',
      person: keys.ana,
      from: keys.bea,
      room: keys.bookshops,
      sent_at: '2026-12-23T10:15:00Z',
      asked_at: '2026-12-24T11:59:30Z',
      nonce,
    })
    expect(request.sig).toBe(signAs(INBOX_DELETE_PURPOSE, request.delete, desktop.seed))
    expect(checkInboxDelete(request, none)).toMatchObject({ ok: true, person: keys.ana, signer: keys.ana })
  })

  it('is signed by the inbox’s person or by the sender, and the answer says which', () => {
    const bySender = signInboxDelete(named, byBea.seed, byBea.proof)
    expect(checkInboxDelete(bySender, none)).toMatchObject({ ok: true, person: keys.ana, signer: keys.bea, device: byBea.proof.device })
    expect(() => signInboxDelete(named, byCai.seed, byCai.proof)).toThrow('an instance would refuse the request (wrong-person)')
  })

  it('is no request to read, and a request to read is none to delete', () => {
    const read = signInboxRead(asked, desktop.seed, desktop.proof)
    const wiped = signInboxDelete(named, desktop.seed, desktop.proof)
    expect(checkInboxDelete(read, none)).toEqual({ ok: false, reason: 'malformed' })
    expect(checkInboxRead(wiped, none)).toEqual({ ok: false, reason: 'malformed' })
    // The same body under the other purpose's signature.
    expect(checkInboxRead({ ...read, sig: signAs(INBOX_DELETE_PURPOSE, read.read, desktop.seed) }, none)).toEqual({ ok: false, reason: 'bad-signature' })
  })

  it('refuses a sent time of another form', () => {
    expect(() => signInboxDelete({ ...named, sentAt: '2026-12-23' }, desktop.seed, desktop.proof)).toThrow('(malformed)')
  })
})
