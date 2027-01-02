// The note a person's computers leave each other about the invitations in the
// person's inbox (docs/plans/network-1-people.md, section 10): how a computer
// signs one, and how another decides whether to take it. A note is read from
// the workspace's folder, where anyone who has the folder can write a file, so
// a reader takes one only from a device its own person vouches for. What a
// passed key opens is `inbox.ts`'s to say: a false one opens nothing.

import {
  INBOX_NOTE_PURPOSE,
  inboxNoteProblems,
  type DeviceRemoval,
  type InboxNote,
  type InboxNoteBody,
  type InboxNoteCheck,
  type InboxNoteKey,
  type PublicKeyHex,
  type SignatureHex,
  type SignerProof,
} from '@aleph/shared'
import { signedBodyOf } from './acts-for.js'
import { stampOf } from './shapes.js'
import { checkSigned, signAs } from './statements.js'

/** What a computer says to its person's others. `at` is the time in Unix milliseconds. */
export interface InboxNoteInput {
  domain: string
  keys: readonly InboxNoteKey[]
  yes: readonly string[]
  at: number
}

/** A device's note for its person's other computers. The person is the one who vouches for the device. Throws for a note a reader would refuse, so a maker never hands one out. */
export function signInboxNote(input: InboxNoteInput, deviceSeed: Uint8Array, signer: SignerProof): InboxNote {
  const person = signer.statement.issuer
  const note: InboxNoteBody = { v: 1, person, domain: input.domain, written_at: stampOf(input.at), keys: [...input.keys], yes: [...input.yes] }
  const doc: InboxNote = { note, sig: signAs(INBOX_NOTE_PURPOSE, note, deviceSeed), signer }
  const check = checkInboxNote(doc, person, { removals: [] })
  if (!check.ok) throw new Error(`signInboxNote: a reader would refuse the note (${check.reason}).`)
  return doc
}

/**
 * Whether `value` is a note that a device of `person` signed for that person's computers. The
 * checks run in this order, and the first that fails gives the answer: the three steps of
 * `signedBodyOf` (`malformed`, `unknown-version`, `malformed`); N1's `checkSigned` for the
 * purpose `inbox-note`, with `known.removals`, whose reason comes back as it is; and
 * `wrong-person` when the person who vouches for the device, or the one the note names, isn't
 * `person`. Whether the file it came from is that device's own is the reader's to ask, which
 * `device` lets it do. Never throws.
 */
export function checkInboxNote(value: unknown, person: PublicKeyHex, known: { removals: readonly DeviceRemoval[] }): InboxNoteCheck {
  const read = signedBodyOf(value, { member: 'note', problems: inboxNoteProblems })
  if (!read.ok) return read
  // The shape check has held the body, `sig` and `signer` to their forms.
  const { note, sig, signer } = read.document as { note: InboxNoteBody; sig: SignatureHex; signer: SignerProof }
  const signed = checkSigned({ purpose: INBOX_NOTE_PURPOSE, body: note, sig, signer }, known.removals)
  if (!signed.ok) return signed
  if (signed.person !== person || note.person !== person) return { ok: false, reason: 'wrong-person' }
  return { ok: true, device: signer.device, note }
}
