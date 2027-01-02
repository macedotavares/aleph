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
//
// The page hands the whole address to Aleph as `aleph://link?to=<the address>`, and a person pastes or drops it as it
// is. `parsePrivateLink` reads both, so every way into Aleph knows a link by the same rules.

import { DOMAIN, HANDLE_NAME } from './instance-format.js'
import { addressOf } from './published-address.js'
import { URL_SCHEME } from './url-scheme.js'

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

/** A private link as Aleph opens it: whose node it is, by the address, and what its part holds. */
export interface PrivateLink {
  /** The instance that serves the link. */
  domain: string
  /** The handle of the node's owner there. */
  handle: string
  /** The shared node's block id. */
  node: string
  part: LinkPart
  /** The address a browser opens the node at, with the part and no place after it. It is as secret as the link. */
  address: string
}

/** The longest text read as a link. An address and its part take under 400 characters, and a place after them a little more. */
const LINK_TEXT_LIMIT = 2048
const PATH = /^\/(?:@|%40)([^/]+)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/

function urlIn(text: string): URL | null {
  try {
    return new URL(text)
  } catch {
    // why: text that isn't a URL is no link.
    return null
  }
}

/** The address of a node's private link that `text` is, alone or inside `aleph://link?to=`; null for any other text. What follows the part is a place in the node, and is dropped. */
export function parsePrivateLink(text: string): PrivateLink | null {
  const alone = text.trim()
  // A link holds no space, so a sentence that starts with one is a sentence.
  if (alone.length > LINK_TEXT_LIMIT || /\s/u.test(alone)) return null
  const url = urlIn(alone)
  if (url === null) return null
  if (url.protocol !== `${URL_SCHEME}:`) return linkAt(url)
  const [to, ...more] = url.searchParams.getAll('to')
  // A scheme of our own has an opaque host, which the parser leaves in its case.
  if (url.hostname.toLowerCase() !== 'link' || (url.pathname !== '' && url.pathname !== '/') || to === undefined || more.length > 0) return null
  const inner = urlIn(to)
  return inner === null ? null : linkAt(inner)
}

function linkAt(url: URL): PrivateLink | null {
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username !== '' || url.password !== '' || url.search !== '') return null
  const [, handle = '', node = ''] = PATH.exec(url.pathname) ?? []
  const domain = url.host
  const fragment = parseLinkFragment(url.hash.slice(1))
  if (fragment === null || !DOMAIN.test(domain) || !HANDLE_NAME.test(handle)) return null
  return { domain, handle, node, part: fragment.part, address: `${addressOf(domain, handle, node)}#${fragment.text}` }
}

/** The link that opens the node at `address`, which holds its part, in Aleph. */
export const alephLinkTo = (address: string): string => `${URL_SCHEME}://link?to=${encodeURIComponent(address)}`
