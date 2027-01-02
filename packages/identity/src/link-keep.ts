// A write of a node's private link to an instance (docs/formats/instance-api.md, The links): the
// room's open and the link's answer, which the node's key signed, and a signature by a computer of
// the owner's over where they go. The node's key can't say whose the node is, since anyone can make
// a room that names someone else as its owner, and such a room must take no address of theirs.

import {
  LINK_KEEP_PURPOSE,
  linkKeepProblems,
  type DeviceRemoval,
  type LinkAnswer,
  type LinkKeep,
  type LinkKeepBody,
  type LinkKeepCheck,
  type LinkKeepRefusal,
  type RoomOpen,
  type SignerProof,
} from '@aleph/shared'
import { signedBodyOf } from './acts-for.js'
import { canonicalJson } from './canonical-json.js'
import { digestOf } from './shapes.js'
import { checkControl } from './shared-node.js'
import { checkSigned, signAs } from './statements.js'

const WRITE = { member: 'keep', problems: linkKeepProblems }

/** Why the two documents aren't the ones the body names, each signed by the room's key; null when they are. */
function documentRefusal({ keep, open, answer }: LinkKeep): LinkKeepRefusal | null {
  for (const [doc, purpose] of [
    [open, 'room-open'],
    [answer, 'link-answer'],
  ] as const) {
    const check = checkControl(doc, keep.room, { removals: [] })
    if (!check.ok) return check.reason === 'wrong-room' ? 'address-mismatch' : check.reason === 'bad-signature' ? 'bad-signature' : 'malformed'
    if (check.purpose !== purpose) return 'malformed'
  }
  if (open.subject !== keep.person || open.node !== keep.node) return 'address-mismatch'
  return digestOf(canonicalJson(answer)) === keep.answer ? null : 'address-mismatch'
}

/** The sealed bytes beside an answer, null for none. False for a text that isn't their one base64, and for bytes that aren't the release the answer opens. */
function sealedIn({ answer, sealed }: LinkKeep): Uint8Array | null | false {
  if (sealed === undefined) return null
  const bytes = Buffer.from(sealed, 'base64')
  return answer.opens === 'release' && bytes.toString('base64') === sealed && digestOf(bytes) === answer.digest && new Uint8Array(bytes)
}

/**
 * Whether `value` is a write of a link that a device of the node's owner signed. The checks run in this order, and the
 * first that fails gives the answer: the three of `signedBodyOf` (`malformed`, `unknown-version`, `malformed`); N1's
 * `checkSigned` for the purpose `link-keep`, whose reason comes back as it is; the person who vouches for the device is
 * the body's (`wrong-person`); the open and the answer are the room's own, signed by its key (`malformed`,
 * `bad-signature`), and the ones the body names (`address-mismatch`); and the sealed bytes, where there are any, are the
 * release the answer opens (`malformed`). Whether the write is for this instance, and new, is the instance's to ask.
 * Never throws.
 */
export function checkLinkKeep(value: unknown, known: { removals: readonly DeviceRemoval[] }): LinkKeepCheck {
  const read = signedBodyOf(value, WRITE)
  if (!read.ok) return read
  const doc = value as LinkKeep
  const signed = checkSigned({ purpose: LINK_KEEP_PURPOSE, body: doc.keep, sig: doc.sig, signer: doc.signer }, known.removals)
  if (!signed.ok) return signed
  if (signed.person !== doc.keep.person) return { ok: false, reason: 'wrong-person' }
  const refusal = documentRefusal(doc)
  if (refusal !== null) return { ok: false, reason: refusal }
  const sealed = sealedIn(doc)
  return sealed === false ? { ok: false, reason: 'malformed' } : { ok: true, device: doc.signer.device, answer: doc.keep.answer, sealed }
}

/** A device's write of its person's link at the instance at `domain`. Throws when a reader would refuse it. */
export function signLinkKeep(
  input: { domain: string; open: RoomOpen; answer: LinkAnswer; sealed?: Uint8Array },
  deviceSeed: Uint8Array,
  signer: SignerProof,
): LinkKeep {
  const { domain, open, answer, sealed } = input
  const keep: LinkKeepBody = { v: 1, domain, person: open.subject, node: open.node, room: open.issuer, answer: digestOf(canonicalJson(answer)) }
  const doc: LinkKeep = {
    keep,
    sig: signAs(LINK_KEEP_PURPOSE, keep, deviceSeed),
    signer,
    open,
    answer,
    ...(sealed === undefined ? {} : { sealed: Buffer.from(sealed).toString('base64') }),
  }
  const check = checkLinkKeep(doc, { removals: [] })
  if (!check.ok) throw new Error(`signLinkKeep: an instance would refuse the write (${check.reason}).`)
  return doc
}
