import {
  CHANGE_PURPOSE,
  LINK_READ_PURPOSE,
  linkReadingProblems,
  PROFILE_PURPOSE,
  signedChangeProblems,
  stampOf,
  type KeptLinkAnswer,
  type LinkAnswer,
  type LinkRead,
  type LinkReadBody,
  type LinkReading,
  type PublicKeyHex,
  type Roster,
  type SignedChange,
} from '@aleph/shared'
import { areBlocksOf } from '../link-release-value.js'
import { answerFits, placeRefusal, type PlaceRefusal } from '../roster-value.js'
import { isRecord, signingBytes } from '../signing-bytes.js'
import { fromBase64, fromHex, toHex, type Bytes } from './bytes.js'
import { rosterIn } from './read-log.js'
import { derived, keyIn, linkKey, openWith, sha256, valueIn } from './seals.js'
import { personWhoSigned, removedBy, type Removed } from './signatures.js'

// The live node as a page shows it to whoever has a link that lets people edit (docs/formats/shared-node.md, The
// reading copy): the request the link's key signs, and the copy someone who may edit left, judged by the room's log.
// The relay that hands both over isn't trusted. The log's documents and the copy are signed, and the link's answer,
// which the instance served, names the audience and the epoch the log has to agree with.

/** An answer that opens the live node. */
export type LiveAnswer = Extract<LinkAnswer, { opens: 'live' }>
type KeptLive = KeptLinkAnswer & { answer: LiveAnswer }

/** What stands before an ed25519 seed in the form a browser takes a private key in (PKCS 8). */
const SEED_HEAD = fromHex('302e020100300506032b657004220420')
const SEAL_INFO = new TextEncoder().encode('aleph-seal-v1')

/** `parts` as one piece. */
function joined(...parts: Uint8Array[]): Bytes {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/** The request to read the room of `answer` at its relay, signed at time `at` (ms) by the key that the link's `secret` gives. */
export async function makeLinkRead(answer: LiveAnswer, secret: Uint8Array, at: number): Promise<LinkRead> {
  const read: LinkReadBody = { v: 1, room: answer.issuer, relay: answer.relay, asked_at: stampOf(at) }
  const seed = await linkKey(secret, answer.issuer, 'sign')
  const key = await crypto.subtle.importKey('pkcs8', joined(SEED_HEAD, seed), 'Ed25519', false, ['sign'])
  const sig = await crypto.subtle.sign('Ed25519', key, new Uint8Array(signingBytes(LINK_READ_PURPOSE, read)))
  return { read, sig: toHex(new Uint8Array(sig)) }
}

/**
 * Why a page shows no reading copy: the answer isn't one (`malformed`); its log is none of this node's (`wrong-room`) or
 * disagrees with what the link opens (`wrong-answer`); there is no copy (`none`); the copy isn't signed by who it says
 * (`bad-signature`), is for another room, or by someone who may not edit, or under another epoch's key (`PlaceRefusal`);
 * its bytes are others (`bad-digest`) or don't open (`wrong-key`); they hold no copy (`malformed`), another node
 * (`wrong-node`) or a card that isn't its maker's (`bad-card`).
 */
export type ReadingRefusal = 'malformed' | 'wrong-answer' | 'none' | 'bad-signature' | 'bad-digest' | 'wrong-key' | 'wrong-node' | 'bad-card' | PlaceRefusal
export type ReadingCheck = { ok: true; reading: LinkReading } | { ok: false; reason: ReadingRefusal }

/** Whether the card in `reading` is `author`'s own, signed by a device of theirs. One with no card passes. */
async function cardHolds({ card }: LinkReading, author: PublicKeyHex, removed: Removed): Promise<boolean> {
  if (card === undefined) return true
  if (card.profile.author !== author) return false
  return (await personWhoSigned({ purpose: PROFILE_PURPOSE, body: card.profile, sig: card.sig, signer: card.signer }, removed)) === author
}

/** The sealed copy `given` once its envelope passed: whose it is, the device that sealed it, and its bytes. */
type Checked = { ok: true; author: PublicKeyHex; device: PublicKeyHex; sealed: Bytes } | { ok: false; reason: ReadingRefusal }

async function checkEnvelope(given: unknown, roster: Roster, removed: Removed): Promise<Checked> {
  const envelope = isRecord(given) ? given['envelope'] : undefined
  const sealed = isRecord(given) && typeof given['bytes'] === 'string' ? fromBase64(given['bytes']) : null
  if (sealed === null || signedChangeProblems(envelope).length > 0) return { ok: false, reason: 'malformed' }
  const { change, sig, signer } = envelope as SignedChange
  const { author, digest, epoch, kind, peer, room } = change
  if (kind !== 'reading' || peer !== undefined || typeof epoch !== 'number') return { ok: false, reason: 'malformed' }
  if ((await personWhoSigned({ purpose: CHANGE_PURPOSE, body: change, sig, signer }, removed)) !== author) return { ok: false, reason: 'bad-signature' }
  if (toHex(await sha256(sealed)) !== digest) return { ok: false, reason: 'bad-digest' }
  const reason = placeRefusal({ room, epoch, author }, roster)
  return reason === null ? { ok: true, author, device: signer.device, sealed } : { ok: false, reason }
}

/** The reading copy in `given`, a relay's answer, for whoever has the link with this `secret`, where everything about it holds. */
export async function openReading({ open, answer }: KeptLive, given: unknown, secret: Uint8Array): Promise<ReadingCheck> {
  if (!isRecord(given) || !Array.isArray(given['controls']) || !Array.isArray(given['removals'])) return { ok: false, reason: 'malformed' }
  const removed = await removedBy(given['removals'])
  const roster = await rosterIn(answer.issuer, given['controls'], removed)
  if (roster?.owner !== open.subject || roster.node !== open.node) return { ok: false, reason: 'wrong-room' }
  if (!answerFits(answer, roster)) return { ok: false, reason: 'wrong-answer' }
  if (given['reading'] === null) return { ok: false, reason: 'none' }
  const checked = await checkEnvelope(given['reading'], roster, removed)
  if (!checked.ok) return checked
  const { author, device, sealed } = checked
  const content = await keyIn(answer, secret)
  const under = content === null ? null : await derived(content, roster.room, joined(SEAL_INFO, fromHex(device)))
  const packed = under === null ? null : await openWith(under, sealed)
  if (packed === null) return { ok: false, reason: 'wrong-key' }
  const value = await valueIn(packed)
  if (linkReadingProblems(value).length > 0) return { ok: false, reason: 'malformed' }
  const reading = value as LinkReading
  if (!areBlocksOf({ node: open.node, author }, reading.blocks)) return { ok: false, reason: 'wrong-node' }
  return (await cardHolds(reading, author, removed)) ? { ok: true, reading } : { ok: false, reason: 'bad-card' }
}
