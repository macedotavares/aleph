import {
  LINK_ANSWER_PURPOSE,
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
import { isPublicKey, isRecord } from '../signing-bytes.js'
import { fromBase64, fromHex, toHex } from './bytes.js'
import { keyIn, openWith, sha256, valueIn, type OpeningAnswer } from './seals.js'
import { signedByIssuer } from './signatures.js'

// A node's private link opened in a browser (docs/formats/shared-node.md, The link), with the browser's
// own ed25519, HKDF and AES-GCM. It reads as `node-link.ts` and `link-release.ts` do in the app, and the
// vectors hold both to the same answers. Each step here waits for the browser, so it is a file of its own.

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
  if (!(await signedByIssuer(open)) || !(await signedByIssuer(answer))) return { ok: false, reason: 'bad-signature' }
  if (open.subject !== at.person || open.node !== at.node) return { ok: false, reason: 'wrong-address' }
  return { ok: true, kept }
}

/** Whether the link with this `secret` is the one `answer` opens something for. */
export const boxOpens = async (answer: OpeningAnswer, secret: Uint8Array): Promise<boolean> => (await keyIn(answer, secret)) !== null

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
