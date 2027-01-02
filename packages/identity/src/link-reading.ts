// The copy a page reads through a link that lets people edit (docs/formats/shared-node.md, The reading copy), as the app
// packs it and the relay hands it over. The seal is a record's (`sealReading`), and a browser opens it (`browser/`).

import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { LINK_READ_PURPOSE, LINK_READ_WITHIN_MS, linkReadProblems, type LinkRead, type LinkReadBody, type LinkReading, type PublicKeyHex } from '@aleph/shared'
import { canonicalJson } from './canonical-json.js'
import { signBytes } from './keys.js'
import { signingBytes, stampOf, timeOf, verifiesUnder } from './shapes.js'

const gzipAsync = promisify(gzip)

/** A copy's canonical JSON, compressed off the calling thread. `blocks` are the canonical JSON of each block, the node's first. */
export function packLinkReading({ made_at, card }: Pick<LinkReading, 'made_at' | 'card'>, blocks: readonly string[]): Promise<Uint8Array> {
  const carded = card === undefined ? '' : `"card":${canonicalJson(card)},`
  return gzipAsync(Buffer.from(`{"blocks":[${blocks.join(',')}],${carded}"made_at":${JSON.stringify(made_at)},"v":1}`, 'utf8'))
}

/** A request to read `room` at the relay at `relay`, signed by the link's key, as a browser with the link makes one. */
export function signLinkRead(input: { room: PublicKeyHex; relay: string; at: number }, linkSeed: Uint8Array): LinkRead {
  const read: LinkReadBody = { v: 1, room: input.room, relay: input.relay, asked_at: stampOf(input.at) }
  return { read, sig: signBytes(linkSeed, signingBytes(LINK_READ_PURPOSE, read)) }
}

/** What a relay holds a request to read against: its own address, the time, and the key of the link that lets people edit the room now, null for none. */
export interface LinkReadKnown {
  relay: string
  now: number
  linkOf: (room: PublicKeyHex) => PublicKeyHex | null
}

/**
 * Whether `value` is a request by whoever has the link that lets people edit a room. The checks run in this order, and
 * the first that fails gives the answer: its shape (`malformed`); the relay it names is this one (`wrong-relay`); its
 * time is within five minutes of the relay's (`wrong-time`); such a link holds and its key signed the request
 * (`no-link`), which is one answer, so that it says nothing of a room to whoever lacks its link. Never throws.
 */
export function checkLinkRead(
  value: unknown,
  { relay, now, linkOf }: LinkReadKnown,
): { ok: true; room: PublicKeyHex } | { ok: false; reason: 'malformed' | 'wrong-relay' | 'wrong-time' | 'no-link' } {
  if (linkReadProblems(value).length > 0) return { ok: false, reason: 'malformed' }
  const { read, sig } = value as LinkRead
  if (read.relay !== relay) return { ok: false, reason: 'wrong-relay' }
  if (Math.abs((timeOf(read.asked_at) ?? 0) - now) > LINK_READ_WITHIN_MS) return { ok: false, reason: 'wrong-time' }
  const link = linkOf(read.room)
  return link !== null && verifiesUnder(link, LINK_READ_PURPOSE, read, sig) ? { ok: true, room: read.room } : { ok: false, reason: 'no-link' }
}
