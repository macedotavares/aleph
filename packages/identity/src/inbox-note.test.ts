import { INBOX_NOTE_PURPOSE, type InboxNote } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { checkInboxNote, signInboxNote } from './inbox-note.js'
import { signAs } from './statements.js'
import { asItStands, broken, desktop, keys, laptop, proofOf, removalOf, seeds } from './vector-parties.js'

// Ana's desktop leaves a note in her workspace's folder for her laptop, approved with the code words, which knows no instance.
/** A moment with a part of a second, which the maker cuts off. */
const AT = Date.parse('2026-12-24T11:59:30.750Z')
const INPUT = { domain: 'aleph.example', at: AT }
const NONE = { removals: [] }
const made = (): InboxNote => signInboxNote(INPUT, desktop.seed, desktop.proof)
const byBea = { seed: seeds['bea-laptop'], proof: proofOf('bea', 'bea-laptop') }

describe('a note between a person’s computers', () => {
  it('names the person who vouches for its device and the second it was written in, and passes its check', () => {
    const doc = made()
    expect(doc.note).toEqual({ v: 1, person: keys.ana, domain: 'aleph.example', written_at: '2026-12-24T11:59:30Z' })
    expect(doc.sig).toBe(signAs(INBOX_NOTE_PURPOSE, doc.note, desktop.seed))
    expect(checkInboxNote(doc, keys.ana, NONE)).toEqual({ ok: true, device: keys['ana-desktop'], note: doc.note })
  })

  it('reads the same once a file held it', () => {
    const file = JSON.stringify(made(), null, 2)
    expect(checkInboxNote(JSON.parse(file), keys.ana, NONE)).toMatchObject({ ok: true, device: keys['ana-desktop'] })
  })

  it.each([
    ['a seed that isn’t the proof’s', () => signInboxNote(INPUT, laptop.seed, desktop.proof), 'bad-signature'],
    ['a name that is no domain', () => signInboxNote({ ...INPUT, domain: 'Aleph' }, desktop.seed, desktop.proof), 'malformed'],
  ])('is not made with %s', (_what, make, reason) => {
    expect(make).toThrow(`a reader would refuse the note (${reason})`)
  })
})

describe('what the check of a note refuses', () => {
  it.each<[string, () => unknown, string]>([
    ['the instance changed', () => ({ ...made(), note: { ...made().note, domain: 'pub.example' } }), 'bad-signature'],
    ['a signature changed', () => ({ ...made(), sig: broken(made().sig) }), 'bad-signature'],
    ['a signature under another purpose', () => asItStands('note', 'inbox-read', made().note), 'bad-signature'],
    ['a note of another person’s computer', () => signInboxNote(INPUT, byBea.seed, byBea.proof), 'wrong-person'],
    ['a note that names her, by another person’s computer', () => asItStands('note', INBOX_NOTE_PURPOSE, made().note, byBea), 'wrong-person'],
    ['a note that names another person, by her computer', () => asItStands('note', INBOX_NOTE_PURPOSE, { ...made().note, person: keys.bea }), 'wrong-person'],
    ['a proof for another device', () => ({ ...made(), signer: { ...desktop.proof, device: keys['ana-laptop'] } }), 'wrong-device'],
    ['a proof that is no device statement', () => ({ ...made(), signer: { ...desktop.proof, statement: removalOf('ana', 'ana-desktop') } }), 'bad-statement'],
    ['a version from later', () => asItStands('note', INBOX_NOTE_PURPOSE, { ...made().note, v: 2 }), 'unknown-version'],
    ['a domain that is no domain', () => asItStands('note', INBOX_NOTE_PURPOSE, { ...made().note, domain: 'Aleph' }), 'malformed'],
  ])('refuses %s', (_name, doc, reason) => {
    expect(checkInboxNote(doc(), keys.ana, NONE)).toEqual({ ok: false, reason })
  })

  it('refuses one from a device its person removed, and takes one from their other computer', () => {
    const removals = [removalOf('ana', 'ana-desktop')]
    expect(checkInboxNote(made(), keys.ana, { removals })).toEqual({ ok: false, reason: 'removed' })
    expect(checkInboxNote(signInboxNote(INPUT, laptop.seed, laptop.proof), keys.ana, { removals })).toMatchObject({ ok: true, device: keys['ana-laptop'] })
  })

  it('never throws for what a file holds', () => {
    for (const value of [null, undefined, 7, 'note', [], {}, { note: null, sig: 1, signer: [] }]) {
      expect(checkInboxNote(value, keys.ana, NONE)).toEqual({ ok: false, reason: 'malformed' })
    }
  })
})
