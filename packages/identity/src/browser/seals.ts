// What a link's secret opens, with the browser's own HKDF and AES-GCM.

import { LINK_RELEASE_TEXT_BYTES, type LinkAnswer, type PublicKeyHex } from '@aleph/shared'
import { fromBase64, fromHex, unpacked, type Bytes } from './bytes.js'

const NONCE_BYTES = 12
const KEY_BYTES = 32
/** The infos of the keys a page takes from a link's secret, as `node-link.ts` has them. */
const INFO = { live: 'aleph-link-live-v1', release: 'aleph-link-release-v1', sign: 'aleph-link-key-v1' } as const

export const sha256 = async (bytes: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

/** 32 bytes drawn from `secret` by HKDF-SHA256, salted with the room's. */
export async function derived(secret: Bytes, room: PublicKeyHex, info: Bytes): Promise<Bytes> {
  const from = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: fromHex(room), info }, from, KEY_BYTES * 8))
}

/** One of the three keys a link's `secret` gives in `room`. */
export const linkKey = (secret: Uint8Array, room: PublicKeyHex, which: keyof typeof INFO): Promise<Bytes> =>
  derived(new Uint8Array(secret), room, new TextEncoder().encode(INFO[which]))

/** The bytes sealed in `sealed` under `key`, or null where it doesn't open them. */
export async function openWith(key: Bytes, sealed: Bytes): Promise<Bytes | null> {
  try {
    const held = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt'])
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.subarray(0, NONCE_BYTES) }, held, sealed.subarray(NONCE_BYTES)))
  } catch {
    // why: a tag that fails is the answer for a wrong key or a changed byte, and both arrive from anyone.
    return null
  }
}

/** An answer that opens something. */
export type OpeningAnswer = Exclude<LinkAnswer, { opens: 'nothing' }>

/** The key in `answer`'s box, opened with what the link's `secret` gives; null for the secret of another link, one from before a reset among them. */
export async function keyIn(answer: OpeningAnswer, secret: Uint8Array): Promise<Bytes | null> {
  const box = fromBase64(answer.box)
  const key = box === null ? null : await openWith(await linkKey(secret, answer.issuer, answer.opens), box)
  return key?.length === KEY_BYTES ? key : null
}

/** The text in `packed` as a value, or null for bytes that are no compressed JSON, or that hold more than a reader takes. */
export async function valueIn(packed: Bytes): Promise<unknown> {
  try {
    const text = await unpacked(packed, LINK_RELEASE_TEXT_BYTES)
    return text === null ? null : (JSON.parse(new TextDecoder().decode(text)) as unknown)
  } catch {
    // why: bytes that don't read as a node are a refusal, whatever is wrong with them.
    return null
  }
}
