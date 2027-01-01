// An invitation to a shared node, as a link (docs/plans/shared-node.md, D32):
//
//   aleph://join?r=<the relay's address>&n=<the node's key>&i=<the invitation's id>&s=<its secret>
//
// on the app's own scheme (`url-scheme.ts`), so a click opens Aleph. The
// person who gets it pastes it into their Aleph, which asks the relay to join
// with a proof made from the secret. The link admits whoever uses it first,
// so it is sent as a key is sent, and it never reaches a file of the folder
// or a log.

import { URL_SCHEME } from './url-scheme.js'
import type { InviteLink } from './types/shared-node.js'

const NODE_KEY = /^[0-9a-f]{64}$/
const INVITE_ID = /^[0-9a-f]{32}$/
const SECRET = /^[0-9a-f]{64}$/

/**
 * Whether `url` is a relay's address the app connects to (D40): `wss://`
 * anywhere, and `ws://` only on this computer (`localhost`, `127.0.0.1`) or
 * on the local network (a `.local` name), where nothing crosses the internet
 * in the clear. No user name, password, query or fragment.
 */
export function isRelayUrl(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    // why: text that isn't a URL is no relay's address.
    return false
  }
  if (parsed.username !== '' || parsed.password !== '' || parsed.search !== '' || parsed.hash !== '') return false
  const host = parsed.hostname.toLowerCase()
  if (parsed.protocol === 'wss:') return host !== ''
  if (parsed.protocol !== 'ws:') return false
  return host === 'localhost' || host === '127.0.0.1' || (host.endsWith('.local') && host.length > '.local'.length)
}

/** Whether each part of `link` has its form. */
function wellFormed(link: InviteLink): boolean {
  return isRelayUrl(link.relay) && NODE_KEY.test(link.node) && INVITE_ID.test(link.invite) && SECRET.test(link.secret)
}

/** The one value of `name` in `params`, or null when it is missing or given twice. */
function single(params: URLSearchParams, name: string): string | null {
  const values = params.getAll(name)
  return values.length === 1 ? (values[0] ?? null) : null
}

/**
 * The invitation a link holds, or null for anything that isn't one whole:
 * another scheme or host, a part missing or given twice, or a part out of its
 * form (a relay's address the app wouldn't connect to, a key, an id or a
 * secret that isn't lowercase hex of its length).
 */
export function parseInviteLink(url: string): InviteLink | null {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    // why: text that isn't a URL holds no invitation.
    return null
  }
  // A scheme of our own has an opaque host, which the parser leaves in its case.
  if (parsed.protocol !== `${URL_SCHEME}:` || parsed.hostname.toLowerCase() !== 'join') return null
  if (parsed.pathname !== '' && parsed.pathname !== '/') return null
  const relay = single(parsed.searchParams, 'r')
  const node = single(parsed.searchParams, 'n')
  const invite = single(parsed.searchParams, 'i')
  const secret = single(parsed.searchParams, 's')
  if (relay === null || node === null || invite === null || secret === null) return null
  const link = { relay, node, invite, secret }
  return wellFormed(link) ? link : null
}

/** The link that carries `link`. Throws for a part out of its form, which no Aleph would read back. */
export function formatInviteLink(link: InviteLink): string {
  if (!wellFormed(link)) throw new Error('An invitation needs a relay the app connects to, a node key, an id and a secret, each in its form.')
  const params = new URLSearchParams({ r: link.relay, n: link.node, i: link.invite, s: link.secret })
  return `${URL_SCHEME}://join?${params.toString()}`
}

/** Where an invitation may start, up to the first character no link of ours holds. */
const CANDIDATE = new RegExp(`${URL_SCHEME}://join[\\w%=&?.~+:/-]*`, 'giu')
/** Punctuation a sentence puts after a link, which is no part of it. */
const TRAILING = /[.,;:!?]+$/u

/**
 * Every whole invitation link in `text`, in order: alone, in a sentence, in
 * an Org link or among lines. The window (a paste, a drop) and the main
 * process (a write) read a link this one way (backlog #2303, #2413).
 */
export function invitationsIn(text: string): string[] {
  const found: string[] = []
  for (const [candidate] of text.matchAll(CANDIDATE)) {
    const bare = candidate.replace(TRAILING, '')
    if (parseInviteLink(candidate) !== null) found.push(candidate)
    else if (parseInviteLink(bare) !== null) found.push(bare)
  }
  return found
}

/** The first whole invitation link in `text`, or null where it holds none. */
export function invitationIn(text: string): string | null {
  return invitationsIn(text)[0] ?? null
}

/** A link as a tag's name keeps it (`canonicalTagName`): the scheme and host, then its parts with `_` for every mark. */
const TAG_FORM = new RegExp(`${URL_SCHEME}_join_[\\p{L}\\p{N}_@#%]*`, 'gu')

/**
 * Every invitation link in `name` as a tag's name writes one, its marks made
 * `_`: still the link's secret and id, so a write keeps it out as it keeps
 * the link (backlog #2413).
 */
export function invitationTagFormsIn(name: string): string[] {
  return [...name.matchAll(TAG_FORM)]
    .map(([found]) => found)
    .filter((found) => /(?:^|_)i_[0-9a-f]{32}(?:_|$)/u.test(found) && /(?:^|_)s_[0-9a-f]{64}(?:_|$)/u.test(found))
}

/** What a write refuses when its text would put an invitation link into the person's files (backlog #2413). */
export const INVITATION_NOT_WRITTEN = 'An invitation link can’t be written into a node, because anyone who has it can join. Paste it into Aleph to join.'
