// A node's private link (docs/formats/shared-node.md, The link):
//
//   https://<instance>/@<handle>/<the node's id>#<part>
//
// The page that opens it writes where in the node its reader is after the part: `/<a node's id>`, and `/<a row's place>`
// after that. Whoever opens the link takes the part alone.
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

/** What stands after a link's `#`. */
export interface LinkFragment {
  part: LinkPart
  /** The part as it is written. */
  text: string
  /** The node under the shared one that the page shows, or null for the shared one. */
  node: string | null
  /** The first of its rows that the page shows. */
  from: number
}

const PLACE = /^([^/]{1,384})(?:\/(\d{1,7}))?$/

/** What `fragment`, the text after an address's `#`, says; null when it starts with no link's part. A place that doesn't read is the start. */
export function parseLinkFragment(fragment: string): LinkFragment | null {
  const [text = ''] = fragment.split('/', 1)
  const part = parseLinkPart(text)
  if (part === null) return null
  const [, id, from] = PLACE.exec(fragment.slice(text.length + 1)) ?? []
  try {
    return { part, text, node: id === undefined ? null : decodeURIComponent(id), from: Number(from ?? 0) }
  } catch {
    // why: an escape cut in half, by someone's copy and paste, is no place, and the link still opens.
    return { part, text, node: null, from: 0 }
  }
}

/** The text after the `#` for a place in the node whose part is written `text`. */
export const formatLinkFragment = (text: string, node: string, from = 0): string => `${text}/${encodeURIComponent(node)}${from === 0 ? '' : `/${from}`}`
