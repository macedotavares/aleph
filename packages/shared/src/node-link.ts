// A node's private link (docs/formats/shared-node.md, The link):
//
//   https://<instance>/@<handle>/<the node's id>#<part>
//
// The part never leaves the browser or the Aleph that opens it. It is 49 bytes as base64url: the version, the link's
// secret, and the first 16 bytes of the SHA-256 of the node's public key, by which whoever opens it knows the node's
// own room from one that an instance made up. Kept free of Node, because the page that unlocks a link reads it too.

/** The bytes of a link's secret, and of the fingerprint of the node's key. */
export const LINK_SECRET_BYTES = 32
export const LINK_FINGERPRINT_BYTES = 16
const VERSION = 1
const PART_BYTES = 1 + LINK_SECRET_BYTES + LINK_FINGERPRINT_BYTES
/** 49 bytes as base64url, whose last character carries four bits of padding, written as zeros. */
const PART = /^[A-Za-z0-9_-]{65}[AQgw]$/

/** What a link's part holds. */
export interface LinkPart {
  secret: Uint8Array
  fingerprint: Uint8Array
}

/** The text after a link's `#`. Throws for bytes of another length, which no reader would take. */
export function formatLinkPart({ secret, fingerprint }: LinkPart): string {
  if (secret.length !== LINK_SECRET_BYTES || fingerprint.length !== LINK_FINGERPRINT_BYTES)
    throw new Error('A link holds a secret of 32 bytes and a fingerprint of 16.')
  const binary = String.fromCharCode(VERSION, ...secret, ...fingerprint)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** What the text after a link's `#` holds, or null for text that is no part of this version. */
export function parseLinkPart(text: string): LinkPart | null {
  if (!PART.test(text)) return null
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  if (bytes.length !== PART_BYTES || bytes[0] !== VERSION) return null
  return { secret: bytes.slice(1, 1 + LINK_SECRET_BYTES), fingerprint: bytes.slice(1 + LINK_SECRET_BYTES) }
}
