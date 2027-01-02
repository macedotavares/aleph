// What an instance's link routes take and answer (docs/formats/instance-api.md, The links): what a
// node's private link opens, kept so that it opens while its owner's computer is off. The node's key
// signed what is kept, and a computer of the owner's signs that it is theirs to keep here.

import type { PublicKeyHex, SignatureHex, SignerProof } from './identity.js'
import type { DigestHex } from './published.js'
import type { LinkAnswer, RoomOpen } from './shared-node.js'

/** The purpose a device signs a write of its person's link under. */
export const LINK_KEEP_PURPOSE = 'link-keep'

/**
 * The body a write of a link signs: `person` keeps, at the instance at `domain`, what the link of their `node` opens.
 * The node's key alone can't say whose the node is, since anyone can make a room that names someone else as its owner.
 */
export interface LinkKeepBody {
  v: 1
  domain: string
  person: PublicKeyHex
  /** The shared node's block id, which the link's address names. */
  node: string
  room: PublicKeyHex
  /** The SHA-256 of the answer's canonical JSON, its signature with it. */
  answer: DigestHex
}
/** A write of a link as it travels, with the documents it keeps beside what the device signed. */
export interface LinkKeep {
  keep: LinkKeepBody
  sig: SignatureHex // by a device of keep.person, purpose 'link-keep'
  signer: SignerProof
  open: RoomOpen
  answer: LinkAnswer
  /** The release's sealed bytes as base64, for an answer that opens one the instance doesn't hold. */
  sealed?: string
}

/** Why the check of such a write refused. */
export type LinkKeepRefusal =
  | 'malformed'
  | 'unknown-version'
  | 'bad-statement'
  | 'wrong-device'
  | 'bad-signature'
  | 'removed'
  | 'wrong-person'
  | 'address-mismatch'
/** The answer of such a check, with the SHA-256 of the signed answer, and the sealed bytes where the write has them. */
export type LinkKeepCheck = { ok: true; device: PublicKeyHex; answer: DigestHex; sealed: Uint8Array | null } | { ok: false; reason: LinkKeepRefusal }

/** The answer of a write: kept, or held already. */
export interface LinkKeepAnswer {
  result: 'stored' | 'unchanged'
}
/** What a link opens, for whoever asks by its address: the room's open, and the answer the node's key signed. */
export interface KeptLinkAnswer {
  open: RoomOpen
  answer: LinkAnswer
}
/** Why what an instance keeps for a link is refused: its room is another than the link's, or a document is no such document, isn't signed by the node's key or is for another address. */
export type KeptLinkRefusal = 'wrong-room' | 'malformed' | 'bad-signature' | 'wrong-address'
export type KeptLinkCheck = { ok: true; kept: KeptLinkAnswer } | { ok: false; reason: KeptLinkRefusal }
/** The sealed bytes of the release a link opens, as base64. Their SHA-256 is the `digest` of the link's answer. */
export interface KeptLinkRelease {
  sealed: string
}
/** Where an instance stands in a room's answers, which it tells the owner whose write it refuses. */
export interface LinkStanding {
  turn: number
  seq: number
  /** The audience the last answer was for. */
  audience: DigestHex
}
