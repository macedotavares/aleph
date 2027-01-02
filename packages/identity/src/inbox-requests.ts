// The two requests a computer signs about an inbox at an instance
// (docs/formats/instance-api.md, The two requests): one to read the inbox of
// its own person, and one to delete an invitation, which the inbox's person
// may ask and the invitation's sender too. Each has a body, a device's
// signature under a purpose of its own and the device's proof, as the
// instance's other documents have. A request is never kept: an instance
// answers each once, which the time and the nonce in its body let it hold, so
// the makers here take both from their caller.

import {
  INBOX_DELETE_PURPOSE,
  INBOX_READ_PURPOSE,
  inboxDeleteProblems,
  inboxReadProblems,
  type DeviceRemoval,
  type InboxDeleteBody,
  type InboxDeleteRequest,
  type InboxReadBody,
  type InboxReadRequest,
  type InboxRequestCheck,
  type PublicKeyHex,
  type SignerProof,
} from '@aleph/shared'
import { stampOf } from './shapes.js'
import { askedIn, checkRequest, held, type Asked, type RequestKind } from './signed-request.js'
import { signAs } from './statements.js'

const READ: RequestKind = { member: 'read', purpose: INBOX_READ_PURPOSE, problems: inboxReadProblems, maySign: (body) => [body['person']] }
const DELETE: RequestKind = {
  member: 'delete',
  purpose: INBOX_DELETE_PURPOSE,
  problems: inboxDeleteProblems,
  maySign: (body) => [body['person'], body['from']],
}

/** A device's request to read the inbox of its own person at the instance at `domain`. Throws when a reader would refuse it. */
export function signInboxRead(input: Asked, deviceSeed: Uint8Array, signer: SignerProof): InboxReadRequest {
  const read: InboxReadBody = askedIn(input)
  const request: InboxReadRequest = { read, sig: signAs(INBOX_READ_PURPOSE, read, deviceSeed), signer }
  held('signInboxRead', checkInboxRead(request, { removals: [] }))
  return request
}

/**
 * Whether `value` is a request to read an inbox that a device of the inbox's own person signed.
 * The checks run in the order `checkRequest` gives, and the first that fails gives the answer.
 * Whether the request is for this instance, in time and new is the instance's to ask. Never throws.
 */
export function checkInboxRead(value: unknown, known: { removals: readonly DeviceRemoval[] }): InboxRequestCheck {
  return checkRequest(value, READ, known.removals)
}

/**
 * A device's request to delete, from `person`'s inbox, the invitation from `from` for `room` that was signed at `sentAt`,
 * a stamp as the invitation holds it. The inbox's person signs it, or the sender to take the invitation back. Throws when
 * a reader would refuse it.
 */
export function signInboxDelete(
  input: Asked & { from: PublicKeyHex; room: PublicKeyHex; sentAt: string },
  deviceSeed: Uint8Array,
  signer: SignerProof,
): InboxDeleteRequest {
  const body: InboxDeleteBody = {
    v: 1,
    domain: input.domain,
    person: input.person,
    from: input.from,
    room: input.room,
    sent_at: input.sentAt,
    asked_at: stampOf(input.askedAt),
    nonce: input.nonce,
  }
  const request: InboxDeleteRequest = { delete: body, sig: signAs(INBOX_DELETE_PURPOSE, body, deviceSeed), signer }
  held('signInboxDelete', checkInboxDelete(request, { removals: [] }))
  return request
}

/**
 * Whether `value` is a request to delete an invitation that a device of the inbox's person, or of the invitation's
 * sender, signed. The checks run in the order `checkRequest` gives. `signer` in the answer says which of the two it
 * was. Never throws.
 */
export function checkInboxDelete(value: unknown, known: { removals: readonly DeviceRemoval[] }): InboxRequestCheck {
  return checkRequest(value, DELETE, known.removals)
}
