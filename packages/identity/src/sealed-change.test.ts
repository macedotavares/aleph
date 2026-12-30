import type { Roster } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { signChange } from './change.js'
import { checkRecord, newEpochKey, openChange, openFrom, sealChange, sealFor } from './sealed-change.js'
import { keys, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// A shared node's record (D20, D21, D29): sealed by one device under the epoch's content key, in
// N2's envelope of the sealed bytes, checked without the key by the relay and opened by members.

const ROOM = keys.bookshops
const by = (person: PartyName, device: PartyName) => ({ seed: seeds[device], proof: proofOf(person, device) })
const anaDesktop = by('ana', 'ana-desktop')
const anaLaptop = by('ana', 'ana-laptop')
const beaLaptop = by('bea', 'bea-laptop')
const caiLaptop = by('cai', 'cai-laptop')

const epoch0 = newEpochKey()
const epoch1 = newEpochKey()
const update = new TextEncoder().encode('Book the ferry on Friday')
const roster: Roster = {
  room: ROOM,
  node: '019b4f2a-7c00-7000-8000-000000000005',
  owner: keys.ana,
  epoch: 0,
  seq: 2,
  members: [
    { person: keys.ana, role: 'edit', seq: 0, since: '2026-12-23T10:00:00Z', accepted: true },
    { person: keys.bea, role: 'edit', seq: 1, since: '2026-12-23T10:05:00Z', accepted: true },
    { person: keys.cai, role: 'view', seq: 2, since: '2026-12-23T10:05:00Z', accepted: true },
  ],
}
const known = { removals: [], roster }
const input = { room: ROOM, author: keys.ana, epoch: 0, kind: 'update' as const, peer: '42', bytes: update }
const record = sealChange(input, epoch0, anaDesktop.seed, anaDesktop.proof)

describe('sealChange and openChange', () => {
  it('open after seal, giving back the bytes and what the record says of itself', () => {
    expect(openChange(record.signed, record.sealed, epoch0, known)).toEqual({
      ok: true,
      author: keys.ana,
      device: keys['ana-desktop'],
      epoch: 0,
      kind: 'update',
      peer: '42',
      bytes: update,
    })
  })

  it('sign the digest of the sealed bytes, with the epoch, the kind and the peer, and never the plain bytes', () => {
    const { change } = record.signed
    expect(change).toMatchObject({ v: 1, room: ROOM, author: keys.ana, epoch: 0, kind: 'update', peer: '42' })
    expect(Buffer.from(record.sealed).includes(Buffer.from(update))).toBe(false)
    expect(record.sealed.length).toBe(12 + update.length + 16)
  })

  it('seal a checkpoint as an update, and a reader tells them apart by the kind', () => {
    const checkpoint = sealChange({ ...input, kind: 'checkpoint' }, epoch0, anaDesktop.seed, anaDesktop.proof)
    expect(openChange(checkpoint.signed, checkpoint.sealed, epoch0, known)).toMatchObject({ ok: true, kind: 'checkpoint' })
  })

  it('answer bad-seal for a wrong epoch key', () => {
    expect(openChange(record.signed, record.sealed, epoch1, known)).toEqual({ ok: false, reason: 'bad-seal' })
    expect(openChange(record.signed, record.sealed, new Uint8Array(16), known)).toEqual({ ok: false, reason: 'bad-seal' })
  })

  it('answer bad-digest for a changed byte, before any key is tried', () => {
    for (const at of [0, 12, record.sealed.length - 1]) {
      const changed = Uint8Array.from(record.sealed)
      changed[at] = (changed[at] ?? 0) ^ 1
      expect(openChange(record.signed, changed, epoch0, known), `byte ${at}`).toEqual({ ok: false, reason: 'bad-digest' })
    }
  })

  it('answer bad-seal for sealed bytes another device of the person signs again, since each device seals under its own key', () => {
    const resigned = signChange({ room: ROOM, author: keys.ana, bytes: record.sealed, epoch: 0, kind: 'update', peer: '42' }, anaLaptop.seed, anaLaptop.proof)
    expect(checkRecord(resigned, record.sealed, known)).toMatchObject({ ok: true })
    expect(openChange(resigned, record.sealed, epoch0, known)).toEqual({ ok: false, reason: 'bad-seal' })
  })

  it('answer removed for a removed device, whatever its seal', () => {
    const byLaptop = sealChange(input, epoch0, anaLaptop.seed, anaLaptop.proof)
    expect(openChange(byLaptop.signed, byLaptop.sealed, epoch0, known)).toMatchObject({ ok: true })
    expect(openChange(byLaptop.signed, byLaptop.sealed, epoch0, { ...known, removals: [removalOf('ana', 'ana-laptop')] })).toEqual({
      ok: false,
      reason: 'removed',
    })
  })

  it('throw on the author’s side for an author who isn’t the proof’s person, and for a peer out of form', () => {
    expect(() => sealChange({ ...input, author: keys.bea }, epoch0, anaDesktop.seed, anaDesktop.proof)).toThrow('wrong-author')
    expect(() => sealChange({ ...input, peer: '042' }, epoch0, anaDesktop.seed, anaDesktop.proof)).toThrow('sealChange: a peer is a 64-bit number in decimal.')
  })
})

describe('checkRecord', () => {
  it('passes a member’s record with no key, as the relay checks it', () => {
    const byBea = sealChange({ ...input, author: keys.bea }, epoch0, beaLaptop.seed, beaLaptop.proof)
    expect(checkRecord(byBea.signed, byBea.sealed, known)).toEqual({
      ok: true,
      author: keys.bea,
      device: keys['bea-laptop'],
      epoch: 0,
      kind: 'update',
      peer: '42',
    })
  })

  it('answers not-editor for a member who can view, and not-member for a person off the roster', () => {
    const byCai = sealChange({ ...input, author: keys.cai }, epoch0, caiLaptop.seed, caiLaptop.proof)
    expect(checkRecord(byCai.signed, byCai.sealed, known)).toEqual({ ok: false, reason: 'not-editor' })
    const withoutCai = { ...roster, members: roster.members.filter((member) => member.person !== keys.cai) }
    expect(checkRecord(byCai.signed, byCai.sealed, { removals: [], roster: withoutCai })).toEqual({ ok: false, reason: 'not-member' })
  })

  it('answers stale-epoch for a record older than the room’s epoch, and unknown-epoch for one newer', () => {
    expect(checkRecord(record.signed, record.sealed, { removals: [], roster: { ...roster, epoch: 1 } })).toEqual({ ok: false, reason: 'stale-epoch' })
    const ahead = sealChange({ ...input, epoch: 2 }, epoch1, anaDesktop.seed, anaDesktop.proof)
    expect(checkRecord(ahead.signed, ahead.sealed, known)).toEqual({ ok: false, reason: 'unknown-epoch' })
  })

  it('answers wrong-room for another room’s roster', () => {
    expect(checkRecord(record.signed, record.sealed, { removals: [], roster: { ...roster, room: keys.cai } })).toEqual({ ok: false, reason: 'wrong-room' })
  })

  it('answers malformed for an N2 change with none of a record’s three fields, and for a field out of form', () => {
    const plain = signChange({ room: ROOM, author: keys.ana, bytes: record.sealed }, anaDesktop.seed, anaDesktop.proof)
    expect(checkRecord(plain, record.sealed, known)).toEqual({ ok: false, reason: 'malformed' })
    expect(checkRecord({ ...record.signed, change: { ...record.signed.change, kind: 'snapshot' } }, record.sealed, known)).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it.each([null, 'record', [], {}])('answers malformed for %j, and never throws', (value) => {
    expect(checkRecord(value, record.sealed, known)).toEqual({ ok: false, reason: 'malformed' })
  })
})

describe('sealFor and openFrom', () => {
  it('open at the place the bytes were sealed, and at no other device, room or key', () => {
    const place = { epochKey: epoch0, room: ROOM, device: keys['bea-laptop'] }
    const sealed = sealFor(place, update)
    expect(openFrom(place, sealed)).toEqual(update)
    expect(openFrom({ ...place, device: keys['ana-desktop'] }, sealed)).toBeNull()
    expect(openFrom({ ...place, room: keys.cai }, sealed)).toBeNull()
    expect(openFrom({ ...place, epochKey: epoch1 }, sealed)).toBeNull()
  })

  it('refuse a place that isn’t one', () => {
    expect(() => sealFor({ epochKey: new Uint8Array(31), room: ROOM, device: keys.bea }, update)).toThrow('A content key is 32 bytes.')
    expect(() => sealFor({ epochKey: epoch0, room: 'trip-plan', device: keys.bea }, update)).toThrow('A room and a device are 64 lowercase hex characters.')
  })
})
