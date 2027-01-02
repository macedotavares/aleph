// The note one computer of a person leaves for their others about the
// person's inbox (docs/plans/network-1-people.md, section 10): the instance it
// is on, which a computer approved with the code words has no other way to
// learn. It travels in the workspace's folder, one file for each computer that
// writes one. Anyone with the folder can write a file in it, so the device that
// writes a note signs it.
//
// It never holds a node's title, a sender's name or a handle, so someone who
// reads the folder learns the instance and nothing of what was shared.

import type { PublicKeyHex, SignatureHex, SignerProof } from './identity.js'

/** The purpose a device signs a note for its person's other computers under. */
export const INBOX_NOTE_PURPOSE = 'inbox-note'

/** What the writing device signs. */
export interface InboxNoteBody {
  v: 1
  /** The person whose computers it is for, and whose device wrote it. */
  person: PublicKeyHex
  /** The instance the person's inbox is on, which a new computer has no other way to learn. */
  domain: string
  written_at: string // '2026-12-24T11:59:30Z'
}

/** A note as the folder holds it. */
export interface InboxNote {
  note: InboxNoteBody
  sig: SignatureHex // by a device of note.person, purpose 'inbox-note'
  signer: SignerProof
}

/** Why a note was refused: its shape or version, its device's proof and signature (N1's reasons), or another person than the one whose computer reads it. */
export type InboxNoteRefusal = 'malformed' | 'unknown-version' | 'bad-statement' | 'wrong-device' | 'bad-signature' | 'removed' | 'wrong-person'
/** The answer of a note's check: the device that wrote it, and what it says. */
export type InboxNoteCheck = { ok: true; device: PublicKeyHex; note: InboxNoteBody } | { ok: false; reason: InboxNoteRefusal }
