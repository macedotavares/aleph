// The inbox held to what could be done against it (docs/formats/instance-api.md, The inbox): a
// flood from one sender, a full inbox, a barred key, a forged or copied request to read or to
// delete, an oversize invitation, and someone else's inbox. Every name and title is invented.

import { checkInboxRead, makeDeviceStatement, newSeed, publicKeyOf, signAs, signHandleRelease } from '@aleph/identity'
import {
  INBOX_INVITATION_PURPOSE,
  INVITATION_BOX_BYTES,
  INVITATION_DEVICES,
  INVITATION_WRAPS,
  MAX_INVITATION_BYTES,
  type InboxInvitation,
  type PublicKeyHex,
} from '@aleph/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../db/open.js'
import { makeStore } from '../db/store.js'
import { addressOf, claimNames, deleteOf, invitationOf, newInstance, readOf } from '../test-support/documents.js'
import { AT, day, MINUTE, stamp } from '../test-support/instance.js'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, cai, caiLaptop, removalOf, VOUCHED, type Device, type Party } from '../test-support/parties.js'
import { documentIn } from './documents.js'
import { applyHere } from './operator.js'
import type { ServiceResult } from './result.js'

let instance = newInstance()

// Ana and Bea go by a name here, and Cai by none.
beforeEach(() => {
  instance = newInstance()
  claimNames(instance)
})

const refused = (code: string) => ({ ok: false, error: { code } })
const answered = (result: string) => ({ ok: true, value: { result } })

const leave = (invitation: InboxInvitation, at = AT, on = instance) => on.inbox.leave(addressOf(invitation), invitation, at)

/** What a person's inbox holds, as a read by their own computer answers it. */
function inboxOf(person: Party, by: Device, on = instance): InboxInvitation[] {
  const answer: ServiceResult<Uint8Array> = on.inbox.read(person.key, readOf({ person, by }), AT)
  if (!answer.ok) throw new Error(`the inbox could not be read: ${answer.error.code}`)
  return (documentIn(answer.value) as { invitations: InboxInvitation[] }).invitations
}
const anasInbox = (on = instance) => inboxOf(ana, anaDesktop, on)

/** The key of a room nobody has used, as a sender with many nodes has. */
const room = (): PublicKeyHex => publicKeyOf(newSeed())

/** A stranger with one computer, as anyone can make. */
function stranger(): Device {
  const owner = { seed: newSeed(), key: '' }
  owner.key = publicKeyOf(owner.seed)
  const seed = newSeed()
  const key = publicKeyOf(seed)
  return { seed, key, owner, proof: { device: key, statement: makeDeviceStatement(owner.seed, key, VOUCHED) } }
}

/** `invitation` with members of its body changed, signed again by `by` with no check. */
function resigned(invitation: InboxInvitation, over: object, by = beaLaptop): InboxInvitation {
  const body = { ...invitation.invitation, ...over }
  return { invitation: body, sig: signAs(INBOX_INVITATION_PURPOSE, body, by.seed), signer: by.proof }
}

describe('leaving an invitation', () => {
  it('keeps one for each sender and room, the later in place of the earlier', () => {
    const first = invitationOf()
    const later = invitationOf({ at: day(13), title: 'Bookshops to visit in spring' })
    expect(leave(first)).toEqual(answered('stored'))
    expect(leave(first)).toEqual(answered('unchanged'))
    expect(leave(later)).toEqual(answered('stored'))
    expect(leave(first)).toEqual(refused('stale'))
    expect(anasInbox()).toEqual([later])
  })

  it('refuses another invitation of the same second, and keeps the one it holds', () => {
    const first = invitationOf()
    expect(leave(first)).toEqual(answered('stored'))
    expect(leave(invitationOf({ title: 'Another list' }))).toEqual(refused('conflict'))
    expect(anasInbox()).toEqual([first])
  })

  it('serves each invitation as it was verified, the one that arrived first at the top', () => {
    const fromBea = invitationOf()
    const fromCai = invitationOf({ by: caiLaptop, at: day(11) })
    expect(leave(fromBea, AT - MINUTE)).toEqual(answered('stored'))
    expect(leave(fromCai, AT)).toEqual(answered('stored'))
    expect(anasInbox()).toEqual([fromBea, fromCai])
    // A sender of another instance is noted nowhere: only the invitation is kept.
    expect(instance.store.personKnown(cai.key)).toBe(false)
  })

  it('takes none for someone with no name here, and none signed after the clock', () => {
    expect(leave(invitationOf({ to: cai }))).toEqual(refused('not-registered'))
    expect(leave(invitationOf({ at: AT + 10 * MINUTE }))).toEqual(refused('ahead-of-clock'))
    expect(leave(invitationOf({ at: AT + 4 * MINUTE }))).toEqual(answered('stored'))
  })

  it('holds what an invitation names to the path', () => {
    const invitation = invitationOf()
    const address = addressOf(invitation)
    for (const other of [{ person: bea.key }, { from: cai.key }, { room: room() }]) {
      expect(instance.inbox.leave({ ...address, ...other }, invitation, AT)).toEqual(refused('address-mismatch'))
    }
    expect(anasInbox()).toEqual([])
  })

  it('refuses one that names a sender its computer doesn’t sign for, or whose signature fails', () => {
    const invitation = invitationOf()
    const asCai = resigned(invitation, { from: cai.key })
    expect(leave(asCai)).toEqual(refused('wrong-person'))
    expect(leave({ ...invitation, invitation: { ...invitation.invitation, handle: 'cai' } })).toEqual(refused('bad-signature'))
    expect(leave(invitationOf({ by: anaLaptop, to: bea }))).toEqual(answered('stored'))
    instance.signers.storeRemoval({ person: ana.key, device: anaLaptop.key }, removalOf(anaLaptop, day(13)), AT)
    expect(leave(invitationOf({ by: anaLaptop, to: bea, at: day(14) }))).toEqual(refused('removed'))
    expect(anasInbox()).toEqual([])
  })

  it.each([null, 'an invitation', {}, { invitation: {} }])('refuses %j, which has no invitation’s shape', (body) => {
    expect(instance.inbox.leave(addressOf(invitationOf()), body, AT)).toEqual(refused('malformed'))
  })
})

describe('an oversize invitation', () => {
  /** A box of `bytes` bytes that opens as nothing, which only its reader finds out. */
  const boxOf = (bytes: number): string => Buffer.alloc(bytes, 7).toString('base64')

  it('is refused for a box of one byte more than an inbox takes', () => {
    expect(leave(resigned(invitationOf(), { sealed: boxOf(INVITATION_BOX_BYTES) }))).toEqual(answered('stored'))
    expect(leave(resigned(invitationOf({ at: day(13) }), { sealed: boxOf(INVITATION_BOX_BYTES + 1) }))).toEqual(refused('too-large'))
  })

  it('is refused for one wrap more than an inbox takes, and kept with the most', () => {
    // Ana's two computers and fourteen more: with her own key, 17 wraps.
    const most = invitationOf({ devices: [anaDesktop.key, anaLaptop.key, ...Array.from({ length: INVITATION_DEVICES - 2 }, room)] })
    expect(most.invitation.wraps).toHaveLength(INVITATION_WRAPS)
    expect(leave(most)).toEqual(answered('stored'))
    const wraps = [...most.invitation.wraps, { to: room(), box: most.invitation.wraps[1]?.box }]
    expect(leave(resigned(invitationOf({ at: day(13) }), { wraps }))).toEqual(refused('too-large'))
    expect(anasInbox()).toEqual([most])
  })

  it('refuses as malformed two wraps for one key, and wraps with none for the person’s own key', () => {
    const { wraps } = invitationOf().invitation
    expect(leave(resigned(invitationOf(), { wraps: [...wraps, wraps[1]] }))).toEqual(refused('malformed'))
    expect(leave(resigned(invitationOf(), { wraps: wraps.slice(1) }))).toEqual(refused('malformed'))
    expect(leave(resigned(invitationOf(), { wraps: wraps.slice(0, 1) }))).toEqual(answered('stored'))
  })

  it('keeps the fullest invitation the format allows under the limit an instance starts with', () => {
    // 17 wraps, a box of 4,096 bytes, a handle of 32 characters and a domain of 253.
    const { wraps } = invitationOf({ devices: Array.from({ length: INVITATION_DEVICES }, room) }).invitation
    const domain = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`
    const fullest = resigned(invitationOf(), { wraps, sealed: boxOf(INVITATION_BOX_BYTES), handle: 'b'.repeat(32), domain })
    expect(leave(fullest)).toEqual(answered('stored'))
    expect(anasInbox()).toEqual([fullest])
  })

  it('is refused for a document padded past the instance’s limit, though its box is small', () => {
    const padded = resigned(invitationOf(), { note: 'x'.repeat(MAX_INVITATION_BYTES) })
    expect(leave(padded)).toEqual(refused('too-large'))
    instance = newInstance({ invitation_bytes: 2 * MAX_INVITATION_BYTES })
    claimNames(instance)
    expect(leave(padded)).toEqual(answered('stored'))
  })

  it('is refused before its signature is read', () => {
    const padded = resigned(invitationOf(), { note: 'x'.repeat(MAX_INVITATION_BYTES) })
    expect(leave({ ...padded, sig: '0'.repeat(128) })).toEqual(refused('too-large'))
    const { wraps } = invitationOf({ devices: Array.from({ length: INVITATION_DEVICES }, room) }).invitation
    const crowded = resigned(invitationOf(), { wraps: [...wraps, { to: room(), box: wraps[1]?.box }] })
    expect(leave({ ...crowded, sig: '0'.repeat(128) })).toEqual(refused('too-large'))
    expect(anasInbox()).toEqual([])
  })
})

describe('a flood from one sender', () => {
  beforeEach(() => {
    instance = newInstance({ invitations_per_sender: 3 })
    claimNames(instance)
  })

  it('ends at the sender’s count, across every inbox', () => {
    const fromCai = (to = ana) => invitationOf({ room: room(), by: caiLaptop, to })
    for (let sent = 0; sent < 3; sent++) expect(leave(fromCai())).toEqual(answered('stored'))
    expect(leave(fromCai())).toEqual(refused('over-quota'))
    // The count is the sender's on the whole instance: another person's inbox takes no more of them either.
    expect(leave(fromCai(bea))).toEqual(refused('over-quota'))
    expect(anasInbox()).toHaveLength(3)
    expect(inboxOf(bea, beaLaptop)).toEqual([])
    expect(instance.store.invitationsFrom(cai.key)).toBe(3)
    // Another sender is held to a count of their own.
    expect(leave(invitationOf({ room: room() }))).toEqual(answered('stored'))
  })

  it('still takes a later invitation in place of one it holds, and a new one once the sender took one back', () => {
    const first = invitationOf({ room: room() })
    const second = invitationOf({ room: room() })
    for (const invitation of [first, second, invitationOf({ room: room() })]) expect(leave(invitation)).toEqual(answered('stored'))
    expect(leave(invitationOf({ room: first.invitation.room, at: day(13) }))).toEqual(answered('stored'))
    expect(leave(invitationOf({ room: room() }))).toEqual(refused('over-quota'))
    expect(instance.inbox.delete(addressOf(second), deleteOf(second, { by: beaLaptop }), AT)).toEqual(answered('deleted'))
    expect(leave(invitationOf({ room: room() }))).toEqual(answered('stored'))
    expect(instance.store.invitationsFrom(bea.key)).toBe(3)
  })
})

describe('a full inbox', () => {
  beforeEach(() => {
    instance = newInstance({ invitations_per_inbox: 3 })
    claimNames(instance)
  })

  it('takes no new invitation from anyone, and nothing of the refused one is kept', () => {
    for (let sender = 0; sender < 3; sender++) expect(leave(invitationOf({ by: stranger() }))).toEqual(answered('stored'))
    expect(leave(invitationOf({ by: stranger() }))).toEqual(refused('inbox-full'))
    expect(leave(invitationOf())).toEqual(refused('inbox-full'))
    expect(anasInbox()).toHaveLength(3)
    // Another person's inbox has a count of its own.
    expect(leave(invitationOf({ to: bea, by: caiLaptop }))).toEqual(answered('stored'))
  })

  it('takes a later invitation in place of one it holds, and a new one once its person deleted one', () => {
    const fromBea = invitationOf()
    expect(leave(fromBea)).toEqual(answered('stored'))
    for (let sender = 0; sender < 2; sender++) expect(leave(invitationOf({ by: stranger() }))).toEqual(answered('stored'))
    const later = invitationOf({ at: day(13) })
    expect(leave(later)).toEqual(answered('stored'))
    expect(leave(invitationOf({ by: caiLaptop }))).toEqual(refused('inbox-full'))
    expect(instance.inbox.delete(addressOf(later), deleteOf(later), AT)).toEqual(answered('deleted'))
    expect(leave(invitationOf({ by: caiLaptop }))).toEqual(answered('stored'))
  })
})

describe('a barred key', () => {
  it('leaves no invitation, and the ones it left before go when the instance starts with it barred', () => {
    const store = makeStore(openDatabase(':memory:'))
    const before = newInstance({}, store)
    claimNames(before)
    const fromBea = invitationOf()
    const fromCai = invitationOf({ by: caiLaptop })
    for (const invitation of [fromBea, fromCai]) expect(leave(invitation, AT, before)).toEqual(answered('stored'))

    applyHere(store, { do: 'list', list: 'barred', subject: bea.key }, AT)
    const barring = newInstance({}, store, { barredKeys: [bea.key] })
    expect(anasInbox(barring)).toEqual([fromCai])
    expect(leave(invitationOf({ at: day(13) }), AT, barring)).toEqual(refused('barred'))
    expect(leave(invitationOf({ by: caiLaptop, at: day(13) }), AT, barring)).toEqual(answered('stored'))
  })

  it('is told `barred` only for an invitation it signed, and keeps its own inbox', () => {
    instance = newInstance({}, undefined, { barredKeys: [bea.key] })
    claimNames(instance)
    const asBea = resigned(invitationOf({ by: caiLaptop }), { from: bea.key }, caiLaptop)
    expect(leave(asBea)).toEqual(refused('wrong-person'))
    const forBea = invitationOf({ to: bea, by: caiLaptop })
    expect(leave(forBea)).toEqual(answered('stored'))
    expect(inboxOf(bea, beaLaptop)).toEqual([forBea])
  })
})

describe('a forged request', () => {
  const held = invitationOf()
  beforeEach(() => {
    expect(leave(held)).toEqual(answered('stored'))
  })
  const read = (request: unknown, person = ana) => instance.inbox.read(person.key, request, AT)
  const remove = (request: unknown) => instance.inbox.delete(addressOf(held), request, AT)

  it('reads nothing of someone else’s inbox', () => {
    expect(read(readOf({ by: caiLaptop }))).toEqual(refused('wrong-person'))
    // The sender left the invitation, and still reads nothing of the inbox it is in.
    expect(read(readOf({ by: beaLaptop }))).toEqual(refused('wrong-person'))
    // Bea's request for her own inbox, sent to Ana's address.
    expect(read(readOf({ person: bea, by: beaLaptop }))).toEqual(refused('address-mismatch'))
  })

  it('deletes nothing for someone who neither owns the inbox nor sent the invitation', () => {
    expect(remove(deleteOf(held, { by: caiLaptop }))).toEqual(refused('wrong-person'))
    const fromCai = invitationOf({ by: caiLaptop })
    expect(leave(fromCai)).toEqual(answered('stored'))
    // Bea signs for an invitation Cai left: she is neither its sender nor the inbox's person.
    expect(instance.inbox.delete(addressOf(fromCai), deleteOf(fromCai, { by: beaLaptop }), AT)).toEqual(refused('wrong-person'))
    // A request that names one invitation, sent to another's address.
    expect(instance.inbox.delete(addressOf(fromCai), deleteOf(held), AT)).toEqual(refused('address-mismatch'))
    expect(anasInbox()).toEqual([held, fromCai])
  })

  it('is refused when its signature, its proof or its version is wrong', () => {
    const asked = readOf()
    expect(read({ ...asked, read: { ...asked.read, person: bea.key } }, bea)).toEqual(refused('bad-signature'))
    expect(read({ ...asked, signer: { ...asked.signer, device: anaLaptop.key } })).toEqual(refused('wrong-device'))
    expect(read(readOf({ over: { v: 2 } }))).toEqual(refused('unknown-version'))
    expect(read(readOf({ over: { nonce: 'short' } }))).toEqual(refused('malformed'))
    const wiped = deleteOf(held)
    expect(remove({ ...wiped, delete: { ...wiped.delete, sent_at: stamp(13) } })).toEqual(refused('bad-signature'))
    // A request to read signed as one to delete is no request to read.
    expect(read({ read: asked.read, sig: signAs('inbox-delete', asked.read, anaDesktop.seed), signer: anaDesktop.proof })).toEqual(refused('bad-signature'))
    expect(anasInbox()).toEqual([held])
  })

  it('is refused from a computer its person removed, and for another instance', () => {
    instance.signers.storeRemoval({ person: ana.key, device: anaLaptop.key }, removalOf(anaLaptop, day(13)), AT)
    expect(read(readOf({ by: anaLaptop }))).toEqual(refused('removed'))
    expect(remove(deleteOf(held, { by: anaLaptop }))).toEqual(refused('removed'))
    expect(read(readOf({ domain: 'other.example' }))).toEqual(refused('wrong-domain'))
    expect(remove(deleteOf(held, { domain: 'other.example' }))).toEqual(refused('wrong-domain'))
    expect(anasInbox()).toEqual([held])
  })
})

describe('a copied request', () => {
  const held = invitationOf()
  beforeEach(() => {
    expect(leave(held)).toEqual(answered('stored'))
  })

  it('is answered once, to read or to delete', () => {
    const asked = readOf()
    expect(instance.inbox.read(ana.key, asked, AT).ok).toBe(true)
    expect(instance.inbox.read(ana.key, asked, AT)).toEqual(refused('replayed'))
    expect(instance.inbox.read(ana.key, asked, AT + MINUTE)).toEqual(refused('replayed'))
    const wiped = deleteOf(held)
    expect(instance.inbox.delete(addressOf(held), wiped, AT)).toEqual(answered('deleted'))
    // The sender leaves a later one, and the copy of the old request deletes nothing.
    const later = invitationOf({ at: day(13) })
    expect(leave(later)).toEqual(answered('stored'))
    expect(instance.inbox.delete(addressOf(held), wiped, AT)).toEqual(refused('replayed'))
    expect(anasInbox()).toEqual([later])
  })

  it('is refused for its age once five minutes have passed, and its note goes with the next request', () => {
    const asked = readOf()
    const checked = checkInboxRead(asked, { removals: [] })
    const fingerprint = checked.ok ? checked.fingerprint : ''
    expect(instance.inbox.read(ana.key, asked, AT).ok).toBe(true)
    // Noting it again changes nothing, which says the note is there.
    expect(instance.store.noteRequest(fingerprint, stamp(30))).toBe(false)
    expect(instance.inbox.read(ana.key, asked, AT + 6 * MINUTE)).toEqual(refused('expired'))
    expect(instance.inbox.read(ana.key, readOf({ at: AT + 6 * MINUTE }), AT + 6 * MINUTE).ok).toBe(true)
    expect(instance.store.noteRequest(fingerprint, stamp(30))).toBe(true)
  })

  it('is refused when it was signed more than five minutes from the clock, either way', () => {
    expect(instance.inbox.read(ana.key, readOf({ at: AT - 6 * MINUTE }), AT)).toEqual(refused('expired'))
    expect(instance.inbox.read(ana.key, readOf({ at: AT + 6 * MINUTE }), AT)).toEqual(refused('ahead-of-clock'))
    expect(instance.inbox.read(ana.key, readOf({ at: AT - 4 * MINUTE }), AT).ok).toBe(true)
    expect(instance.inbox.read(ana.key, readOf({ at: AT + 4 * MINUTE }), AT).ok).toBe(true)
    expect(instance.inbox.delete(addressOf(held), deleteOf(held, { at: AT - 6 * MINUTE }), AT)).toEqual(refused('expired'))
    expect(anasInbox()).toEqual([held])
  })

  it('that was refused is noted nowhere, so its sender can ask again', () => {
    const early = readOf({ at: AT + 6 * MINUTE })
    expect(instance.inbox.read(ana.key, early, AT)).toEqual(refused('ahead-of-clock'))
    expect(instance.inbox.read(ana.key, early, AT + 2 * MINUTE).ok).toBe(true)
  })
})

describe('a computer that reads its inbox', () => {
  const statementsOf = (person: Party, on = instance) => {
    const listed = on.signers.devicesOf(person.key)
    return listed.ok ? listed.value.statements : []
  }

  it('is listed among its person’s computers from then on, though it signed nothing the instance keeps', () => {
    // Ana's desktop claimed her name. Her laptop has signed nothing here.
    expect(statementsOf(ana)).toEqual([anaDesktop.proof.statement])
    expect(inboxOf(ana, anaLaptop)).toEqual([])
    // Both were first seen at the same second, so the list goes by their keys.
    expect(statementsOf(ana)).toEqual([anaLaptop.proof.statement, anaDesktop.proof.statement])
    // A second read notes nothing more, and the statement counts toward her bytes as every other does.
    const held = instance.store.countHeld(ana.key).bytes
    expect(inboxOf(ana, anaLaptop)).toEqual([])
    expect(statementsOf(ana)).toHaveLength(2)
    expect(instance.store.authorRow(ana.key)?.bytes).toBe(held)
    expect(held).toBeGreaterThan(new TextEncoder().encode(JSON.stringify(anaLaptop.proof.statement)).byteLength)
  })

  it('is noted for no request the instance refused', () => {
    const asked = readOf({ by: anaLaptop, domain: 'other.example' })
    expect(instance.inbox.read(ana.key, asked, AT)).toEqual(refused('wrong-domain'))
    expect(instance.inbox.read(ana.key, readOf({ by: anaLaptop, at: AT - 6 * MINUTE }), AT)).toEqual(refused('expired'))
    expect(instance.inbox.read(ana.key, readOf({ by: caiLaptop }), AT)).toEqual(refused('wrong-person'))
    expect(statementsOf(ana)).toEqual([anaDesktop.proof.statement])
    expect(statementsOf(cai)).toEqual([])
  })

  it('reads all the same when its person’s bytes take no statement more, and is not listed', () => {
    const held = invitationOf()
    expect(leave(held)).toEqual(answered('stored'))
    const full = newInstance({ bytes_per_author: instance.store.countHeld(ana.key).bytes }, instance.store)
    expect(inboxOf(ana, anaLaptop, full)).toEqual([held])
    expect(statementsOf(ana, full)).toEqual([anaDesktop.proof.statement])
    // A computer listed already reads as before.
    expect(inboxOf(ana, anaDesktop, full)).toEqual([held])
  })
})

describe('deleting an invitation', () => {
  it('deletes the one the request names, and leaves a later one that took its place', () => {
    const first = invitationOf()
    const later = invitationOf({ at: day(13) })
    expect(leave(first)).toEqual(answered('stored'))
    expect(leave(later)).toEqual(answered('stored'))
    // Ana's computer read the first, and asks to delete that one.
    expect(instance.inbox.delete(addressOf(first), deleteOf(first), AT)).toEqual(answered('unchanged'))
    expect(anasInbox()).toEqual([later])
    expect(instance.inbox.delete(addressOf(later), deleteOf(later), AT)).toEqual(answered('deleted'))
    expect(instance.inbox.delete(addressOf(later), deleteOf(later), AT)).toEqual(answered('unchanged'))
    expect(anasInbox()).toEqual([])
  })

  it('lets the sender take back what they left, and nothing else', () => {
    const fromBea = invitationOf()
    const fromCai = invitationOf({ by: caiLaptop })
    for (const invitation of [fromBea, fromCai]) expect(leave(invitation)).toEqual(answered('stored'))
    expect(instance.inbox.delete(addressOf(fromBea), deleteOf(fromBea, { by: beaLaptop }), AT)).toEqual(answered('deleted'))
    expect(anasInbox()).toEqual([fromCai])
  })
})

describe('an invitation its person deleted', () => {
  const held = invitationOf()
  const takeBack = (on: typeof instance) => on.inbox.delete(addressOf(held), deleteOf(held, { by: beaLaptop }), AT)

  /** Two instances that hold Bea's invitation in Ana's inbox. On the second, Ana deleted it. */
  function untouchedAndDeleted(): Array<typeof instance> {
    return [false, true].map((deleted) => {
      const on = newInstance()
      claimNames(on)
      expect(leave(held, AT, on)).toEqual(answered('stored'))
      if (deleted) expect(on.inbox.delete(addressOf(held), deleteOf(held), AT)).toEqual(answered('deleted'))
      return on
    })
  }

  // Each is what the sender can send to learn whether the person deleted the invitation, with the answer it gets either way.
  it.each([
    ['the same invitation again', (on: typeof instance) => leave(held, AT, on), answered('unchanged')],
    ['one signed earlier', (on: typeof instance) => leave(invitationOf({ at: day(11) }), AT, on), refused('stale')],
    ['another of the same second', (on: typeof instance) => leave(invitationOf({ title: 'Another list' }), AT, on), refused('conflict')],
    ['one signed later', (on: typeof instance) => leave(invitationOf({ at: day(13) }), AT, on), answered('stored')],
    ['the sender’s own delete', takeBack, answered('deleted')],
    [
      'the sender’s delete of another time',
      (on: typeof instance) => on.inbox.delete(addressOf(held), deleteOf(invitationOf({ at: day(11) }), { by: beaLaptop }), AT),
      answered('unchanged'),
    ],
  ])('answers the sender alike, deleted or not, for %s', (_what, probe, answer) => {
    const [untouched, deleted] = untouchedAndDeleted() as [typeof instance, typeof instance]
    expect(probe(untouched)).toEqual(answer)
    expect(probe(deleted)).toEqual(answer)
  })

  it('answers the sender alike for a second delete and for the invitation left again after it', () => {
    for (const on of untouchedAndDeleted()) {
      expect(takeBack(on)).toEqual(answered('deleted'))
      expect(takeBack(on)).toEqual(answered('unchanged'))
      // The sender took everything back, so the same invitation is new again.
      expect(leave(held, AT, on)).toEqual(answered('stored'))
      expect(anasInbox(on)).toEqual([held])
    }
  })

  it('is served to nobody, and deleting it again changes nothing', () => {
    const [, deleted] = untouchedAndDeleted() as [typeof instance, typeof instance]
    expect(anasInbox(deleted)).toEqual([])
    expect(deleted.inbox.delete(addressOf(held), deleteOf(held), AT)).toEqual(answered('unchanged'))
    expect(deleted.store.invitationAt(ana.key, bea.key, held.invitation.room)).toMatchObject({ sentAt: held.invitation.sent_at, live: 0 })
  })

  it('comes back when its sender signs a later one', () => {
    const [, deleted] = untouchedAndDeleted() as [typeof instance, typeof instance]
    const later = invitationOf({ at: day(13) })
    expect(leave(later, AT, deleted)).toEqual(answered('stored'))
    expect(anasInbox(deleted)).toEqual([later])
    expect(leave(held, AT, deleted)).toEqual(refused('stale'))
  })

  it('frees its place in the inbox and keeps its place in its sender’s count', () => {
    const on = newInstance({ invitations_per_inbox: 2, invitations_per_sender: 2 })
    claimNames(on)
    const second = invitationOf({ room: room() })
    for (const invitation of [held, second]) expect(leave(invitation, AT, on)).toEqual(answered('stored'))
    // Bea has two waiting, the most she may, so another inbox takes no third of hers.
    expect(leave(invitationOf({ room: room(), to: bea }), AT, on)).toEqual(refused('over-quota'))
    expect(on.inbox.delete(addressOf(held), deleteOf(held), AT)).toEqual(answered('deleted'))
    expect([on.store.invitationsIn(ana.key), on.store.invitationsFrom(bea.key)]).toEqual([1, 2])
    // Ana's delete looks to Bea like silence: she is refused a third as before.
    expect(leave(invitationOf({ room: room(), to: bea }), AT, on)).toEqual(refused('over-quota'))
    // The inbox has a place again, for someone else.
    expect(leave(invitationOf({ room: room(), by: caiLaptop }), AT, on)).toEqual(answered('stored'))
    // A later one from Bea in the deleted one's place is new to the inbox, which is full again, and her count stands at two.
    expect(leave(invitationOf({ at: day(13) }), AT, on)).toEqual(refused('inbox-full'))
    expect(on.store.invitationsFrom(bea.key)).toBe(2)
    // Bea's own delete of what was kept frees her place.
    expect(on.inbox.delete(addressOf(held), deleteOf(held, { by: beaLaptop }), AT)).toEqual(answered('deleted'))
    expect(on.store.invitationsFrom(bea.key)).toBe(1)
    expect(leave(invitationOf({ room: room(), to: bea }), AT, on)).toEqual(answered('stored'))
  })

  it('goes whole when its sender is barred', () => {
    const store = makeStore(openDatabase(':memory:'))
    const on = newInstance({}, store)
    claimNames(on)
    expect(leave(held, AT, on)).toEqual(answered('stored'))
    expect(on.inbox.delete(addressOf(held), deleteOf(held), AT)).toEqual(answered('deleted'))
    applyHere(store, { do: 'list', list: 'barred', subject: bea.key }, AT)
    expect(store.invitationAt(ana.key, bea.key, held.invitation.room)).toBeUndefined()
  })
})

describe('an inbox when its person leaves', () => {
  it('goes with their blocks, and none of the three routes answers for them after', () => {
    const held = invitationOf()
    expect(leave(held)).toEqual(answered('stored'))
    const release = signHandleRelease({ domain: 'aleph.example', author: ana.key, releasedAt: day(20) }, anaDesktop.seed, anaDesktop.proof)
    expect(instance.names.leave(ana.key, release, AT).ok).toBe(true)
    expect(instance.store.invitationsIn(ana.key)).toBe(0)
    expect(leave(invitationOf({ at: day(21) }))).toEqual(refused('not-registered'))
    expect(instance.inbox.read(ana.key, readOf(), AT)).toEqual(refused('not-registered'))
    expect(instance.inbox.delete(addressOf(held), deleteOf(held), AT)).toEqual(refused('not-registered'))
    // A request refused so is noted nowhere.
    expect(instance.store.noteRequest('e'.repeat(64), stamp(30))).toBe(true)
  })
})
