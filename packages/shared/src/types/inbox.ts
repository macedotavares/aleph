// The invitation a person's Aleph leaves in another person's inbox at their
// instance (docs/formats/shared-node.md, An invitation in an inbox;
// docs/plans/network.md, section 4). Naming someone in a node grants them in
// its room at once: the invitation is what tells them, on another instance or
// with their Aleph closed. The sender's device signs it. What only the person
// may read (the node's title, the sender's card, where the room is) travels in
// a box sealed under a key made for this one invitation. That key is wrapped
// for the person's key and for each of their computers, because only some of a
// person's computers hold the person's key, and every one of them must be able
// to open what was sent. The sender's handle travels in clear, so the
// instance's operator can hold a sender to limits and bar one.
//
// It never carries a content key, the node's key or a link's secret: those
// reach a member through the room, which the relay opens to nobody the roster
// doesn't name.

import type { PublicKeyHex, SignatureHex, SignerProof } from './identity.js'
import type { SignedProfile } from './published.js'
import type { MemberRole } from './shared-node.js'

/** The purpose a device signs an invitation for an inbox under. */
export const INBOX_INVITATION_PURPOSE = 'inbox-invitation'
/** The most characters of a node's title an invitation shows, counted in code points. A longer one is cut, never refused. */
export const INVITATION_TITLE_CHARS = 200
/** The most bytes of an invitation's sealed box. An instance can't read a title or a name, so it counts bytes. */
export const INVITATION_BOX_BYTES = 4096
/** The most characters of the relay's address an invitation holds. */
export const INVITATION_RELAY_CHARS = 255
/** The most computers of the person an invitation's key is wrapped for, beside the wrap for the person's own key. */
export const INVITATION_DEVICES = 16
/** The most wraps an invitation holds: the one for the person's key, and one for each of `INVITATION_DEVICES` computers. */
export const INVITATION_WRAPS = 1 + INVITATION_DEVICES

/** The key an invitation's box is sealed under, wrapped for one key of the person it is for. */
export interface InvitationWrap {
  /** The key whose seed opens `box`: the person's own, or a computer's of theirs. */
  to: PublicKeyHex
  /** The box of a wrap for `to`, as base64: 92 bytes that hold the 32 bytes of the invitation's key. */
  box: string
}

/** What the sender's device signs, in clear. */
export interface InboxInvitationBody {
  v: 1
  /** The person it is for, whose inbox it is left in. */
  to: PublicKeyHex
  /** The person who shares: the one who vouches for the device that signed. */
  from: PublicKeyHex
  /** The sender's handle and the instance it is on, as the sender states them. Nobody has checked them when the invitation arrives. */
  handle: string
  domain: string
  /** The node's key. An inbox keeps one invitation for each `from` and `room`. */
  room: PublicKeyHex
  /** The invitation's key, wrapped for `to` and for each of that person's computers the sender knew of. No two wraps are for one key. */
  wraps: InvitationWrap[]
  /** A box sealed under the invitation's key, as base64, that holds an `InvitationContent` as canonical JSON. */
  sealed: string
  sent_at: string // '2026-12-23T10:15:00Z'
}

/** An invitation as it travels to an inbox and is kept there. */
export interface InboxInvitation {
  invitation: InboxInvitationBody
  sig: SignatureHex // by a device of invitation.from, purpose 'inbox-invitation'
  signer: SignerProof
}

/** What an invitation's sealed box holds, which only the computers of the person it is for read. */
export interface InvitationContent {
  v: 1
  /** The relay the room is on. */
  relay: string
  /** The shared node's block id, as the room's open names it. */
  node: string
  /** What the grant lets the person do, for the words of the request. The room's roster is what holds. */
  role: MemberRole
  /** The node's name as plain text on one line. */
  title: string
  /** The sender's card. */
  card: SignedProfile
}

/**
 * Why an invitation was refused: its shape, a sealed box or a number of wraps over what an inbox
 * takes, another inbox than the one it is checked for, its device's proof and signature (N1's
 * reasons), or a sender who isn't the person that vouches for the device.
 */
export type InvitationRefusal = 'malformed' | 'too-large' | 'wrong-inbox' | 'bad-statement' | 'wrong-device' | 'bad-signature' | 'removed' | 'wrong-person'
/** The answer of an invitation's check, which needs no secret: who sent it, from which device, under which handle, for which room. */
export type InvitationCheck =
  | { ok: true; from: PublicKeyHex; device: PublicKeyHex; handle: string; domain: string; room: PublicKeyHex }
  | { ok: false; reason: InvitationRefusal }

/**
 * Why an invitation that passed its check didn't open: it holds no wrap for the opener's key
 * (a computer approved after it was made, or a stranger's), its wrap or its box, what the box
 * holds, or the card in it.
 */
export type InvitationOpenRefusal = 'no-wrap' | 'bad-seal' | 'bad-content' | 'bad-card'
/** An invitation opened by a computer of the person it is for. `title` is cleaned and cut to `INVITATION_TITLE_CHARS`, and `cut` says a longer one was sealed. */
export type OpenedInvitation =
  | { ok: true; relay: string; node: string; role: MemberRole; title: string; cut: boolean; card: SignedProfile }
  | { ok: false; reason: InvitationOpenRefusal }
