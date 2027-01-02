// The release a node's link for viewing opens (docs/formats/shared-node.md, The release a link opens):
// the node as its owner last released it, compressed and sealed as one piece under a key drawn for that
// one sealing. The link's answer, which the node's key signs, names the piece by its digest and carries
// its key sealed for the link, so one signature covers every block, and no block of another release can
// be mixed in. The blocks carry no signature of their own, so no instance takes one as public.

import { randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import {
  LINK_RELEASE_TEXT_BYTES,
  linkReleaseProblems,
  type DigestHex,
  type LinkAnswer,
  type LinkRelease,
  type LinkReleaseCheck,
  type PublishedBlock,
  type RoomOpen,
} from '@aleph/shared'
import { BOX_KEY_BYTES, NONCE_BYTES, openWith, sealWith } from './box.js'
import { openLinkBox } from './node-link.js'
import { digestOf } from './shapes.js'

const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)

/** A link's answer that opens a release. */
export type ReleaseAnswer = Extract<LinkAnswer, { opens: 'release' }>

/** A release sealed: its bytes, their SHA-256 for the answer, and the key they were sealed under, for the answer's box. */
export interface SealedLinkRelease {
  sealed: Uint8Array
  digest: DigestHex
  key: Uint8Array
}

/**
 * A release's canonical JSON, compressed. `blocks` are the canonical JSON of each block, the node's first, so a caller
 * with many makes them a few at a time. The compressing runs off the calling thread.
 */
export const packLinkRelease = (release: Pick<LinkRelease, 'number' | 'released_at'>, blocks: readonly string[]): Promise<Uint8Array> =>
  gzipAsync(Buffer.from(`{"blocks":[${blocks.join(',')}],"number":${release.number},"released_at":${JSON.stringify(release.released_at)},"v":1}`, 'utf8'))

/** `packed` sealed under a key drawn for this one sealing. Sealed again after a reset, it opens by no key from before. */
export function sealLinkRelease(packed: Uint8Array): SealedLinkRelease {
  const key = new Uint8Array(randomBytes(BOX_KEY_BYTES))
  const sealed = sealWith(key, new Uint8Array(randomBytes(NONCE_BYTES)), packed)
  return { sealed, digest: digestOf(sealed), key }
}

/** What `sealed` holds, still compressed, where it is the piece `answer` names and `under`, the link's release key, opens it. */
export function unsealLinkRelease(answer: ReleaseAnswer, sealed: Uint8Array, under: Uint8Array): Uint8Array | 'wrong-digest' | 'wrong-key' {
  if (digestOf(sealed) !== answer.digest) return 'wrong-digest'
  const key = openLinkBox(under, answer.box)
  const packed = key === null ? null : openWith(key, sealed)
  key?.fill(0)
  return packed ?? 'wrong-key'
}

/** The text in `packed` as a value, or null for bytes that are no compressed JSON, or that hold more than a reader takes. */
async function valueIn(packed: Uint8Array): Promise<unknown> {
  try {
    return JSON.parse((await gunzipAsync(packed, { maxOutputLength: LINK_RELEASE_TEXT_BYTES })).toString('utf8')) as unknown
  } catch {
    // why: bytes that don't read as a release are a refusal, whatever is wrong with them.
    return null
  }
}

/** Whether `blocks` are the node `open` names and what is under it: the node first, each block its owner's, none twice, and each reached from the node by the rows the blocks name, none of which is missing. */
function areOf(open: RoomOpen, blocks: readonly PublishedBlock[]): boolean {
  const byId = new Map(blocks.map((block) => [block.id, block]))
  if (blocks[0]?.id !== open.node || byId.size !== blocks.length || blocks.some(({ author }) => author !== open.subject)) return false
  const reached = new Set([open.node])
  // A set walked while it grows gives each id added to it its turn.
  for (const id of reached) {
    const block = byId.get(id)
    if (block === undefined) return false
    for (const child of block.children ?? []) reached.add(child)
  }
  return reached.size === blocks.length
}

/**
 * The release `answer` opens for whoever has the link, read from `sealed`. `open` is the room's open, and both it and
 * the answer have passed `checkControl` for the link's own room. The checks run in this order, and the first that fails
 * gives the answer: the bytes are those the answer names (`wrong-digest`); `under`, the link's release key, opens the
 * answer's box, and what it holds opens the bytes (`wrong-key`); they hold a release (`malformed`), of the number the
 * answer says (`wrong-number`), whose blocks are the node's (`wrong-node`).
 */
export async function openLinkRelease(input: { open: RoomOpen; answer: ReleaseAnswer; sealed: Uint8Array; under: Uint8Array }): Promise<LinkReleaseCheck> {
  const { open, answer, sealed, under } = input
  const packed = unsealLinkRelease(answer, sealed, under)
  if (typeof packed === 'string') return { ok: false, reason: packed }
  const value = await valueIn(packed)
  if (linkReleaseProblems(value).length > 0) return { ok: false, reason: 'malformed' }
  const release = value as LinkRelease
  if (release.number !== answer.release) return { ok: false, reason: 'wrong-number' }
  return areOf(open, release.blocks) ? { ok: true, release } : { ok: false, reason: 'wrong-node' }
}
