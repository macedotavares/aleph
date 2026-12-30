// The inbox each person with a name here has (docs/formats/instance-api.md, The inbox): the
// invitations to shared nodes that others leave in it, which the person reads and deletes.
// Anyone may leave one, so what an inbox costs is held by the size of an invitation (its bytes,
// its box's and the number of its wraps), a count for each inbox and one for each sender's key,
// and the keys the operator barred. Reading and
// deleting take a request a device signs. A request is answered once: its fingerprint is noted
// until its time has passed, so a copy of one is refused while it is fresh and after. A read
// notes the statement of the computer that signed it, so that a computer which only reads its
// inbox is listed among its person's (`readDevices`) and the next invitation is wrapped for it.
//
// A sender must not learn from the instance that the person deleted an invitation, since a
// decline and a block both leave "hasn't accepted yet" with the sender
// (docs/plans/network-1-people.md). So the person's delete drops the document and keeps when the
// invitation was signed and its fingerprint, and the sender is answered from those as before.

import { canonicalJson, checkInboxDelete, checkInboxInvitation, checkInboxRead, fingerprintOfCanonical, stampOf, timeOf } from '@aleph/identity'
import {
  CLOCK_SKEW_MS,
  inboxInvitationProblems,
  invitationFits,
  type InboxDeleteAnswer,
  type InboxDeleteRequest,
  type InboxInvitation,
  type InboxReadRequest,
  type InboxRequestCheck,
  type InstanceErrorCode,
  type InvitationAnswer,
  type InvitationRefusal,
  type PublicKeyHex,
} from '@aleph/shared'
import type { Store } from '../db/store.js'
import { aheadOfClock, storable } from './documents.js'
import { currentOf } from './handles.js'
import { accept, refuse, type ServiceResult } from './result.js'
import type { InstanceSettings } from './settings.js'
import type { Signers } from './signers.js'

interface Services {
  store: Store
  signers: Signers
  settings: InstanceSettings
}

/** One invitation's address: whose inbox, who sent it and for which room. */
interface InvitationAddress {
  person: PublicKeyHex
  from: PublicKeyHex
  room: PublicKeyHex
}

/** The check's reason as the instance answers it. The path's person is the inbox, so another inbox is another address. */
const codeOf = (reason: InvitationRefusal): InstanceErrorCode => (reason === 'wrong-inbox' ? 'address-mismatch' : reason)

/** What an invitation that passed its checks does to the inbox, inside one transaction. */
function keep({ store, settings }: Services, signed: InboxInvitation, document: Uint8Array, at: number): ServiceResult<InvitationAnswer> {
  const { to: person, from: sender, room, sent_at: sentAt, handle, domain } = signed.invitation
  if (currentOf(store, person) === undefined) return refuse('not-registered')
  const fingerprint = fingerprintOfCanonical(canonicalJson(signed.invitation))
  const held = store.invitationAt(person, sender, room)
  // Times in the wire's form sort as text.
  if (held !== undefined && sentAt < held.sentAt) return refuse('stale')
  if (held?.sentAt === sentAt) return held.fingerprint === fingerprint ? accept({ result: 'unchanged' }) : refuse('conflict')
  store.putInvitation({ person, sender, room, sentAt, fingerprint, handle, domain, document, receivedAt: stampOf(at) })
  // One that took another's place raised neither count. One whose person deleted it held its sender's place and none in the
  // inbox, so its successor is new to the inbox alone, and the sender's count, checked again, stands as it was.
  if (held?.live !== 1) {
    if (store.invitationsIn(person) > settings.limits.invitations_per_inbox) return refuse('inbox-full')
    if (store.invitationsFrom(sender) > settings.limits.invitations_per_sender) return refuse('over-quota')
  }
  return accept({ result: 'stored' })
}

/**
 * The invitation `body` for the address in the path. The checks run in this order: its shape
 * (`malformed`); its size, the whole document, the sealed box and the number of wraps, before
 * any signature is read (`too-large`); what it names against the path (`address-mismatch`); the invitation's own check,
 * with the removals held for the sender; the clock (`ahead-of-clock`); and the keys the operator
 * barred (`barred`).
 */
function leaveInvitation(services: Services, path: InvitationAddress, body: unknown, at: number): ServiceResult<InvitationAnswer> {
  const { store, signers, settings } = services
  if (inboxInvitationProblems(body).length > 0) return refuse('malformed')
  const signed = body as InboxInvitation
  const kept = storable(signed, settings.limits.invitation_bytes)
  if (!kept.ok) return kept
  const { to, from, room, sent_at: sentAt } = signed.invitation
  if (!invitationFits(signed.invitation)) return refuse('too-large')
  if (to !== path.person || from !== path.from || room !== path.room) return refuse('address-mismatch')
  const checked = checkInboxInvitation(signed, path.person, { removals: signers.removalsFor(signed) })
  if (!checked.ok) return refuse(codeOf(checked.reason))
  if (aheadOfClock(sentAt, at)) return refuse('ahead-of-clock')
  if (settings.barredKeys.includes(from)) return refuse('barred')
  return store.transaction(() => keep(services, signed, kept.value, at))
}

/** What a request names beside its check's answer: the instance it was made for and when it was signed. */
interface Asked {
  domain: string
  asked_at: string
}

/**
 * Holds a request that passed its check to this instance and to now, then runs `answer` in one
 * transaction, once: `wrong-domain`, then `ahead-of-clock` and `expired` for a time more than
 * five minutes off the clock either way, then, inside the transaction, `not-registered` for an
 * inbox nobody has here and `replayed` for a request already answered. The note of a request is
 * kept until its time passes, and the notes whose time has passed go with each new one.
 */
function once<T>(
  { store, settings }: Services,
  checked: Extract<InboxRequestCheck, { ok: true }>,
  asked: Asked,
  at: number,
  answer: () => T,
): ServiceResult<T> {
  if (asked.domain !== settings.domain) return refuse('wrong-domain')
  if (aheadOfClock(asked.asked_at, at)) return refuse('ahead-of-clock')
  // The shape check held the time to the wire's form.
  const until = (timeOf(asked.asked_at) ?? 0) + CLOCK_SKEW_MS
  if (until < at) return refuse('expired')
  return store.transaction(() => {
    if (currentOf(store, checked.person) === undefined) return refuse('not-registered')
    store.forgetRequests(stampOf(at))
    if (!store.noteRequest(checked.fingerprint, stampOf(until))) return refuse('replayed')
    return accept(answer())
  })
}

/** The body of `InboxAnswer`, made by joining the stored invitations, so that each is served as the bytes it was verified as. */
function inboxBytes(documents: readonly Uint8Array[]): Uint8Array {
  const listed = documents.flatMap((document, at) => (at === 0 ? [document] : [Buffer.from(','), document]))
  return Buffer.concat([Buffer.from('{"invitations":['), ...listed, Buffer.from(']}')])
}

/** The inbox of the person in the path, for a request to read that a device of theirs signed. */
function readInbox(services: Services, person: PublicKeyHex, body: unknown, at: number): ServiceResult<Uint8Array> {
  const { store, signers } = services
  const checked = checkInboxRead(body, { removals: signers.removalsFor(body) })
  if (!checked.ok) return refuse(checked.reason)
  const { read, signer } = body as InboxReadRequest
  if (read.person !== person) return refuse('address-mismatch')
  return once(services, checked, read, at, () => {
    // A computer that only reads signs nothing the instance keeps, and would be listed for no sender to wrap for.
    signers.noteReader(signer, at)
    return inboxBytes(store.inboxOf(person))
  })
}

/**
 * Deletes the invitation the request names, for the inbox's person or for its sender. The person's
 * delete leaves when it was signed and its fingerprint, and answers `unchanged` for one deleted
 * before. The sender's takes everything, and answers `deleted` for one the person deleted before
 * too, as it would had the person done nothing. One the inbox never held answers `unchanged`.
 */
function deleteInvitation(services: Services, path: InvitationAddress, body: unknown, at: number): ServiceResult<InboxDeleteAnswer> {
  const { store, signers } = services
  const checked = checkInboxDelete(body, { removals: signers.removalsFor(body) })
  if (!checked.ok) return refuse(checked.reason)
  const { delete: named } = body as InboxDeleteRequest
  if (named.person !== path.person || named.from !== path.from || named.room !== path.room) return refuse('address-mismatch')
  return once(services, checked, named, at, (): InboxDeleteAnswer => {
    const act = checked.signer === named.from ? store.deleteInvitation : store.dropInvitation
    const deleted = act(named.person, named.from, named.room, named.sent_at)
    return { result: deleted ? 'deleted' : 'unchanged' }
  })
}

/** `at` is the clock's time in milliseconds. Making it deletes the invitations left by the keys the operator barred since. */
export function makeInbox(store: Store, signers: Signers, settings: InstanceSettings) {
  const services: Services = { store, signers, settings }
  for (const key of settings.barredKeys) store.deleteInvitationsFrom(key)
  return {
    leave: (path: InvitationAddress, body: unknown, at: number) => leaveInvitation(services, path, body, at),
    read: (person: PublicKeyHex, body: unknown, at: number) => readInbox(services, person, body, at),
    delete: (path: InvitationAddress, body: unknown, at: number) => deleteInvitation(services, path, body, at),
  }
}
