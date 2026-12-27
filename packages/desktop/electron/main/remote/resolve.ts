// A text the reader pasted or typed, made a reference to another person's node
// (the N5 plan's §4.2): the address is parsed, a handle is resolved to its key
// once (D12), a static file's `instance` and a signed release's `moved_to` are
// each followed once (D13, D14), and the node is read and checked before the
// reference is answered with the node's name. Nothing is kept: the reader's
// gesture asked for a reference, and its row's first look reads the node again.

import {
  BLOCK_BYTES_MOST,
  parsePageAddress,
  parseReferenceAddress,
  parseTypedReference,
  remoteName,
  type PublicKeyHex,
  type RemoteFailure,
  type RemoteResolved,
} from '@aleph/shared'
import { checked, releaseHolds, signerOf } from './check.js'
import { askRemoval, refusalOf, type ClientOf } from './client.js'

type Failed = Extract<RemoteResolved, { ok: false }>

/** Where the node is asked for, and the author's key once it is known. */
interface Place {
  domain: string
  author: PublicKeyHex
}

const failed = (failure: RemoteFailure, domain: string | null, handle: string | null): Failed => ({ ok: false, failure, domain, handle })

/** Whether a domain is this computer's or an IP address, either of which a hostile answer could aim the reader at. */
function isLocalOrIp(domain: string): boolean {
  const host = domain.replace(/:[0-9]+$/u, '')
  return host === 'localhost' || host.endsWith('.localhost') || /^[0-9]{1,3}(?:\.[0-9]{1,3}){3}$/u.test(host)
}

/**
 * Whether an answer from `from` may send the reader on to `to`: a place on this
 * computer or at an IP address only from another such place, so a public
 * instance can't make the reader's Aleph call into its own network.
 */
export function mayFollow(from: string, to: string): boolean {
  return !isLocalOrIp(to) || isLocalOrIp(from)
}

/** What the text names: the domain and the id, with the author's key or a handle. */
function parsed(text: string): { domain: string; id: string; author: PublicKeyHex | null; handle: string | null } | null {
  const trimmed = text.trim()
  const keyed = parseReferenceAddress(trimmed)
  if (keyed !== null) return { ...keyed, handle: null }
  const named = parsePageAddress(trimmed) ?? parseTypedReference(trimmed)
  return named === null ? null : { domain: named.domain, id: named.id, author: null, handle: named.handle }
}

/** The key `handle` stands for at `domain`, from a resolution of the name: the claim is believed only when it passes its check. */
async function byHandle(clientOf: ClientOf, domain: string, handle: string): Promise<Place | Failed> {
  const client = clientOf(domain)
  const answer = await client.resolveHandle({ params: { name: handle } })
  if (answer.ok) return { domain, author: answer.value.author }
  if (answer.code === 'not-found') return failed('no-name', domain, handle)
  if (answer.code !== 'released') return failed(refusalOf(answer.code, client) === 'unreachable' ? 'unreachable' : 'not-instance', domain, handle)
  const release = releaseHolds(answer.error?.release, { domain })
  if (release === null) return failed('unchecked', domain, handle)
  const moved = release.moved_to
  return moved !== undefined && mayFollow(domain, moved) ? { domain: moved, author: release.author } : failed('left', domain, handle)
}

/** The key `handle` stands for, asked at `domain` and at the instance its well-known answer names, once. */
async function keyOf(clientOf: ClientOf, domain: string, handle: string): Promise<Place | Failed> {
  let at = domain
  for (let asked = 0; ; asked++) {
    const client = clientOf(at)
    const known = await client.wellKnown({ query: { name: handle } })
    if (!known.ok) return failed(refusalOf(known.code, client) === 'unreachable' ? 'unreachable' : 'not-instance', at, handle)
    const { names, instance } = known.value
    const author = Object.hasOwn(names, handle) ? names[handle] : undefined
    if (author !== undefined) return { domain: at, author }
    if (instance === undefined || instance === at || asked > 0) return byHandle(clientOf, at, handle)
    if (!mayFollow(at, instance)) return failed('not-instance', at, handle)
    at = instance
  }
}

/**
 * The node's name, once it is read at `place` and passes its check. A release
 * naming `moved_to` is followed while `follow` holds, which is once.
 */
async function nameAt(clientOf: ClientOf, place: Place, id: string, handle: string | null, follow = true): Promise<{ domain: string; name: string } | Failed> {
  const { domain, author } = place
  const client = clientOf(domain)
  const answer = await client.readBlock({ params: { author, id } })
  if (!answer.ok) {
    const moved = answer.code === 'released' ? releaseHolds(answer.error?.release, { domain, author })?.moved_to : undefined
    if (follow && moved !== undefined && mayFollow(domain, moved)) return nameAt(clientOf, { domain: moved, author }, id, handle, false)
    return failed(refusalOf(answer.code, client), domain, handle)
  }
  if (Buffer.byteLength(JSON.stringify(answer.value)) > BLOCK_BYTES_MOST) return failed('too-large', domain, handle)
  const removal = await askRemoval(client, signerOf(answer.value))
  if (removal === 'unreachable') return failed('unreachable', domain, handle)
  const verdict = checked(answer.value, { author, id, removals: removal === null ? [] : [removal] })
  if (!verdict.ok) return failed(verdict.state === 'removed' ? 'withheld' : verdict.state, domain, handle)
  return { domain, name: remoteName(answer.value.block.content) }
}

/**
 * The reference `text` names, with the node's name and, when the node is one
 * of the reader's own that is live in this workspace, its block id (`own`,
 * D21). A text that is no address, a name no instance holds and a node that
 * fails its check each answer why.
 */
export async function resolve(
  text: string,
  { clientOf, own }: { clientOf: ClientOf; own: (author: PublicKeyHex, id: string) => string | null },
): Promise<RemoteResolved> {
  const named = parsed(text)
  if (named === null) return failed('not-an-address', null, null)
  const { id, handle } = named
  const place = named.author !== null ? { domain: named.domain, author: named.author } : await keyOf(clientOf, named.domain, handle ?? '')
  if ('ok' in place) return place
  const read = await nameAt(clientOf, place, id, handle)
  if ('ok' in read) return read
  return { ok: true, reference: { domain: read.domain, author: place.author, id }, name: read.name, own: own(place.author, id) }
}
