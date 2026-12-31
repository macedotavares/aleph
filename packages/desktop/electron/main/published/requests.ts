// The writes of one publishing call (the N4 plan's §4.5 and D12). Its blocks
// and requests to unpublish are packed, in the order the call gives them, into
// writes of at most the instance's `items_per_write` and 90% of its
// `request_bytes`, so a call that fits one write is one write, which the
// instance applies whole or refuses whole. Each write is signed inside one
// loan of the device key, in units of `PUBLISH_UNIT_MS`, and sent once the
// seed is wiped. A cancel takes effect between two writes.

import { canonicalJson, fingerprintOfCanonical, signBlock, signNodeRelease, signTombstone } from '@aleph/identity'
import {
  PUBLISH_UNIT_MS,
  type DigestHex,
  type InstanceError,
  type InstanceLimits,
  type PublicKeyHex,
  type PublishedBlock,
  type PublishFailure,
  type PublishingResult,
  type PublishProgress,
  type SignedBlock,
  type SignedNodeRelease,
  type SignedProfile,
  type SignedTombstone,
  type WriteBlocksBody,
} from '@aleph/shared'
import type { PublishClient } from './client.js'
import { withKey, type DeviceKeyHolder } from './device-key.js'
import { nextUnit } from './units.js'

/**
 * What a signature and the signer's proof add to a document, with room to
 * spare: about 600 bytes, of which the device's statement is most. A write is
 * packed before it is signed, so its size is counted with this.
 */
const PROOF_BYTES = 1024
/** What a request to unpublish's body takes beside its id: the version, the author's key and the time. */
const TOMBSTONE_BYTES = 160
/** What a release record's body takes beside its id: what a request to unpublish's does, its number and the time of the latest one announced. */
const RELEASE_BYTES = TOMBSTONE_BYTES + 80
/** The share of the instance's `request_bytes` a write fills at most, which leaves room for the JSON around the documents. */
const ROOM = 0.9

/** What a release record says of the author's node `id`. The times are in Unix milliseconds. */
export interface NodeRelease {
  id: string
  number: number
  /** When the node's latest announced release was made: `releasedAt` for one announced itself, null while none was. */
  announcedAt: number | null
  releasedAt: number
}

/**
 * One document of a call: a block's body to sign, with the fingerprint the
 * instance will list for it, an address to unpublish as of `at` (Unix
 * milliseconds), or a node's release record.
 */
export type Item = (
  | { kind: 'block'; body: PublishedBlock; fresh: boolean; fingerprint: DigestHex }
  | { kind: 'tombstone'; id: string; at: number }
  | { kind: 'release'; release: NodeRelease }
) & { bytes: number }

/** A block's body to sign. `fresh` is one the instance didn't hold before the call, which a call cut short takes back. Its canonical JSON is made once, for its size and its fingerprint. */
export function blockItem(body: PublishedBlock, fresh: boolean): Item {
  const json = canonicalJson(body)
  return { kind: 'block', body, fresh, fingerprint: fingerprintOfCanonical(json), bytes: Buffer.byteLength(json) + PROOF_BYTES }
}

/** A request to unpublish the address `id` as of `at`. */
export function tombstoneItem(id: string, at: number): Item {
  return { kind: 'tombstone', id, at, bytes: Buffer.byteLength(id) + TOMBSTONE_BYTES + PROOF_BYTES }
}

export function releaseItem(release: NodeRelease): Item {
  return { kind: 'release', release, bytes: Buffer.byteLength(release.id) + RELEASE_BYTES + PROOF_BYTES }
}

/** One write: its documents in order, and the display name's card when the write carries it. */
export interface Request {
  items: Item[]
  card: SignedProfile | null
}

/**
 * `items` packed in their order into writes the instance takes, the card in
 * the first, where it counts as one more item (N3 refuses a write past
 * `items_per_write` as `malformed`). Every write but the last is full, so the
 * call's last item, the node itself, goes in the last. A release record goes in
 * the write of the item before it, so a node never lands without its record.
 * No items, no write.
 */
export function packRequests(items: readonly Item[], card: SignedProfile | null, limits: InstanceLimits): Request[] {
  if (items.length === 0) return []
  const room = Math.floor(limits.request_bytes * ROOM)
  const requests: Request[] = []
  let current: Request = { items: [], card }
  let count = card === null ? 0 : 1
  let bytes = card === null ? 0 : Buffer.byteLength(canonicalJson(card))
  for (const [i, item] of items.entries()) {
    const next = items[i + 1]
    const beside = item.kind !== 'release' && next?.kind === 'release' ? next : null
    const [more, size] = beside === null ? [1, item.bytes] : [2, item.bytes + beside.bytes]
    if (count > 0 && (count + more > limits.items_per_write || bytes + size > room)) {
      requests.push(current)
      current = { items: [], card: null }
      count = 0
      bytes = 0
    }
    current.items.push(item)
    count += 1
    bytes += item.bytes
  }
  requests.push(current)
  return requests
}

/** A write signed: the request's body, and the device that signed it. */
interface Signed {
  body: WriteBlocksBody
  device: PublicKeyHex
}

/** `request` signed by this computer's device for `author`, in units of `PUBLISH_UNIT_MS`, telling `signed` how many are done after each unit. */
async function signRequest(
  identity: DeviceKeyHolder,
  author: PublicKeyHex,
  request: Request,
  signed: (done: number) => void,
): Promise<PublishingResult<Signed>> {
  return withKey(identity, async (seed, signer) => {
    const publish: SignedBlock[] = []
    const unpublish: SignedTombstone[] = []
    const releases: SignedNodeRelease[] = []
    let until = performance.now() + PUBLISH_UNIT_MS
    for (const item of request.items) {
      if (item.kind === 'block') publish.push(signBlock(item.body, seed, signer))
      else if (item.kind === 'release') releases.push(signNodeRelease({ ...item.release, author }, seed, signer))
      else unpublish.push(signTombstone({ id: item.id, author, unpublishedAt: item.at }, seed, signer))
      if (performance.now() >= until) {
        signed(publish.length + unpublish.length)
        await nextUnit()
        until = performance.now() + PUBLISH_UNIT_MS
      }
    }
    const body: WriteBlocksBody = {}
    if (publish.length > 0) body.publish = publish
    if (unpublish.length > 0) body.unpublish = unpublish
    if (releases.length > 0) body.releases = releases
    if (request.card !== null) body.profile = request.card
    return { body, device: signer.device }
  })
}

/** Which document a refused write names: the address of a block, a request to unpublish or a release record, or the card. */
export interface Refused {
  id: string | null
  card: boolean
}

function refusedIn(body: WriteBlocksBody, item: InstanceError['item']): Refused | null {
  if (item === undefined) return null
  if (item.list === 'profile') return { id: null, card: true }
  const ids = {
    publish: body.publish?.[item.index]?.block.id,
    unpublish: body.unpublish?.[item.index]?.tombstone.id,
    releases: body.releases?.[item.index]?.record.id,
  }
  return { id: ids[item.list] ?? null, card: false }
}

/** What a run of writes needs: who signs, where it goes, and what the caller hears. */
export interface Run {
  identity: DeviceKeyHolder
  client: PublishClient
  author: PublicKeyHex
  root: string
  progress?: (progress: PublishProgress) => void
  signal?: AbortSignal
  /** Told of each write the instance stored, in order. */
  stored: (request: Request) => void
}

/** How a run of writes ended: the device that signed (null when there was none to send), or why it stopped and what the refusal named. */
export type RunOutcome = { ok: true; device: PublicKeyHex | null } | { ok: false; reason: PublishFailure; refused: Refused | null }

/**
 * Sends `requests` in order, each signed just before it goes. A cancel is
 * read before each write, so it takes effect between two. The first failure
 * ends the run: the key's refusal, the client's code (`unreachable` and
 * `bad-answer` among them) or the instance's, with the document it names.
 */
export async function sendRequests(run: Run, requests: readonly Request[]): Promise<RunOutcome> {
  const { root, progress } = run
  // A release record isn't one of the blocks the person is told of.
  const blocksIn = (request: Request): number => request.items.filter((item) => item.kind !== 'release').length
  const total = requests.reduce((sum, request) => sum + blocksIn(request), 0)
  let done = 0
  let device: PublicKeyHex | null = null
  for (const request of requests) {
    if (run.signal?.aborted === true) return { ok: false, reason: 'cancelled', refused: null }
    const signed = await signRequest(run.identity, run.author, request, (n) => progress?.({ root, phase: 'signing', done: done + n, total }))
    if (!signed.ok) return { ok: false, reason: signed.reason, refused: null }
    progress?.({ root, phase: 'sending', done, total })
    const answer = await run.client.writeBlocks({ body: signed.value.body })
    if (!answer.ok) return { ok: false, reason: answer.code, refused: refusedIn(signed.value.body, answer.error?.item) }
    done += blocksIn(request)
    device = signed.value.device
    run.stored(request)
  }
  return { ok: true, device }
}
