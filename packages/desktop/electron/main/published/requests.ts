// The writes of one publishing call (the N4 plan's §4.5 and D12). Its blocks
// and requests to unpublish are packed, in the order the call gives them, into
// writes of at most the instance's `items_per_write` and 90% of its
// `request_bytes`, so a call that fits one write is one write, which the
// instance applies whole or refuses whole. Each write is signed inside one
// loan of the device key, in units of `PUBLISH_UNIT_MS`, and sent once the
// seed is wiped. A cancel takes effect between two writes.

import { canonicalJson, fingerprintOfCanonical, signBlock, signTombstone } from '@aleph/identity'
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
/** The share of the instance's `request_bytes` a write fills at most, which leaves room for the JSON around the documents. */
const ROOM = 0.9

/**
 * One document of a call: a block's body to sign, with the fingerprint the
 * instance will list for it, or an address to unpublish as of `at` (Unix
 * milliseconds).
 */
export type Item = ({ kind: 'block'; body: PublishedBlock; fresh: boolean; fingerprint: DigestHex } | { kind: 'tombstone'; id: string; at: number }) & {
  bytes: number
}

/** A block's body to sign. `fresh` is one the instance didn't hold before the call, which a call cut short takes back. Its canonical JSON is made once, for its size and its fingerprint. */
export function blockItem(body: PublishedBlock, fresh: boolean): Item {
  const json = canonicalJson(body)
  return { kind: 'block', body, fresh, fingerprint: fingerprintOfCanonical(json), bytes: Buffer.byteLength(json) + PROOF_BYTES }
}

/** A request to unpublish the address `id` as of `at`. */
export function tombstoneItem(id: string, at: number): Item {
  return { kind: 'tombstone', id, at, bytes: Buffer.byteLength(id) + TOMBSTONE_BYTES + PROOF_BYTES }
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
 * call's last item, the node itself, goes in the last. No items, no write.
 */
export function packRequests(items: readonly Item[], card: SignedProfile | null, limits: InstanceLimits): Request[] {
  if (items.length === 0) return []
  const room = Math.floor(limits.request_bytes * ROOM)
  const requests: Request[] = []
  let current: Request = { items: [], card }
  let count = card === null ? 0 : 1
  let bytes = card === null ? 0 : Buffer.byteLength(canonicalJson(card))
  for (const item of items) {
    if (count > 0 && (count + 1 > limits.items_per_write || bytes + item.bytes > room)) {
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
    let until = performance.now() + PUBLISH_UNIT_MS
    for (const item of request.items) {
      if (item.kind === 'block') publish.push(signBlock(item.body, seed, signer))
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
    if (request.card !== null) body.profile = request.card
    return { body, device: signer.device }
  })
}

/** Which document a refused write names: the address of a block or a request to unpublish, or the card. */
export interface Refused {
  id: string | null
  card: boolean
}

function refusedIn(body: WriteBlocksBody, item: InstanceError['item']): Refused | null {
  if (item === undefined) return null
  if (item.list === 'profile') return { id: null, card: true }
  const id = item.list === 'publish' ? body.publish?.[item.index]?.block.id : body.unpublish?.[item.index]?.tombstone.id
  return { id: id ?? null, card: false }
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
  const total = requests.reduce((sum, request) => sum + request.items.length, 0)
  let done = 0
  let device: PublicKeyHex | null = null
  for (const request of requests) {
    if (run.signal?.aborted === true) return { ok: false, reason: 'cancelled', refused: null }
    const signed = await signRequest(run.identity, run.author, request, (n) => progress?.({ root, phase: 'signing', done: done + n, total }))
    if (!signed.ok) return { ok: false, reason: signed.reason, refused: null }
    progress?.({ root, phase: 'sending', done, total })
    const answer = await run.client.writeBlocks({ body: signed.value.body })
    if (!answer.ok) return { ok: false, reason: answer.code, refused: refusedIn(signed.value.body, answer.error?.item) }
    done += request.items.length
    device = signed.value.device
    run.stored(request)
  }
  return { ok: true, device }
}
