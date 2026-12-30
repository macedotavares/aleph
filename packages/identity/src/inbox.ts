// The invitation a person's Aleph leaves in another person's inbox at their
// instance (docs/formats/shared-node.md, An invitation in an inbox): how it
// is made, how anyone checks it with no secret, and how the person it is for
// opens it. The sender's device signs the body, which names the recipient, the
// sender, the sender's handle and the room in clear. The node's title, the
// sender's card and where the room is travel in a sealed box for the
// recipient's person key, made as a wrap's box is with an info of its own
// (`aleph-inbox-v1`), so it opens as nothing else and nothing else opens as it.
//
// It holds no content key, no key of the node and no secret of a link. The
// grant and the wrap that make the person a member are in the room's log, and
// the relay opens the room to nobody the roster doesn't name.

import {
  INBOX_INVITATION_PURPOSE,
  inboxInvitationProblems,
  invitationBoxFits,
  invitationContentProblems,
  invitationTitle,
  type DeviceRemoval,
  type InboxInvitation,
  type InboxInvitationBody,
  type InvitationCheck,
  type InvitationContent,
  type MemberRole,
  type OpenedInvitation,
  type PublicKeyHex,
  type SignedProfile,
  type SignerProof,
} from '@aleph/shared'
import { INBOX_INFO, openWrap, wrapFor, wrapWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { checkSignedProfile } from './profile.js'
import { stampOf } from './shapes.js'
import { checkSigned, signAs } from './statements.js'

/** What a sender's Aleph puts in an invitation. `title` is the node's name as the sender reads it: the maker cleans and cuts it. */
export interface InvitationInput {
  /** The person it is for. */
  to: PublicKeyHex
  /** The sender's handle and the instance it is on. */
  handle: string
  domain: string
  /** The node's key, and the relay its room is on. */
  room: PublicKeyHex
  relay: string
  /** The shared node's block id. */
  node: string
  role: MemberRole
  title: string
  /** The sender's own signed card. */
  card: SignedProfile
  at: number
}

/** Whether `card` passes the card's check and is a card of `person`. */
function isCardOf(card: unknown, person: PublicKeyHex, removals: readonly DeviceRemoval[]): boolean {
  const check = checkSignedProfile(card, { removals })
  return check.ok && check.author === person
}

/** Seals `bytes` for a person's key: `wrapFor` with the inbox's info, or `wrapWith` for the vectors' fixed boxes. */
type Seal = (to: PublicKeyHex, bytes: Uint8Array) => Uint8Array

function invitationSealedBy(seal: Seal, input: InvitationInput, deviceSeed: Uint8Array, signer: SignerProof): InboxInvitation {
  const content: InvitationContent = {
    v: 1,
    relay: input.relay,
    node: input.node,
    role: input.role,
    title: invitationTitle(input.title).title,
    card: input.card,
  }
  const problems = invitationContentProblems(content)
  if (problems.length > 0) throw new Error(`makeInboxInvitation: ${problems.join('; ')}.`)
  if (!isCardOf(input.card, signer.statement.issuer, [])) throw new Error('makeInboxInvitation: the card is not a card of the sender that a reader would take.')
  const box = seal(input.to, new Uint8Array(Buffer.from(canonicalJson(content), 'utf8')))
  const invitation: InboxInvitationBody = {
    v: 1,
    to: input.to,
    from: signer.statement.issuer,
    handle: input.handle,
    domain: input.domain,
    room: input.room,
    sealed: Buffer.from(box).toString('base64'),
    sent_at: stampOf(input.at),
  }
  const doc: InboxInvitation = { invitation, sig: signAs(INBOX_INVITATION_PURPOSE, invitation, deviceSeed), signer }
  const check = checkInboxInvitation(doc, input.to, { removals: [] })
  if (!check.ok) throw new Error(`makeInboxInvitation: a reader would refuse the invitation (${check.reason}).`)
  return doc
}

/**
 * An invitation for `input.to`'s inbox, signed with the sender's device seed. The title is cleaned
 * and cut to 200 characters before it is sealed (`invitationTitle`), and the card is the sender's
 * own. Throws for what a reader would refuse, so a maker never hands out such a one.
 */
export function makeInboxInvitation(input: InvitationInput, deviceSeed: Uint8Array, signer: SignerProof): InboxInvitation {
  return invitationSealedBy((to, bytes) => wrapFor(to, bytes, INBOX_INFO), input, deviceSeed, signer)
}

/** `makeInboxInvitation` with the box's one-time secret and nonce given, for the vectors. Exported from no index. */
export function makeInboxInvitationWith(
  input: InvitationInput,
  deviceSeed: Uint8Array,
  signer: SignerProof,
  fixed: { oneTime: Uint8Array; nonce: Uint8Array },
): InboxInvitation {
  return invitationSealedBy((to, bytes) => wrapWith(to, bytes, fixed.oneTime, fixed.nonce, INBOX_INFO), input, deviceSeed, signer)
}

/**
 * Whether `doc` is an invitation an inbox keeps, and who sent it. It needs no secret, so the
 * instance runs it before it keeps one and the person's Aleph runs it again. The checks run in
 * this order, and the first that fails gives the answer:
 * 1. its shape is an invitation's (`malformed`);
 * 2. its sealed box is at most 4,096 bytes (`too-large`);
 * 3. it is for `inbox`, the person whose inbox it is (`wrong-inbox`);
 * 4. N1's `checkSigned` passes for the purpose `inbox-invitation`, with `known.removals`, and its
 *    reason comes back as it is; `from` is the person who vouches for the device (`wrong-person`).
 * The handle and the domain are answered as the sender stated them: whether that handle is the
 * key `from` is the handle's instance's to say. Never throws, because the value arrives from anyone.
 */
export function checkInboxInvitation(doc: unknown, inbox: PublicKeyHex, known: { removals: readonly DeviceRemoval[] }): InvitationCheck {
  if (inboxInvitationProblems(doc).length > 0) return { ok: false, reason: 'malformed' }
  const { invitation, sig, signer } = doc as InboxInvitation
  if (!invitationBoxFits(invitation.sealed)) return { ok: false, reason: 'too-large' }
  if (invitation.to !== inbox) return { ok: false, reason: 'wrong-inbox' }
  const signed = checkSigned({ purpose: INBOX_INVITATION_PURPOSE, body: invitation, sig, signer }, known.removals)
  if (!signed.ok) return signed
  if (invitation.from !== signed.person) return { ok: false, reason: 'wrong-person' }
  return { ok: true, from: invitation.from, device: signer.device, handle: invitation.handle, domain: invitation.domain, room: invitation.room }
}

/** What a box's bytes hold, read as JSON in UTF-8, or null for bytes that are neither. */
function contentOf(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // why: bytes that are no UTF-8, or no JSON, hold no content; the caller answers `bad-content`.
    return null
  }
}

/**
 * What an invitation says to the person it is for, opened with `seed`, the seed of the key it
 * names as `to`. `doc` passed `checkInboxInvitation` already. The first step that fails gives
 * the answer:
 * 1. the box opens with `seed`, for the inbox's info (`bad-seal`);
 * 2. what it holds is JSON in UTF-8 of the content's shape (`bad-content`);
 * 3. the card passes `checkSignedProfile` with `known.removals` and is a card of `from`
 *    (`bad-card`); a card whose name is past 64 characters fails that check.
 * The title is then cleaned and cut to 200 characters, whatever the sender sealed, and `cut`
 * says a longer one was there. Never throws.
 */
export function openInboxInvitation(doc: InboxInvitation, seed: Uint8Array, known: { removals: readonly DeviceRemoval[] }): OpenedInvitation {
  const opened = openWrap(seed, new Uint8Array(Buffer.from(doc.invitation.sealed, 'base64')), INBOX_INFO)
  if (opened === null) return { ok: false, reason: 'bad-seal' }
  const content = contentOf(opened)
  if (invitationContentProblems(content).length > 0) return { ok: false, reason: 'bad-content' }
  const { relay, node, role, title, card } = content as InvitationContent
  if (!isCardOf(card, doc.invitation.from, known.removals)) return { ok: false, reason: 'bad-card' }
  return { ok: true, relay, node, role, ...invitationTitle(title), card }
}
