// Publish, Publish changes and Unpublish (the N4 plan's §4.5, D12 and D13).
//
// Before any write, the person's list is read again from the instance into
// `receipts` (`refreshReceipts`). `send` reads the node (`plan.ts`), compares
// it with that list (`diff.ts`) and sends what differs: new versions at the
// call's time, which is one second past the newest time the instance holds
// for any of them, so two pushes never tie. A push that changes what readers
// see carries the node's release record (`releases.ts`). `unpublish` sends a request to
// unpublish for the node and for each of its blocks that no other published
// node holds. The mark in the notes is written, or cleared, only once the
// instance has answered for the node itself, and the cache's three tables are
// written then. Every pass over the node's rows, and every write of the cache
// that grows with it, runs in units (units.ts), so a node of any size holds
// the main process one unit at a stretch.
//
// A call of more than one write keeps a journal row (D12), and every call
// keeps one while it writes the cache, which closes with the cache's last
// write. A publish cut short is taken back at once, its fresh blocks
// unpublished, and a row that remains (the network went, the app quit) is
// settled by the next `refreshReceipts`, which also finishes an unpublish cut
// short. A `stale` or `conflict` is tried once more with the list read again,
// signed one second past what the instance holds at the address the refusal
// named: the list leaves out unpublished addresses, so that address is read
// with `readBlock`, whose `unpublished` refusal carries the request's time.

import type { Database } from 'better-sqlite3'
import { stampOf, timeOf } from '@aleph/identity'
import {
  type BlockSummary,
  type InstanceLimits,
  type NodeReleaseSummary,
  type PublicKeyHex,
  type Takedown,
  type PublishFailure,
  type PublishingResult,
  type PublishProgress,
  type SignedProfile,
} from '@aleph/shared'
import { AppError, type Ctx } from '../services/context.js'
import { markOf, setPublished } from '../services/published-mark.js'
import { inLine } from '../services/write-line.js'
import { infoOf } from './account.js'
import type { PublishClient } from './client.js'
import type { DeviceKeyHolder } from './device-key.js'
import { compareInUnits, stampedAt, type Compared } from './diff.js'
import { nodeName } from './node-name.js'
import { readNode, type NodeKnown, type NodeRead } from './plan.js'
import { pastRelease, releasesOf, sameRelease } from './releases.js'
import { blockItem, packRequests, releaseItem, sendRequests, tombstoneItem, type Item, type NodeRelease, type Refused, type Request } from './requests.js'
import {
  dropJournal,
  dropReceipts,
  dropRoot,
  type JournalEntry,
  type Owner,
  putReceipts,
  putRoot,
  readJournal,
  readMembers,
  readReceipts,
  readReceiptsAt,
  readRoot,
  type Receipt,
  replaceReceipts,
  replaceTakedowns,
  rootsHolding,
  setJournalIds,
  setMembers,
  startJournal,
  takedownOf,
} from './store.js'
import { eachInUnits } from './units.js'

const SECOND_MS = 1000
/** The most addresses one page of the list holds, as text, since a query's values are. */
const LIST_PAGE = '1000'
const never = (): boolean => false
const DONE: PublishingResult = { ok: true, value: null }

/** What a publishing call works with. */
export interface Sender {
  /** The publishing cache, `published.db`. */
  db: Database
  /** The open workspace, or null with none open. */
  getCtx: () => Ctx | null
  identity: DeviceKeyHolder
  client: PublishClient
  /** The key the person publishes under, which holds the handle on the client's instance. */
  author: PublicKeyHex
  /** The app's clock, in Unix milliseconds. */
  clock: () => number
  /** Whether a write named one of the node's blocks since it was last asked: the keeper's `watch`. None by default. */
  touched?: NodeKnown['touched']
  /** Whether a device holds a removal this computer knows. The instance's `withheld` says it too. */
  removed?: (device: PublicKeyHex) => boolean
  /** The display name's latest card, which the first write to an instance carries. */
  card?: () => SignedProfile | null
  /** Runs a write of the notes as the window that asked (`asWindow` of `ipc/graph-changed.ts`, bound by the caller). */
  asWindow?: <T>(write: () => T) => T
}

/** What the person's side of one call hears and says. */
export interface Call {
  progress?: (progress: PublishProgress) => void
  /** Aborted to cancel: it takes effect between two writes. */
  signal?: AbortSignal
  /** A release made quietly, which isn't announced to the people who follow the author. */
  quiet?: boolean
}

/** What a publish sent. `publishedAt` is the node's time on the instance. */
export interface SendOutcome {
  fresh: number
  changed: number
  resigned: number
  gone: number
  requests: number
  publishedAt: string | null
}

/** What an unpublish took down. */
export interface UnpublishOutcome {
  unpublished: number
  requests: number
}

/** A failure as the writes answer it, with the document a refusal named. */
interface Stopped {
  ok: false
  reason: PublishFailure
  refused: Refused | null
}

const ownerOf = (on: Sender): Owner => ({ domain: on.client.domain, author: on.author })
/** Another computer got there first. `not-found` is a release record whose node was unpublished since the list was read. */
const isRace = (reason: PublishFailure): boolean => reason === 'stale' || reason === 'conflict' || reason === 'not-found'
const heldByAnother = (on: Sender, root: string, id: string): boolean => rootsHolding(on.db, ownerOf(on), id).some((other) => other !== root)
const laterOf = (ids: readonly string[], receipts: ReadonlyMap<string, Receipt>, from: number): number =>
  ids.reduce((later, id) => Math.max(later, timeOf(receipts.get(id)?.publishedAt) ?? 0), from)

/** The journal row of one call of more than one write: written before the first, told what the instance stored, deleted at the end. */
class CallJournal {
  private seq: number | null
  private readonly ids: string[]
  /** The latest time the call signed at, which taking its blocks back signs at or past. */
  at = 0

  constructor(
    private readonly on: Sender,
    private readonly root: string,
    private readonly kind: JournalEntry['kind'],
    held: Settling | null = null,
  ) {
    this.seq = held?.seq ?? null
    this.ids = held === null ? [] : [...held.ids]
  }

  open(): void {
    if (this.seq !== null) return
    const { domain, author } = ownerOf(this.on)
    this.seq = startJournal(this.on.db, { root: this.root, domain, author, kind: this.kind, startedAt: this.on.clock() })
  }

  /** The instance stored `request`: a publish keeps its fresh blocks, which taking the call back unpublishes, and an unpublish what it took down. */
  stored(request: Request): void {
    if (this.seq === null) return
    for (const item of request.items) {
      if (this.kind === 'publish' && item.kind === 'block' && item.fresh) this.ids.push(item.body.id)
      if (this.kind === 'unpublish' && item.kind === 'tombstone') this.ids.push(item.id)
    }
    setJournalIds(this.on.db, this.seq, this.ids)
  }

  held(): Settling | null {
    return this.seq === null ? null : { seq: this.seq, root: this.root, kind: this.kind, ids: [...this.ids] }
  }

  close(): void {
    if (this.seq !== null) dropJournal(this.on.db, this.seq)
    this.seq = null
  }
}

/** What settling a row needs of it. */
type Settling = Pick<JournalEntry, 'seq' | 'root' | 'kind' | 'ids'>

const receiptOf = (block: BlockSummary): Receipt => ({
  id: block.id,
  fingerprint: block.fingerprint,
  publishedAt: block.published_at,
  updatedAt: block.updated_at,
  device: block.device,
  withheld: block.withheld === true,
  takenDown: block.taken_down ?? null,
})

/** What the instance's operator took down of the person's. An instance from before the takedowns has no such list, and holds none. */
async function takedownsOf(on: Sender): Promise<PublishingResult<Takedown[]>> {
  const down = await on.client.listTakedowns({ params: { author: on.author } })
  if (down.ok) return { ok: true, value: down.value.takedowns }
  return down.code === 'not-found' ? { ok: true, value: [] } : { ok: false, reason: down.code, domain: on.client.domain }
}

/** What the instance lists for the person, read whole into `receipts`, a page of 1,000 at a time. A `not-found` is an account the instance no longer has. */
async function readList(on: Sender): Promise<PublishingResult> {
  const { domain } = on.client
  const receipts: Receipt[] = []
  let after: string | undefined
  do {
    const query = { limit: LIST_PAGE, ...(after === undefined ? {} : { after }) }
    const page = await on.client.listBlocks({ params: { author: on.author }, query })
    if (!page.ok) return { ok: false, reason: page.code === 'not-found' ? 'no-account' : page.code, domain }
    for (const block of page.value.blocks) receipts.push(receiptOf(block))
    const next = page.value.more
    // A page that doesn't move past the last would be read for ever.
    if (next !== undefined && after !== undefined && next <= after) return { ok: false, reason: 'bad-answer', domain }
    after = next
  } while (after !== undefined)
  const down = await takedownsOf(on)
  if (!down.ok) return down
  await replaceReceipts(on.db, ownerOf(on), receipts)
  replaceTakedowns(on.db, ownerOf(on), down.value)
  return DONE
}

/**
 * Reads the person's list again into `receipts`, then settles every journal
 * row of this account that a call left: a publish is taken back and an
 * unpublish finished. `limits` are the instance's, read when a row needs them
 * and none are given. Answers `no-account` when the instance doesn't know the
 * person, and the first failure of a settle.
 */
export async function refreshReceipts(on: Sender, limits?: InstanceLimits): Promise<PublishingResult> {
  const listed = await readList(on)
  if (!listed.ok) return listed
  const { domain, author } = ownerOf(on)
  const left = readJournal(on.db).filter((entry) => entry.domain === domain && entry.author === author)
  if (left.length === 0) return DONE
  let known = limits
  if (known === undefined) {
    const info = await infoOf(on.client)
    if (!info.ok) return info
    known = info.value.limits
  }
  for (const entry of left) {
    const settled = await settle(on, entry, known, 0)
    if (!settled.ok) return settled
  }
  return DONE
}

/**
 * Settles a call cut short. A publish's fresh blocks get requests to
 * unpublish, signed no earlier than `floor` and the times the list holds for
 * them, and the row is deleted once the instance stored them all, each write
 * taking its ids off the row. A node that never landed also loses the members
 * the call had begun to keep. An unpublish is finished, which clears the mark,
 * so it waits for an open workspace.
 */
async function settle(on: Sender, entry: Settling, limits: InstanceLimits, floor: number): Promise<PublishingResult> {
  if (entry.kind === 'unpublish') {
    if (on.getCtx() === null) return DONE
    const finished = await takeDown(on, entry.root, limits, {}, new CallJournal(on, entry.root, 'unpublish', entry))
    return finished.ok ? DONE : finished
  }
  const owner = ownerOf(on)
  const at = laterOf(entry.ids, await readReceiptsAt(on.db, owner, entry.ids), Math.max(on.clock(), floor))
  let left = [...entry.ids]
  const stored = (request: Request): void => {
    const taken = new Set(request.items.map((item) => (item.kind === 'tombstone' ? item.id : '')))
    left = left.filter((id) => !taken.has(id))
    setJournalIds(on.db, entry.seq, left)
  }
  const requests = packRequests(
    entry.ids.map((id) => tombstoneItem(id, at)),
    null,
    limits,
  )
  const written = await sendRequests({ identity: on.identity, client: on.client, author: on.author, root: entry.root, stored }, requests)
  if (!written.ok) return { ok: false, reason: written.reason, domain: owner.domain }
  await dropReceipts(on.db, owner, entry.ids)
  if (readRoot(on.db, entry.root) === null) await setMembers(on.db, entry.root, [])
  dropJournal(on.db, entry.seq)
  return DONE
}

/**
 * Writes the node's mark, or clears it with null, at its turn in the
 * workspace's write line and as the window that asked, then asks for a save.
 * A node deleted for good or moved to the Trash while the call ran takes no
 * mark: it stays public, and Settings lists it as a node that left (D14).
 */
async function mark(on: Sender, root: string, domain: string | null): Promise<void> {
  const open = on.getCtx()
  if (open === null) return
  const asWindow = on.asWindow ?? (<T>(write: () => T): T => write())
  await inLine(open, () => {
    const ctx = on.getCtx()
    if (ctx === null) return
    try {
      asWindow(() => {
        setPublished(ctx, root, domain)
      })
    } catch (error) {
      // why: a node that left the notes or went to the Trash meanwhile carries no mark, and the instance's copy is listed as a node that left.
      if (!(error instanceof AppError)) throw error
    }
  })
}

/** The time the instance holds at `id`: its block's, or that of the request that unpublished it. Zero when it holds neither. */
async function heldAt(on: Sender, id: string): Promise<number> {
  const answer = await on.client.readBlock({ params: { author: on.author, id } })
  if (answer.ok) return timeOf(answer.value.block.published_at) ?? 0
  const tombstone = answer.code === 'unpublished' ? answer.error?.tombstone : undefined
  return timeOf(tombstone?.tombstone.unpublished_at) ?? 0
}

/**
 * The call's time (D13): the later of now, `floor`, and one second past the
 * newest time the instance holds for any body sent as a new version. A request
 * to unpublish is signed at it too, which is never earlier than the block it
 * takes down, and a tie goes to the request.
 */
function callTime(now: number, floor: number, compared: Compared, receipts: ReadonlyMap<string, Receipt>): number {
  const pastChanged = laterOf(
    compared.send.map((body) => body.id),
    receipts,
    0,
  )
  return laterOf(compared.gone, receipts, Math.max(now, floor, pastChanged === 0 ? 0 : pastChanged + SECOND_MS))
}

/** The node's latest release as the instance lists it. `known` is false for an instance from before the records. */
interface Held {
  known: boolean
  latest: NodeReleaseSummary | undefined
}

async function heldRelease(on: Sender, root: string): Promise<PublishingResult<Held>> {
  const listed = await releasesOf(on.client, on.author, root)
  return listed.ok ? { ok: true, value: { known: listed.value !== null, latest: listed.value?.find((one) => one.id === root) } } : listed
}

/**
 * The release record the call sends, or null for none: the next one, at `how.at`,
 * when readers get something new or the instance holds none for the node, and
 * the one it holds, signed again, when the computer that signed it was removed. A
 * quiet release keeps the time of the last announced one, which Following goes by.
 */
function releaseFor(on: Sender, root: string, compared: Compared, { known, latest: held }: Held, how: { at: number; quiet: boolean }): NodeRelease | null {
  if (!known) return null
  if (held === undefined || compared.send.length > 0 || compared.gone.length > 0)
    return { id: root, number: (held?.number ?? 0) + 1, announcedAt: how.quiet ? timeOf(held?.announced_at) : how.at, releasedAt: how.at }
  return held.withheld === true || on.removed?.(held.device) === true ? sameRelease(held) : null
}

/**
 * The call's documents in the order they go: the rows, the requests to
 * unpublish, and the node itself last, so a call of several writes changes
 * the page in its last. Each block's is made in units, with its size and
 * fingerprint.
 */
async function itemsOf(root: string, compared: Compared, at: number, receipts: ReadonlyMap<string, Receipt>): Promise<Item[]> {
  const stamp = stampOf(at)
  const blocks: Item[] = []
  await eachInUnits(compared.resign, (body) => {
    blocks.push(blockItem(body, false))
  })
  await eachInUnits(compared.send, (body) => {
    blocks.push(blockItem(stampedAt(body, stamp), !receipts.has(body.id)))
  })
  const isNode = (item: Item): boolean => item.kind === 'block' && item.body.id === root
  return [...blocks.filter((item) => !isNode(item)), ...compared.gone.map((id) => tombstoneItem(id, at)), ...blocks.filter(isNode)]
}

/**
 * What the instance now holds and which blocks went public with the node,
 * written in units, then the node's state, in one transaction with the
 * deletion of the call's journal row. The row is kept from the first write,
 * so a call cut short among them is settled by the next read of the list.
 */
async function keep(
  on: Sender,
  root: string,
  read: NodeRead,
  done: { items: readonly Item[]; device: PublicKeyHex | null; publishedAt: string | null },
  journal: CallJournal,
): Promise<void> {
  const { db } = on
  const owner = ownerOf(on)
  const sent: Receipt[] = []
  const gone: string[] = []
  for (const item of done.items) {
    if (item.kind === 'tombstone') gone.push(item.id)
    else if (item.kind === 'block' && done.device !== null)
      sent.push({
        id: item.body.id,
        fingerprint: item.fingerprint,
        publishedAt: item.body.published_at,
        updatedAt: item.body.updated_at,
        device: done.device,
        withheld: false,
        takenDown: null,
      })
  }
  journal.open()
  await putReceipts(db, owner, sent)
  await dropReceipts(db, owner, gone)
  await setMembers(db, root, read.members)
  db.transaction(() => {
    putRoot(db, {
      root,
      ...owner,
      title: nodeName(on.getCtx()?.db, root, read.bodies[0]?.content ?? ''),
      state: 'in-step',
      publishedAt: done.publishedAt,
      checkedAt: on.clock(),
    })
    journal.close()
  })()
}

/** One try of a publish. */
interface Attempt {
  limits: InstanceLimits
  journal: CallJournal
  call: Call
  /** The time the call signs at or past: one second past what the instance holds at the address a first try's refusal named. */
  floor: number
  /** Whether the write may carry the card: not after the instance refused it. */
  card: boolean
}

/**
 * Reads the node, compares it with the receipts, sends what differs, and on
 * success keeps what the instance holds and writes the mark. The card goes
 * with the first write to an instance, where the person holds nothing yet.
 */
async function attempt(on: Sender, root: string, a: Attempt): Promise<{ ok: true; value: SendOutcome } | Stopped> {
  a.call.progress?.({ root, phase: 'reading', done: 0, total: 0 })
  const held = await heldRelease(on, root)
  if (!held.ok) return { ok: false, reason: held.reason, refused: null }
  const receipts = await readReceipts(on.db, ownerOf(on))
  const isPublished = (id: string): boolean => receipts.get(id)?.withheld === false
  const read = await readNode(on.getCtx, root, { author: on.author, isPublished, publishedAt: on.clock(), touched: on.touched ?? never })
  if (!read.ok) return { ok: false, reason: read.reason, refused: null }
  const compared = await compareInUnits(
    read.value.bodies,
    receipts,
    [...readMembers(on.db, root), ...read.value.heldBack],
    (id) => heldByAnother(on, root, id),
    on.removed ?? never,
  )
  // The node's release record is no earlier than the node's own block, and past the record before it.
  const floor = laterOf([root], receipts, Math.max(a.floor, pastRelease(held.value.latest)))
  const at = callTime(on.clock(), floor, compared, receipts)
  const items = await itemsOf(root, compared, at, receipts)
  const release = releaseFor(on, root, compared, held.value, { at, quiet: a.call.quiet === true })
  if (release !== null) items.push(releaseItem(release))
  const card = a.card && receipts.size === 0 ? (on.card?.() ?? null) : null
  const requests = packRequests(items, card, a.limits)
  if (requests.length > 1) a.journal.open()
  a.journal.at = Math.max(a.journal.at, at)
  const run = await sendRequests(
    {
      identity: on.identity,
      client: on.client,
      author: on.author,
      root,
      ...a.call,
      stored: (request) => {
        a.journal.stored(request)
      },
    },
    requests,
  )
  if (!run.ok) return run
  const publishedAt = requests.length > 0 ? stampOf(at) : (readRoot(on.db, root)?.publishedAt ?? receipts.get(root)?.publishedAt ?? null)
  await keep(on, root, read.value, { items, device: run.device, publishedAt }, a.journal)
  await mark(on, root, on.client.domain)
  const { fresh, changed, resign, gone } = compared.counts
  return { ok: true, value: { fresh, changed, resigned: resign, gone, requests: requests.length, publishedAt } }
}

/** The title a refusal's line names: of the block a `too-large` names, or of the node `root` when it names none, and of a block under `root` that was taken down. */
function titleRefused(on: Sender, root: string, { reason, refused }: { reason: PublishFailure; refused: Refused | null }): string | undefined {
  if (reason !== 'too-large' && (reason !== 'taken-down' || refused === null || refused.id === root)) return undefined
  const ctx = on.getCtx()
  const id = refused?.id ?? root
  const content = ctx === null ? undefined : markOf(ctx.db, id)?.content
  return content === undefined ? undefined : nodeName(ctx?.db, id, content)
}

/**
 * A call's end. A failure first takes back at once what the call stored (D12),
 * and is told with the instance's domain, with its block limit and the title of
 * what was too large for `too-large`, with the title of a block under the node that
 * was taken down, and as `partial` when the instance kept
 * part of the call because taking it back failed too.
 */
async function closed<T>(
  on: Sender,
  root: string,
  tried: PublishingResult<T> | Stopped,
  journal: CallJournal,
  limits: InstanceLimits,
): Promise<PublishingResult<T>> {
  if (tried.ok) return tried
  const held = journal.held()
  const settled = held === null ? DONE : await settle(on, held, limits, journal.at)
  const partial = held !== null && held.ids.length > 0 && !settled.ok
  const title = titleRefused(on, root, { reason: tried.reason, refused: 'refused' in tried ? tried.refused : null })
  return {
    ok: false,
    reason: tried.reason,
    domain: on.client.domain,
    ...(tried.reason === 'too-large' ? { limit: limits.block_bytes } : {}),
    ...(title === undefined ? {} : { title }),
    ...(partial ? { partial: true as const } : {}),
  }
}

/**
 * Publish and Publish changes of the node `root` (4.5): the list read again,
 * the node read and compared with it, and what differs sent, in one write when
 * it fits. A `stale` or `conflict` is tried once more, and a second refusal is
 * answered. The mark is written only once the instance stored the node.
 */
export async function send(on: Sender, root: string, call: Call = {}): Promise<PublishingResult<SendOutcome>> {
  const info = await infoOf(on.client)
  if (!info.ok) return info
  const { limits } = info.value
  const refreshed = await refreshReceipts(on, limits)
  if (!refreshed.ok) return refreshed
  if (takedownOf(on.db, ownerOf(on), root) !== null) return { ok: false, reason: 'taken-down', domain: on.client.domain }
  const journal = new CallJournal(on, root, 'publish')
  const first = await attempt(on, root, { limits, journal, call, floor: 0, card: true })
  if (first.ok || !isRace(first.reason)) return closed(on, root, first, journal, limits)
  const listed = await readList(on)
  if (!listed.ok) return closed(on, root, listed, journal, limits)
  const named = first.refused?.id ?? null
  const floor = named === null ? 0 : (await heldAt(on, named)) + SECOND_MS
  const second = await attempt(on, root, { limits, journal, call, floor, card: first.refused?.card !== true })
  return closed(on, root, second, journal, limits)
}

/** The blocks that went public with `root`: the cache's, or, for a node this computer hasn't read since another published it, its walk now, so no row of it stays public. */
export async function membersOf(on: Sender, root: string): Promise<string[]> {
  if (readRoot(on.db, root) !== null) return readMembers(on.db, root)
  const read = await readNode(on.getCtx, root, { author: on.author, isPublished: never, publishedAt: on.clock(), touched: never })
  return read.ok ? [...read.value.members, ...read.value.heldBack] : [root]
}

/** One try of an unpublish: a request for each address the instance lists that no other published node holds, the node's last. */
async function downOnce(
  on: Sender,
  root: string,
  members: readonly string[],
  run: { limits: InstanceLimits; call: Call; journal: CallJournal },
): Promise<{ ok: true; ids: string[]; requests: number } | Stopped> {
  const receipts = await readReceipts(on.db, ownerOf(on))
  // A look-up in the cache for each block, so in units.
  const ids: string[] = []
  await eachInUnits([...members.filter((id) => id !== root), root], (id) => {
    if (receipts.has(id) && !heldByAnother(on, root, id)) ids.push(id)
  })
  const at = laterOf(ids, receipts, on.clock())
  const requests = packRequests(
    ids.map((id) => tombstoneItem(id, at)),
    null,
    run.limits,
  )
  if (requests.length > 1) run.journal.open()
  const sent = await sendRequests(
    {
      identity: on.identity,
      client: on.client,
      author: on.author,
      root,
      ...run.call,
      stored: (request) => {
        run.journal.stored(request)
      },
    },
    requests,
  )
  return sent.ok ? { ok: true, ids, requests: requests.length } : sent
}

/** Takes the node down, tries once more after a `stale` or `conflict`, and once the instance answered for all of it, forgets the node and clears its mark. */
async function takeDown(on: Sender, root: string, limits: InstanceLimits, call: Call, journal: CallJournal): Promise<PublishingResult<UnpublishOutcome>> {
  const members = await membersOf(on, root)
  let down = await downOnce(on, root, members, { limits, call, journal })
  if (!down.ok && isRace(down.reason)) {
    const listed = await readList(on)
    if (!listed.ok) return { ...listed, domain: on.client.domain }
    down = await downOnce(on, root, members, { limits, call, journal })
  }
  if (!down.ok) return { ok: false, reason: down.reason, domain: on.client.domain }
  const { ids } = down
  // The row is kept from the first write of the cache, so an unpublish cut short among them is finished by the next read of the list.
  journal.open()
  await dropReceipts(on.db, ownerOf(on), ids)
  await dropRoot(on.db, root)
  journal.close()
  await mark(on, root, null)
  return { ok: true, value: { unpublished: ids.length, requests: down.requests } }
}

/**
 * Unpublish of the node `root` (4.5): the list read again, then a request to
 * unpublish for the node and for every block of it no other published node
 * holds, at the later of now and the newest time the instance holds for them.
 * A node inside another published node takes nothing down. The mark is
 * cleared only once the instance answered. A node neither the cache nor the
 * instance knows answers `not-published`.
 */
export async function unpublish(on: Sender, root: string, call: Call = {}): Promise<PublishingResult<UnpublishOutcome>> {
  const info = await infoOf(on.client)
  if (!info.ok) return info
  const refreshed = await refreshReceipts(on, info.value.limits)
  if (!refreshed.ok) return refreshed
  if (readRoot(on.db, root) === null && !(await readReceiptsAt(on.db, ownerOf(on), [root])).has(root))
    return { ok: false, reason: 'not-published', domain: on.client.domain }
  return takeDown(on, root, info.value.limits, call, new CallJournal(on, root, 'unpublish'))
}
