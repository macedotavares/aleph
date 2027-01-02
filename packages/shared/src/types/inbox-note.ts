// The note one computer of a person leaves for their others about the
// invitations waiting in the person's inbox (docs/plans/network-1-people.md,
// section 10). It travels in the workspace's folder, one file for each computer
// that writes one. A sender wraps an invitation's key for the computers they
// knew of, so one approved later has no wrap: another of the person's computers
// passes it the key here, in the box the sender would have made. Anyone with
// the folder can write a file in it, so the device that writes a note signs it.
//
// It never holds a node's title, a sender's name or a handle, sealed or not:
// an invitation is named by the hash of its signature, which says nothing to
// someone who reads the folder.

import type { PublicKeyHex, SignatureHex, SignerProof } from './identity.js'

/** The purpose a device signs a note for its person's other computers under. */
export const INBOX_NOTE_PURPOSE = 'inbox-note'
/** The most keys one note holds: as many as the invitations of the fullest inbox an operator can set, for one computer. */
export const MOST_NOTE_KEYS = 1000
/** The most invitations one note says yes to. */
export const MOST_NOTE_YES = 200

/** One invitation's key, passed to one computer. */
export interface InboxNoteKey {
  /** Which invitation: the SHA-256 of its `sig`, as 64 lowercase hex characters. What is hashed is the text of `sig` as the invitation holds it, its 128 hex characters in UTF-8, and not the 64 bytes they stand for. */
  of: string
  /** The computer whose seed opens `box`. */
  to: PublicKeyHex
  /** The invitation's key wrapped for `to` as its sender wraps it: 92 bytes, as base64. */
  box: string
}

/** What the writing device signs. */
export interface InboxNoteBody {
  v: 1
  /** The person whose computers it is for, and whose device wrote it. */
  person: PublicKeyHex
  /** The instance the person's inbox is on, which a new computer has no other way to learn. */
  domain: string
  written_at: string // '2026-12-24T11:59:30Z'
  keys: InboxNoteKey[]
  /** The invitations the person accepted on the computer that wrote this, each by the SHA-256 of its `sig`. */
  yes: string[]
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
