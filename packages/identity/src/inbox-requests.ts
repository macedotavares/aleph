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
  type SignatureHex,
  type SignerProof,
} from '@aleph/shared'
import { signedBodyOf } from './acts-for.js'
import { digestOf, stampOf } from './shapes.js'
import { checkSigned, signAs } from './statements.js'

/** One of the two requests, as its check reads it: the member that holds its body, its purpose, its shape check, and who beside the inbox's person may sign it. */
interface RequestKind {
  member: string
  purpose: string
  problems: (value: unknown) => string[]
  /** The people whose device may sign a request with this body. */
  maySign: (body: Record<string, unknown>) => unknown[]
}

const READ: RequestKind = { member: 'read', purpose: INBOX_READ_PURPOSE, problems: inboxReadProblems, maySign: (body) => [body['person']] }
const DELETE: RequestKind = {
  member: 'delete',
  purpose: INBOX_DELETE_PURPOSE,
  problems: inboxDeleteProblems,
  maySign: (body) => [body['person'], body['from']],
}

/**
 * The steps both checks share, in the order of the instance's other documents: the three of
 * `signedBodyOf` (`malformed`, `unknown-version`, `malformed`), N1's `checkSigned` for the
 * kind's purpose, whose reason comes back as it is, and `wrong-person` when the person who
 * vouches for the device is none the kind lets sign.
 */
function checkRequest(value: unknown, kind: RequestKind, removals: readonly DeviceRemoval[]): InboxRequestCheck {
  const read = signedBodyOf(value, kind)
  if (!read.ok) return read
  const { document, body, canonical } = read
  // The shape check has held `sig`, `signer` and the body's keys to their forms.
  const signer = document['signer'] as SignerProof
  const signed = checkSigned({ purpose: kind.purpose, body, sig: document['sig'] as SignatureHex, signer }, removals)
  if (!signed.ok) return signed
  if (!kind.maySign(body).includes(signed.person)) return { ok: false, reason: 'wrong-person' }
  return { ok: true, person: body['person'] as PublicKeyHex, signer: signed.person, device: signer.device, fingerprint: digestOf(canonical) }
}

/** What both makers take: the instance asked, whose inbox it is, the time in Unix milliseconds, and 64 lowercase hex characters drawn at random for this request. */
interface Asked {
  domain: string
  person: PublicKeyHex
  askedAt: number
  nonce: string
}

/** Throws for a request a reader would refuse, so a maker never hands one out: a seed that doesn't match its proof, a nonce of another form. */
function held(maker: string, check: InboxRequestCheck): void {
  if (!check.ok) throw new Error(`${maker}: an instance would refuse the request (${check.reason}).`)
}

/** A device's request to read the inbox of its own person at the instance at `domain`. Throws when a reader would refuse it. */
export function signInboxRead(input: Asked, deviceSeed: Uint8Array, signer: SignerProof): InboxReadRequest {
  const read: InboxReadBody = { v: 1, domain: input.domain, person: input.person, asked_at: stampOf(input.askedAt), nonce: input.nonce }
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
