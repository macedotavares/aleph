import { createHash, hkdfSync, randomBytes } from 'node:crypto'
import {
  formatLinkPart,
  LINK_ANSWER_PURPOSE,
  LINK_FINGERPRINT_BYTES,
  LINK_JOIN_KEY_PURPOSE,
  LINK_JOIN_PURPOSE,
  LINK_SECRET_BYTES,
  type DigestHex,
  type LinkAnswer,
  type LinkJoin,
  type LinkJoinBody,
  type LinkPart,
  type NodeLink,
  type PublicKeyHex,
  type Roster,
  type SignerProof,
} from '@aleph/shared'
import { NONCE_BYTES, openWith, sealWith } from './box.js'
import { publicKeyOf, SEED_BYTES, signBytes } from './keys.js'
import { isPublicKey, signingBytes, stampOf, verifiesUnder } from './shapes.js'
import { checkControl, checked, personOf, signedByNode } from './shared-node.js'
import { signAs } from './statements.js'

// A node's private link (docs/formats/shared-node.md, The link): its secret and the three keys the
// secret gives, all worked out from the node's key, and the two documents a link needs in the room's
// log: what the link opens now, which the node's key signs, and a join by whoever has it.

const LINK_INFO = Buffer.from('aleph-link-v1', 'utf8')
const KEY_INFO = Buffer.from('aleph-link-key-v1', 'utf8')
const LIVE_INFO = Buffer.from('aleph-link-live-v1', 'utf8')
const RELEASE_INFO = Buffer.from('aleph-link-release-v1', 'utf8')

const derived = (from: Uint8Array, room: PublicKeyHex, info: Uint8Array): Uint8Array =>
  new Uint8Array(hkdfSync('sha256', from, Buffer.from(room, 'hex'), info, LINK_SECRET_BYTES))

/** The three keys a link's secret gives, for the caller to wipe. */
export interface LinkKeys {
  /** The seed of the link's ed25519 key pair, which signs joins and reads. */
  seed: Uint8Array
  /** Seals the live content key for the link. */
  live: Uint8Array
  /** Seals a release's key for the link. */
  release: Uint8Array
}

/**
 * The secret of the node's link number `number`, from 1: HKDF-SHA256 of the node's seed, salted with the room's 32
 * bytes, for `aleph-link-v1` and the number in four bytes, big-endian. Every computer that holds the node's key works
 * out the same one. Throws for a number that is no link's.
 */
export function linkSecretOf(nodeSeed: Uint8Array, number: number): Uint8Array {
  if (nodeSeed.length !== SEED_BYTES) throw new Error(`A seed is ${SEED_BYTES} bytes.`)
  if (!Number.isInteger(number) || number < 1 || number > 0xffffffff) throw new Error('A link is numbered from 1, in four bytes.')
  const counted = Buffer.alloc(4)
  counted.writeUInt32BE(number)
  return derived(nodeSeed, publicKeyOf(nodeSeed), Buffer.concat([LINK_INFO, counted]))
}

/** The keys `secret` gives in `room`: HKDF-SHA256 of it, salted with the room's 32 bytes, for each key's own info. */
export function linkKeysOf(secret: Uint8Array, room: PublicKeyHex): LinkKeys {
  if (secret.length !== LINK_SECRET_BYTES || !isPublicKey(room)) throw new Error('A link’s keys come from a secret of 32 bytes and a room’s key.')
  return { seed: derived(secret, room, KEY_INFO), live: derived(secret, room, LIVE_INFO), release: derived(secret, room, RELEASE_INFO) }
}

/** The node's link number `number` as its documents name it. */
export function nodeLinkOf(nodeSeed: Uint8Array, number: number): NodeLink {
  const keys = linkKeysOf(linkSecretOf(nodeSeed, number), publicKeyOf(nodeSeed))
  const link = { number, public: publicKeyOf(keys.seed) }
  for (const key of Object.values(keys) as Uint8Array[]) key.fill(0)
  return link
}

/** The first 16 bytes of the SHA-256 of a room's key, by which whoever opens a link knows the node's own room. */
const fingerprintOf = (room: PublicKeyHex): Uint8Array =>
  new Uint8Array(createHash('sha256').update(Buffer.from(room, 'hex')).digest().subarray(0, LINK_FINGERPRINT_BYTES))

/** The text after the `#` of the node's link number `number`. */
export const linkPartOf = (nodeSeed: Uint8Array, number: number): string =>
  formatLinkPart({ secret: linkSecretOf(nodeSeed, number), fingerprint: fingerprintOf(publicKeyOf(nodeSeed)) })

/** Whether `room` is the room a link's part is for. Whoever opens a link refuses every document of any other, before reading it. */
export const isRoomOf = (part: LinkPart, room: PublicKeyHex): boolean =>
  isPublicKey(room) && Buffer.from(fingerprintOf(room)).equals(Buffer.from(part.fingerprint))

/** A key of 32 bytes sealed for the link under one of its keys, as base64: a nonce, the key and a tag. */
export function sealForLink(under: Uint8Array, key: Uint8Array): string {
  if (key.length !== LINK_SECRET_BYTES) throw new Error('A link’s box holds a key of 32 bytes.')
  return Buffer.from(sealWith(under, new Uint8Array(randomBytes(NONCE_BYTES)), key)).toString('base64')
}

/** The key a link's box holds, or null where it doesn't open under `under`. Never throws. */
export function openLinkBox(under: Uint8Array, box: unknown): Uint8Array | null {
  return typeof box === 'string' ? openWith(under, new Uint8Array(Buffer.from(box, 'base64'))) : null
}

// What the link opens now.

/** What an answer opens: nothing, the live node with the key of `epoch`, or the release whose sealed bytes have `digest`. */
export type LinkOpensInput =
  | { opens: 'nothing' }
  | { opens: 'live'; link: NodeLink; relay: string; epoch: number; box: string }
  | { opens: 'release'; link: NodeLink; release: number; digest: DigestHex; box: string }

/** The node's key says, as its statement number `seq`, what its link opens under the audience `audience` of a roster. */
export function makeLinkAnswer(
  nodeSeed: Uint8Array,
  input: { to: { turn: number; digest: DigestHex }; opens: LinkOpensInput; seq: number; at: number },
): LinkAnswer {
  const { to, opens, seq, at } = input
  const fields = { purpose: LINK_ANSWER_PURPOSE as typeof LINK_ANSWER_PURPOSE, seq, turn: to.turn, audience: to.digest, ...opens }
  const doc: LinkAnswer = signedByNode(nodeSeed, fields, at)
  return checked('makeLinkAnswer', doc, doc.issuer)
}

/** Whether `answer` opens what the audience that holds lets a link open, by that audience's own link. */
export function answerFits(answer: LinkAnswer, { epoch, audience }: Roster): boolean {
  if (answer.turn !== audience?.turn || answer.audience !== audience.digest) return false
  if (answer.opens === 'nothing') return true
  if (answer.link.number !== audience.link?.number || answer.link.public !== audience.link.public) return false
  return answer.opens === 'live' ? audience.audience === 'link-edit' && answer.epoch === epoch : audience.audience === 'link-view'
}

/**
 * The link's answer that holds: of those in `controls` that pass `checkControl`, that are for the audience the roster
 * names and that open what it lets a link open, for the live node under the key of the room's epoch, the highest
 * number's. At one number the one that opens nothing holds, then the lower signature. Null for none. It changes who can
 * open nothing.
 */
export function linkAnswerOf(roster: Roster, controls: readonly unknown[]): LinkAnswer | null {
  let held: LinkAnswer | null = null
  for (const doc of controls) {
    const check = checkControl(doc, roster.room, { removals: [] })
    if (!check.ok || check.purpose !== LINK_ANSWER_PURPOSE || !answerFits(doc as LinkAnswer, roster)) continue
    if (held === null || answerHoldsOver(doc as LinkAnswer, held)) held = doc as LinkAnswer
  }
  return held
}

/** What orders two answers of one audience. */
type AnswerRank = Pick<LinkAnswer, 'seq' | 'opens' | 'sig'>

/** Whether `doc` holds over `held`, for the same audience: by its number, then as the one that opens nothing, then by the lower signature. */
export function answerHoldsOver(doc: AnswerRank, held: AnswerRank): boolean {
  if (doc.seq !== held.seq) return doc.seq > held.seq
  if ((doc.opens === 'nothing') !== (held.opens === 'nothing')) return doc.opens === 'nothing'
  return doc.sig < held.sig
}

// A join by the link.

/**
 * The person whose device `signer` is comes into `room` by the link of the opening `turn`. Two signatures cover one body:
 * the link's key shows they have the link, and their device that they want in, so nobody with the link brings in someone else.
 */
export function makeLinkJoin(
  input: { room: PublicKeyHex; turn: number; at: number },
  linkSeed: Uint8Array,
  deviceSeed: Uint8Array,
  signer: SignerProof,
): LinkJoin {
  const join: LinkJoinBody = { v: 1, room: input.room, turn: input.turn, person: personOf(signer), joined_at: stampOf(input.at) }
  const doc: LinkJoin = {
    join,
    link_sig: signBytes(linkSeed, signingBytes(LINK_JOIN_KEY_PURPOSE, join)),
    sig: signAs(LINK_JOIN_PURPOSE, join, deviceSeed),
    signer,
  }
  return checked('makeLinkJoin', doc, input.room)
}

/** Whether the key of the link `link` signed `join`. `checkControl` checks the device's signature. */
export const joinHasLink = ({ join, link_sig }: LinkJoin, link: PublicKeyHex): boolean => verifiesUnder(link, LINK_JOIN_KEY_PURPOSE, join, link_sig)
