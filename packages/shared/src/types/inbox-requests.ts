// What an instance's inbox routes take and answer beside the invitation itself
// (`inbox.ts`; docs/formats/instance-api.md, The inbox): the two requests a
// computer signs to read an inbox and to delete from one, the answers of the
// three routes, and the numbers an instance holds an inbox to unless its
// operator sets others. A request is never kept: an instance answers each one
// once, which its time and its nonce let it hold.

import type { PublicKeyHex, SignatureHex, SignerProof } from './identity.js'
import type { InboxInvitation } from './inbox.js'
import type { DigestHex } from './published.js'

/** The purpose a device signs a request to read an inbox under. */
export const INBOX_READ_PURPOSE = 'inbox-read'
/** The purpose a device signs a request to delete an invitation under. */
export const INBOX_DELETE_PURPOSE = 'inbox-delete'
/**
 * The most canonical bytes of one invitation an instance keeps, unless its operator sets another
 * number. The fullest invitation the format allows is 10,177 bytes: a box of 4,096 bytes, 17
 * wraps, a handle of 32 characters and a domain of 253.
 */
export const MAX_INVITATION_BYTES = 12_288
/** The most invitations one inbox holds, unless the operator sets another number, and the most an operator can set: a read answers the whole inbox. */
export const MAX_INVITATIONS_PER_INBOX = 200
export const MOST_INVITATIONS_PER_INBOX = 1000
/** The most invitations one sender's key holds on an instance, across every inbox, unless the operator sets another number. */
export const MAX_INVITATIONS_PER_SENDER = 100

/** The body a request to read an inbox signs. */
export interface InboxReadBody {
  v: 1
  /** The instance asked, so a request made for one is of no use on another. */
  domain: string
  /** Whose inbox it is. */
  person: PublicKeyHex
  asked_at: string // '2026-12-24T11:59:30Z'
  /** 64 lowercase hex characters chosen at random, so two requests of one second are two documents. */
  nonce: string
}
/** A request to read an inbox as it travels. Only a device of `read.person` may sign it. */
export interface InboxReadRequest {
  read: InboxReadBody
  sig: SignatureHex // by a device of read.person, purpose 'inbox-read'
  signer: SignerProof
}

/** The body a request to delete an invitation signs: the one from `from` for `room` that was signed at `sent_at`. */
export interface InboxDeleteBody {
  v: 1
  domain: string
  /** Whose inbox it is. */
  person: PublicKeyHex
  from: PublicKeyHex
  room: PublicKeyHex
  sent_at: string
  asked_at: string
  nonce: string
}
/** A request to delete an invitation as it travels. A device of the inbox's person may sign it, and so may one of the sender. */
export interface InboxDeleteRequest {
  delete: InboxDeleteBody
  sig: SignatureHex // by a device of delete.person or of delete.from, purpose 'inbox-delete'
  signer: SignerProof
}

/** Why the check of a request about an inbox refused: its shape or version, its device's proof and signature (N1's reasons), or a signer the request isn't for. */
export type InboxRequestRefusal = 'malformed' | 'unknown-version' | 'bad-statement' | 'wrong-device' | 'bad-signature' | 'removed' | 'wrong-person'
/** The answer of such a check: whose inbox it is, whose device signed, and the SHA-256 of the body's canonical JSON. */
export type InboxRequestCheck =
  | { ok: true; person: PublicKeyHex; signer: PublicKeyHex; device: PublicKeyHex; fingerprint: DigestHex }
  | { ok: false; reason: InboxRequestRefusal }

/** The answer of an invitation left in an inbox: kept, or already there. */
export interface InvitationAnswer {
  result: 'stored' | 'unchanged'
}
/** A person's inbox: every invitation in it as it was stored, the one that arrived first at the top. */
export interface InboxAnswer {
  invitations: InboxInvitation[]
}
/** The answer of a request to delete: gone, or the inbox held no such invitation. */
export interface InboxDeleteAnswer {
  result: 'deleted' | 'unchanged'
}

/**
 * How long an instance holds a wait for a change in an inbox, in seconds, unless its operator sets
 * another number: under the idle timeout of the common proxies, the lowest of which is 30 seconds
 * (docs/formats/instance-api.md, Waiting for a change). An operator can set up to the most, and a
 * client gives a wait that long and a little more before it gives up.
 */
export const INBOX_WAIT_SECONDS = 25
export const MOST_INBOX_WAIT_SECONDS = 50
/** The most waits one person holds at once, unless the operator sets another number: one for each computer an invitation can be wrapped for. */
export const INBOX_WAITS_PER_PERSON = 16
export const MOST_INBOX_WAITS_PER_PERSON = 1000
/**
 * The answer of a wait: the inbox changed, or nothing changed in the wait's time. `mark` is the
 * number the instance raises with each change to the inbox, which the next wait names as `after`.
 */
export interface InboxWaitAnswer {
  result: 'changed' | 'quiet'
  mark: number
}
