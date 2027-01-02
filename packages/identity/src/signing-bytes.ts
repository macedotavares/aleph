import { SIGNING_PREFIX, type PublicKeyHex } from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'

// The bytes a signature covers, and the shape checks a document meets before its signature is read.
// Kept free of Node, because a browser checks a signature too (`browser/`).

/** The purposes of the two statements a reader of any signature needs: a person's word that a device is theirs, and their removal of one. */
export const DEVICE_PURPOSE = 'device'
export const REMOVAL_PURPOSE = 'device-removal'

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

/** Whether a value is an ed25519 public key as the format writes one: 64 lowercase hex characters. */
export function isPublicKey(value: unknown): value is PublicKeyHex {
  return typeof value === 'string' && PUBLIC_HEX.test(value)
}

/** Whether a value is a JSON object (not null, not an array). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A copy of a document without the fields named, which is the body a signature or HMAC covers. */
export function bodyOf(document: object, ...left: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(document).filter(([name]) => !left.includes(name)))
}
