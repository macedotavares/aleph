// The invitation a person's Aleph leaves in another person's inbox at their
// instance (docs/formats/shared-node.md, An invitation in an inbox): how it
// is made, how anyone checks it with no secret, and how a computer of the
// person it is for opens it. The sender's device signs the body, which names
// the recipient, the sender, the sender's handle and the room in clear. The
// node's title, the sender's card and where the room is travel in a box sealed
// under a key drawn for this one invitation. That key is wrapped for the
// recipient's person key and for each of their computers, as a content key is
// wrapped with an info of its own (`aleph-inbox-v1`), because a computer
// approved with the code words holds no person key and must still read what
// was sent. Each wrap names the key it is for, so a computer opens its own.
//
// It holds no content key, no key of the node and no secret of a link. The
// grant and the wrap that make the person a member are in the room's log, and
// the relay opens the room to nobody the roster doesn't name.

import { randomBytes } from 'node:crypto'
import {
  INBOX_INVITATION_PURPOSE,
  inboxInvitationProblems,
  INVITATION_DEVICES,
  invitationContentProblems,
  invitationFits,
  invitationTitle,
  type DeviceRemoval,
  type DeviceStatement,
  type InboxInvitation,
  type InboxInvitationBody,
  type InvitationCheck,
  type InvitationContent,
  type InvitationWrap,
  type MemberRole,
  type OpenedInvitation,
  type PublicKeyHex,
  type SignedProfile,
  type SignerProof,
  type Statement,
} from '@aleph/shared'
import { BOX_KEY_BYTES, INBOX_INFO, NONCE_BYTES, openWith, openWrap, sealWith, wrapFor, wrapWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { publicKeyOf } from './keys.js'
import { checkSignedProfile } from './profile.js'
import { PURPOSES, stampOf } from './shapes.js'
import { checkSigned, removes, signAs, verifyStatement } from './statements.js'

/** What a sender's Aleph puts in an invitation. `title` is the node's name as the sender reads it: the maker cleans and cuts it. */
export interface InvitationInput {
  /** The person it is for. */
  to: PublicKeyHex
  /** The person's computers the key is wrapped for beside the person's own key, as `invitationDevices` lists them: at most 16, each once. */
  devices: readonly PublicKeyHex[]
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

/** Whether a wrap can be made for `key`. A person can vouch for any 64 characters, and some are no key a box is made for. */
function takesWrap(key: PublicKeyHex): boolean {
  try {
    wrapFor(key, new Uint8Array(BOX_KEY_BYTES), INBOX_INFO)
    return true
  } catch {
    // why: `wrapFor` throws for what is no point of the curve, and the statement that names it arrives from an instance.
    return false
  }
}

/**
 * The computers of `person` an invitation's key is wrapped for, from the statements and removals
 * the person's instance lists (`readDevices`) and the removals the sender knows: the subject of
 * every `device` statement that `person` signed and that no removal `person` signed names. An
 * instance isn't trusted to say whose a computer is, because a key it added to the list would
 * open the invitation. So a statement whose signature fails counts for nothing, and neither
 * does one by another person. A key no wrap can be made for is left out, so that it never
 * stops an invitation. Of more than 16 computers, the 16 whose statements are the latest stay,
 * a statement of the same second going by its key. Never throws.
 */
export function invitationDevices(person: PublicKeyHex, statements: readonly unknown[], removals: readonly unknown[]): PublicKeyHex[] {
  const vouched = statements.filter((held): held is DeviceStatement => {
    if (!verifyStatement(held)) return false
    const { purpose, issuer, subject } = held as Statement<string>
    if (purpose !== PURPOSES.device || issuer !== person || !takesWrap(subject)) return false
    return !removals.some((removal) => removes(removal, person, subject))
  })
  // Times in the wire's form sort as text.
  const latestFirst = vouched.sort((a, b) => (a.issued_at === b.issued_at ? (a.subject < b.subject ? -1 : 1) : a.issued_at < b.issued_at ? 1 : -1))
  return [...new Set(latestFirst.map((statement) => statement.subject))].slice(0, INVITATION_DEVICES)
}

/** Where an invitation's random bytes come from: `length` bytes for `what`. The vectors draw theirs from fixed texts. */
type Draw = (what: string, length: number) => Uint8Array

function invitationDrawnBy(draw: Draw, input: InvitationInput, deviceSeed: Uint8Array, signer: SignerProof): InboxInvitation {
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
  // One key for this invitation alone, so its box is sealed once, however many computers open it.
  const key = draw('key', BOX_KEY_BYTES)
  let invitation: InboxInvitationBody
  try {
    const wrapOf = (to: PublicKeyHex): InvitationWrap => {
      const oneTime = draw(`one-time ${to}`, BOX_KEY_BYTES)
      try {
        return { to, box: Buffer.from(wrapWith(to, key, oneTime, draw(`nonce ${to}`, NONCE_BYTES), INBOX_INFO)).toString('base64') }
      } finally {
        oneTime.fill(0)
      }
    }
    invitation = {
      v: 1,
      to: input.to,
      from: signer.statement.issuer,
      handle: input.handle,
      domain: input.domain,
      room: input.room,
      wraps: [input.to, ...input.devices].map(wrapOf),
      sealed: Buffer.from(sealWith(key, draw('nonce', NONCE_BYTES), Buffer.from(canonicalJson(content), 'utf8'))).toString('base64'),
      sent_at: stampOf(input.at),
    }
  } finally {
    key.fill(0)
  }
  const doc: InboxInvitation = { invitation, sig: signAs(INBOX_INVITATION_PURPOSE, invitation, deviceSeed), signer }
  const check = checkInboxInvitation(doc, input.to, { removals: [] })
  if (!check.ok) throw new Error(`makeInboxInvitation: a reader would refuse the invitation (${check.reason}).`)
  return doc
}

/**
 * An invitation for `input.to`'s inbox, signed with the sender's device seed. The title is cleaned
 * and cut to 200 characters before it is sealed (`invitationTitle`), and the card is the sender's
 * own. The box is sealed under a key drawn for this invitation, and that key is wrapped for
 * `input.to` and for each of `input.devices`, in that order. Throws for what a reader would
 * refuse, so a maker never hands out such a one: a computer named twice, the person's key among
 * the computers, or more than 16 of them.
 */
export function makeInboxInvitation(input: InvitationInput, deviceSeed: Uint8Array, signer: SignerProof): InboxInvitation {
  return invitationDrawnBy((_what, length) => new Uint8Array(randomBytes(length)), input, deviceSeed, signer)
}

/** `makeInboxInvitation` with its key, its one-time secrets and its nonces given by `draw`, for the vectors. Exported from no index. */
export function makeInboxInvitationWith(input: InvitationInput, deviceSeed: Uint8Array, signer: SignerProof, draw: Draw): InboxInvitation {
  return invitationDrawnBy(draw, input, deviceSeed, signer)
}

/**
 * Whether `doc` is an invitation an inbox keeps, and who sent it. It needs no secret, so the
 * instance runs it before it keeps one and the person's Aleph runs it again. The checks run in
 * this order, and the first that fails gives the answer:
 * 1. its shape is an invitation's (`malformed`);
 * 2. its sealed box is at most 4,096 bytes, and it holds at most 17 wraps (`too-large`);
 * 3. it is for `inbox`, the person whose inbox it is (`wrong-inbox`);
 * 4. N1's `checkSigned` passes for the purpose `inbox-invitation`, with `known.removals`, and its
 *    reason comes back as it is; `from` is the person who vouches for the device (`wrong-person`).
 * The handle and the domain are answered as the sender stated them: whether that handle is the
 * key `from` is the handle's instance's to say. Never throws, because the value arrives from anyone.
 */
export function checkInboxInvitation(doc: unknown, inbox: PublicKeyHex, known: { removals: readonly DeviceRemoval[] }): InvitationCheck {
  if (inboxInvitationProblems(doc).length > 0) return { ok: false, reason: 'malformed' }
  const { invitation, sig, signer } = doc as InboxInvitation
  if (!invitationFits(invitation)) return { ok: false, reason: 'too-large' }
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

/** The bytes of a base64 text the shape check passed. */
const bytesIn = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, 'base64'))

/** The box of the wrap the sender made for the public key of `seed`, or undefined when the invitation holds none. */
function ownBox(doc: InboxInvitation, seed: Uint8Array): string | undefined {
  const own = publicKeyOf(seed)
  return doc.invitation.wraps.find((held) => held.to === own)?.box
}

/**
 * `task` with the invitation's key, which `box` holds for `seed`, and with what the invitation's
 * sealed box holds under it; null when either doesn't open, and `task` doesn't run. The key is
 * wiped after `task`, which keeps nothing of it.
 */
function withKeyIn<T>(doc: InboxInvitation, box: string, seed: Uint8Array, task: (key: Uint8Array, held: Uint8Array) => T): T | null {
  const key = openWrap(seed, bytesIn(box), INBOX_INFO)
  if (key === null) return null
  try {
    const held = openWith(key, bytesIn(doc.invitation.sealed))
    return held === null ? null : task(key, held)
  } finally {
    key.fill(0)
  }
}

/** What an invitation says, read through `box`: the steps of `openInboxInvitation` after the wrap is found, which a passed box goes through too. */
function openedThrough(doc: InboxInvitation, box: string, seed: Uint8Array, removals: readonly DeviceRemoval[]): OpenedInvitation {
  const opened = withKeyIn(doc, box, seed, (_key, held) => held)
  if (opened === null) return { ok: false, reason: 'bad-seal' }
  const content = contentOf(opened)
  if (invitationContentProblems(content).length > 0) return { ok: false, reason: 'bad-content' }
  const { relay, node, role, title, card } = content as InvitationContent
  if (!isCardOf(card, doc.invitation.from, removals)) return { ok: false, reason: 'bad-card' }
  return { ok: true, relay, node, role, ...invitationTitle(title), card }
}

/**
 * What an invitation says to the person it is for, opened on one of their computers with `seed`:
 * the seed of the person's key on a computer that holds it, and the computer's own seed on one
 * that doesn't. `doc` passed `checkInboxInvitation` already. The first step that fails gives the
 * answer:
 * 1. a wrap is for the public key of `seed` (`no-wrap`): a computer approved after the invitation
 *    was made has none, and neither has a stranger;
 * 2. that wrap opens with `seed`, for the inbox's info, and the box opens under the key it holds
 *    (`bad-seal`);
 * 3. what the box holds is JSON in UTF-8 of the content's shape (`bad-content`);
 * 4. the card passes `checkSignedProfile` with `known.removals` and is a card of `from`
 *    (`bad-card`); a card whose name is past 64 characters fails that check.
 * The title is then cleaned and cut to 200 characters, whatever the sender sealed, and `cut`
 * says a longer one was there. Never throws for any `doc` that passed its check.
 */
export function openInboxInvitation(doc: InboxInvitation, seed: Uint8Array, known: { removals: readonly DeviceRemoval[] }): OpenedInvitation {
  const box = ownBox(doc, seed)
  return box === undefined ? { ok: false, reason: 'no-wrap' } : openedThrough(doc, box, seed, known.removals)
}

/**
 * What an invitation says on a computer the sender made no wrap for, opened with `seed`, that
 * computer's own, through a `box` another of the person's computers passed it
 * (`passInvitationKey`). `doc` passed `checkInboxInvitation` already. The answers are
 * `openInboxInvitation`'s but for `no-wrap`: a box for another seed, one that holds a false key
 * and a text that is no box each answer `bad-seal`. What it says is still proved by the sender,
 * who signed the sealed box that only the true key opens. Never throws for any `box`.
 */
export function openPassedInvitation(doc: InboxInvitation, box: string, seed: Uint8Array, known: { removals: readonly DeviceRemoval[] }): OpenedInvitation {
  return openedThrough(doc, box, seed, known.removals)
}

/**
 * The invitation's key wrapped for each of the computers in `to`, as the sender would have
 * wrapped it, by a computer that can open the invitation: through the sender's wrap for `seed`,
 * or through `box` when one is given, which another computer passed this one. `doc` passed
 * `checkInboxInvitation` already. A key that doesn't open the invitation is never passed on: the
 * answer is then empty, as it is when there is no wrap for `seed` and no `box`. A computer no
 * wrap can be made for is left out, as `invitationDevices` leaves it out.
 */
export function passInvitationKey(doc: InboxInvitation, seed: Uint8Array, to: readonly PublicKeyHex[], box?: string): InvitationWrap[] {
  const through = box ?? ownBox(doc, seed)
  if (through === undefined) return []
  const wrapped = withKeyIn(doc, through, seed, (key) =>
    to.filter(takesWrap).map((other) => ({ to: other, box: Buffer.from(wrapFor(other, key, INBOX_INFO)).toString('base64') })),
  )
  return wrapped ?? []
}
