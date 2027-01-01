import { createHash } from 'node:crypto'
import {
  EPOCH_PURPOSE,
  GRANT_PURPOSE,
  JOIN_ANSWER_PURPOSE,
  LINK_ANSWER_PURPOSE,
  LINK_JOIN_KEY_PURPOSE,
  LINK_READ_PURPOSE,
  MEMBER_GRANT_PURPOSE,
  MEMBER_REMOVAL_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  OWNER_WRAP_PURPOSE,
  ROOM_OPEN_PURPOSE,
  SIGNING_PREFIX,
  type DigestHex,
  type PublicKeyHex,
} from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'
import { verifyBytes } from './keys.js'

// What every document of the format shares: the bytes a signature covers, the digest, the
// time stamps, and the shape checks a reader runs on a document that arrived from a file
// anyone can write.

/**
 * The purposes of what no device's signature is: the person's statements, the publishing grant,
 * the request, and the two HMACs; then the eight documents a shared node's key signs (the room's
 * open, a member's grant and removal, an epoch, who can open the node, what its link opens, the answer to a request its invitation can't
 * take, and the wrap of the key itself for its owner), the two a link's own key signs (a join, a request to read the log) and the HMAC of a request to join.
 */
export const PURPOSES = {
  device: 'device',
  removal: 'device-removal',
  holder: 'device-holder',
  grant: GRANT_PURPOSE,
  request: 'device-request',
  proof: 'device-request-proof',
  seal: 'device-approval-seal',
  roomOpen: ROOM_OPEN_PURPOSE,
  memberGrant: MEMBER_GRANT_PURPOSE,
  memberRemoval: MEMBER_REMOVAL_PURPOSE,
  epoch: EPOCH_PURPOSE,
  nodeAudience: NODE_AUDIENCE_PURPOSE,
  linkAnswer: LINK_ANSWER_PURPOSE,
  linkJoinKey: LINK_JOIN_KEY_PURPOSE,
  linkRead: LINK_READ_PURPOSE,
  joinAnswer: JOIN_ANSWER_PURPOSE,
  ownerWrap: OWNER_WRAP_PURPOSE,
  joinProof: 'join-request-proof',
} as const

/**
 * The purposes reserved for those. Each has its own maker and its own check, so a device never
 * signs under one: `signAs` refuses them and `checkSigned` answers `bad-signature` for them.
 * Otherwise a device could sign a body shaped like a statement, and a reader that took the
 * check's answer as the person's word would be fooled. A block's purpose and a change's are not
 * reserved, and neither are the instance's three (`unpublish`, `handle`, `handle-release`),
 * because a device is what signs those, with `signAs`, and `checkSigned` reads them. Nor are
 * the six a shared node's devices sign (`member-leave`, `member-accept`, `link-join`, `wrap`,
 * `join-request` and `relay-hello`), or the invitation a device leaves in an inbox
 * (`inbox-invitation`).
 */
export const RESERVED_PURPOSES: ReadonlySet<string> = new Set<string>(Object.values(PURPOSES))

const PUBLIC_HEX = /^[0-9a-f]{64}$/

/**
 * The bytes a signature or an HMAC of this format covers: the UTF-8 of `aleph-sig-v1`, a
 * newline, the purpose, a newline and the RFC 8785 canonical JSON of the body. The purpose
 * line keeps a signature made for one kind of document from passing as another. Throws when
 * the purpose is not a string of one line (a list or an object would print as one, and a
 * newline would move the body), and when the body has no canonical form (a lone surrogate,
 * a number that is not finite).
 */
export function signingBytes(purpose: string, body: unknown): Uint8Array {
  const line: unknown = purpose
  if (typeof line !== 'string' || line.includes('\n')) throw new Error('A purpose is a string of one line.')
  return new TextEncoder().encode(`${SIGNING_PREFIX}\n${line}\n${canonicalJson(body)}`)
}

/** Whether a signature of `body` for `purpose` verifies under `key`. Never throws. */
export function verifiesUnder(key: PublicKeyHex, purpose: string, body: unknown, sig: unknown): boolean {
  if (typeof sig !== 'string') return false
  try {
    return verifyBytes(key, signingBytes(purpose, body), sig)
  } catch {
    // why: a body with no canonical form arrived from a file, and no signature can cover it.
    return false
  }
}

/** The SHA-256 of a text's UTF-8 bytes, or of the bytes given, as 64 lowercase hex characters. */
export function digestOf(data: string | Uint8Array): DigestHex {
  return createHash('sha256').update(data).digest('hex')
}

// The time stamp's rule has its one home in `@aleph/shared`, which the published format's
// shape check reads too; the package's own documents take it from here.
export { stampOf, timeOf } from '@aleph/shared'

/** Whether a value is an ed25519 public key as the format writes one: 64 lowercase hex characters. */
export function isPublicKey(value: unknown): value is PublicKeyHex {
  return typeof value === 'string' && PUBLIC_HEX.test(value)
}

/** Whether a value is a JSON object (not null, not an array). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether a value is a plain object, as JSON makes one: a record whose prototype is `Object`'s or none. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false
  const proto = Object.getPrototypeOf(value) as unknown
  return proto === Object.prototype || proto === null
}

/** A copy of a document without the fields named, which is the body a signature or HMAC covers. */
export function bodyOf(document: object, ...left: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(document).filter(([name]) => !left.includes(name)))
}

/** A Loro peer id: a 64-bit number, in decimal. */
const PEER = /^(?:0|[1-9][0-9]{0,19})$/
const PEER_MAX = 2n ** 64n - 1n

/** Whether a value is a Loro peer id as a record writes one: a 64-bit number in decimal, with no leading zero. */
export function isPeer(value: unknown): value is string {
  return typeof value === 'string' && PEER.test(value) && BigInt(value) <= PEER_MAX
}

/**
 * What is wrong with the three fields a shared node's record adds to a change's body (D20), each
 * checked only when it is there: `epoch` an integer from 0, `kind` `update` or `checkpoint`, and
 * `peer` a 64-bit number in decimal. N2's shape check lets them through as fields it doesn't
 * know; a reader that knows them holds them to their form.
 */
export function recordFieldProblems(change: Record<string, unknown>): string[] {
  const out: string[] = []
  const { epoch, kind, peer } = change
  if (epoch !== undefined && (typeof epoch !== 'number' || !Number.isSafeInteger(epoch) || epoch < 0)) out.push('change.epoch is not an integer from 0')
  if (kind !== undefined && kind !== 'update' && kind !== 'checkpoint') out.push('change.kind is not update or checkpoint')
  if (peer !== undefined && !isPeer(peer)) out.push('change.peer is not a 64-bit number in decimal')
  return out
}
