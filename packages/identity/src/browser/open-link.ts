import {
  LINK_ANSWER_PURPOSE,
  LINK_RELEASE_TEXT_BYTES,
  roomControlProblems,
  ROOM_OPEN_PURPOSE,
  type KeptLinkAnswer,
  type LinkAnswer,
  type LinkPart,
  type LinkReleaseCheck,
  type PublicKeyHex,
  type RoomOpen,
} from '@aleph/shared'
import { releaseIn } from '../link-release-value.js'
import { bodyOf, isPublicKey, isRecord, signingBytes } from '../signing-bytes.js'
import { fromBase64, fromHex, toHex, unpacked, type Bytes } from './bytes.js'

// A node's private link opened in a browser (docs/formats/shared-node.md, The link), with the browser's
// own ed25519, HKDF and AES-GCM. It reads as `node-link.ts` and `link-release.ts` do in the app, and the
// vectors hold both to the same answers. Each step here waits for the browser, so it is a file of its own.

const NONCE_BYTES = 12
const KEY_BYTES = 32
/** The infos of the two keys a page takes from a link's secret, as `node-link.ts` has them. */
const INFO = { live: 'aleph-link-live-v1', release: 'aleph-link-release-v1' } as const

/** A key as the browser holds it, out of the script's reach. */
type Key = Awaited<ReturnType<typeof crypto.subtle.deriveKey>>

const sha256 = async (bytes: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

/** Whether this browser has all that opening a link takes. One that reads the page over plain `http` has none of it. */
export async function canOpenLinks(): Promise<boolean> {
  if (!('subtle' in crypto) || typeof DecompressionStream === 'undefined') return false
  try {
    // The public key of RFC 8032's first test, which any browser with ed25519 takes.
    const known = fromHex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a')
    await crypto.subtle.importKey('raw', known, 'Ed25519', false, ['verify'])
    return true
  } catch {
    // why: a browser without ed25519 refuses the name of the algorithm, which is the answer asked for.
    return false
  }
}

/** Whether the node's key signed `doc` for its purpose. Its shape has been checked. */
async function signedByNode(doc: { purpose: string; sig: string }, room: PublicKeyHex): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('raw', fromHex(room), 'Ed25519', false, ['verify'])
    return await crypto.subtle.verify('Ed25519', key, fromHex(doc.sig), new Uint8Array(signingBytes(doc.purpose, bodyOf(doc, 'sig'))))
  } catch {
    // why: a room that is no point of the curve, or a body with no canonical form, which no signature covers.
    return false
  }
}

/** Whether `room` is the room the link's part is for. */
async function isRoomOf({ fingerprint }: LinkPart, room: PublicKeyHex): Promise<boolean> {
  const digest = await sha256(fromHex(room))
  return toHex(digest.subarray(0, fingerprint.length)) === toHex(fingerprint)
}

/** Why what an instance keeps for a link is refused: its room is another than the link's, or a document is no such document, isn't signed by the node's key or is for another address. */
export type KeptLinkRefusal = 'wrong-room' | 'malformed' | 'bad-signature' | 'wrong-address'
export type KeptLinkCheck = { ok: true; kept: KeptLinkAnswer } | { ok: false; reason: KeptLinkRefusal }

/**
 * Whether `given`, an instance's answer, is what the node of the address `at` has for the link `part` is from. The room
 * is the first thing judged, before any document of it is read, because an instance can make up a room of its own.
 */
export async function checkKeptLink(part: LinkPart, given: unknown, at: { person: PublicKeyHex; node: string }): Promise<KeptLinkCheck> {
  if (!isRecord(given) || !isRecord(given['open']) || !isRecord(given['answer'])) return { ok: false, reason: 'malformed' }
  const room = given['open']['issuer']
  if (!isPublicKey(room)) return { ok: false, reason: 'malformed' }
  if (!(await isRoomOf(part, room)) || given['answer']['issuer'] !== room) return { ok: false, reason: 'wrong-room' }
  const kept = { open: given['open'] as object as RoomOpen, answer: given['answer'] as object as LinkAnswer }
  const { open, answer } = kept
  const shaped = [open, answer].every((doc) => roomControlProblems(doc, room).length === 0)
  // The purposes as they arrived: the type says what they should be.
  const purposes: unknown[] = [open.purpose, answer.purpose]
  if (!shaped || purposes[0] !== ROOM_OPEN_PURPOSE || purposes[1] !== LINK_ANSWER_PURPOSE) return { ok: false, reason: 'malformed' }
  if (!(await signedByNode(open, room)) || !(await signedByNode(answer, room))) return { ok: false, reason: 'bad-signature' }
  if (open.subject !== at.person || open.node !== at.node) return { ok: false, reason: 'wrong-address' }
  return { ok: true, kept }
}

/** The bytes sealed in `sealed` under `key`, or null where it doesn't open them. */
async function openWith(key: Key, sealed: Bytes): Promise<Bytes | null> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.subarray(0, NONCE_BYTES) }, key, sealed.subarray(NONCE_BYTES)))
  } catch {
    // why: a tag that fails is the answer for a wrong key or a changed byte, and both arrive from anyone.
    return null
  }
}

const opener = (bytes: Bytes): Promise<Key> => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt'])

/** An answer that opens something. */
type OpeningAnswer = Exclude<LinkAnswer, { opens: 'nothing' }>

/** The key in `answer`'s box, opened with what the link's `secret` gives; null for the secret of another link, one from before a reset among them. */
async function keyIn(answer: OpeningAnswer, secret: Uint8Array): Promise<Key | null> {
  const box = fromBase64(answer.box)
  if (box === null) return null
  const from = await crypto.subtle.importKey('raw', new Uint8Array(secret), 'HKDF', false, ['deriveKey'])
  const info = new TextEncoder().encode(INFO[answer.opens])
  const under = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: fromHex(answer.issuer), info },
    from,
    { name: 'AES-GCM', length: KEY_BYTES * 8 },
    false,
    ['decrypt'],
  )
  const key = await openWith(under, box)
  return key?.length === KEY_BYTES ? opener(key) : null
}

/** Whether the link with this `secret` is the one `answer` opens something for. */
export const boxOpens = async (answer: OpeningAnswer, secret: Uint8Array): Promise<boolean> => (await keyIn(answer, secret)) !== null

/** The text in `packed` as a value, or null for bytes that are no compressed JSON, or that hold more than a reader takes. */
async function valueIn(packed: Bytes): Promise<unknown> {
  try {
    const text = await unpacked(packed, LINK_RELEASE_TEXT_BYTES)
    return text === null ? null : (JSON.parse(new TextDecoder().decode(text)) as unknown)
  } catch {
    // why: bytes that don't read as a release are a refusal, whatever is wrong with them.
    return null
  }
}

/** The release that `kept` opens for the link's `secret`, read from `sealed`, its base64. The checks are `openLinkRelease`'s, in its order. */
export async function openReleaseWith(
  { open, answer }: KeptLinkAnswer & { answer: Extract<LinkAnswer, { opens: 'release' }> },
  sealed: string,
  secret: Uint8Array,
): Promise<LinkReleaseCheck> {
  const bytes = fromBase64(sealed)
  if (bytes === null || toHex(await sha256(bytes)) !== answer.digest) return { ok: false, reason: 'wrong-digest' }
  const key = await keyIn(answer, secret)
  const packed = key === null ? null : await openWith(key, bytes)
  if (packed === null) return { ok: false, reason: 'wrong-key' }
  return releaseIn(await valueIn(packed), open, answer)
}
