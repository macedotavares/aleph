// Reading another person's node into remote.db (the N5 plan's §4.2 to §4.4):
// a node's own block for its row (`readHead`), and a block with the rows under
// it when the row opens (`readUnder`). Each block of an answer is checked before
// any part of it is kept as shown, with its signer's removal looked up first and
// at most `SIGNERS_MOST` signers looked up in one answer. An answer is taken up
// to `TREE_READ_MOST` blocks, whatever it holds, and checked a piece at a time
// (`eachInUnits`), so the main process is never held for long.
//
// A refusal is believed only from the document that proves it. When the author
// withdrew the node (unpublished it, the instance holds it back, or the author
// left with no new place to follow), its text leaves the cache at once and the
// node keeps only its state. An instance that didn't answer withdraws nothing,
// so the copy stays.

import type { Database as Db } from 'better-sqlite3'
import {
  AUTHOR_NAME_MOST,
  BLOCK_BYTES_MOST,
  FRESH_MS,
  remoteName,
  remoteText,
  SIGNERS_MOST,
  TREE_READ_MOST,
  TREE_READ_SMALL,
  type DeviceRemoval,
  type InstanceError,
  type PublicKeyHex,
  type RemoteAuthor,
  type RemoteHead,
  type RemoteReference,
  type RemoteRow,
  type RemoteState,
  type RemoteUnder,
  type SignedBlock,
} from '@aleph/shared'
import { eachInUnits } from '../published/units.js'
import { cardName, checked, claimedName, releaseHolds, signerOf, unpublishedAt } from './check.js'
import { askRemoval, refusalOf, type ClientOf, type RemoteClient, type Signer } from './client.js'
import type { Placed } from './placed.js'
import { mayFollow } from './resolve.js'
import { fieldsOf, rowOf } from './rows.js'
import {
  FREEZES,
  authorOf,
  blockOf,
  childrenOf,
  dropNodeText,
  keeps,
  keptUnder,
  makeRoom,
  nodeOf,
  putAuthor,
  putBlocks,
  putNode,
  putRemoval,
  removalOf,
  type KeptBlock,
  type ReadBlock,
} from './store.js'

/** What a read needs beside the cache: the clients of the instances, and the app's clock. */
export interface Reader {
  clientOf: ClientOf
  now: () => number
  /** Whether the reader put the node in their outline, which keeps its text when its author stops sharing it. */
  placed?: Placed
}

/** The rows under a block as a read found them, and what the read found of that block. */
export type UnderRead = RemoteUnder & { state: RemoteState }

/** The states in which the row shows the kept copy: the instance said nothing against it. */
const SHOWS_COPY: ReadonlySet<RemoteState> = new Set(['reading', 'shown', 'unreachable'])
/** The states in which the author withdrew the node, whose text then goes at once, unless the reader placed it. */
const WITHDRAWN: ReadonlySet<RemoteState> = new Set(['unpublished', 'withheld', 'left'])

/**
 * Whether the row shows a copy: the kept one, or the frozen one of a node its
 * author stopped sharing after the reader placed it (rules 18 and 19 of
 * docs/plans/network.md). What an instance holds back is never kept.
 */
const showsCopy = (db: Db, reference: RemoteReference, state: RemoteState): boolean =>
  SHOWS_COPY.has(state) || (FREEZES.has(state) && keeps(db, reference, reference.id))

/** Whether the node has a copy to show now. */
export function hasCopy(db: Db, reference: RemoteReference): boolean {
  const node = nodeOf(db, reference.author, reference.id)
  return node !== null && showsCopy(db, reference, node.state)
}

const parsed = (signed: string): SignedBlock => JSON.parse(signed) as SignedBlock
const signerKey = ({ person, device }: Signer): string => `${person}/${device}`

/** The domain to ask for a node: the one that answered last, else the reference's own. */
function domainOf(db: Db, reference: RemoteReference): string {
  return nodeOf(db, reference.author, reference.id)?.domain ?? reference.domain
}

// --- what the cache holds ----------------------------------------------------

/** What the cache knows of a node's author, with the domain they left when they moved. */
function authorFor(db: Db, reference: RemoteReference): RemoteAuthor | null {
  const kept = authorOf(db, reference.author)
  if (kept === null) return null
  const moved = kept.domain !== reference.domain ? { movedFrom: reference.domain } : {}
  return { handle: kept.handle, name: kept.name, domain: kept.domain, ...moved }
}

/** A row that can't be shown, which carries its state and none of the author's text. */
function unshown(kept: Pick<KeptBlock, 'id' | 'state'>): RemoteRow {
  return { id: kept.id, content: '', note: null, task: null, tags: [], moreTags: 0, icon: null, rows: 0, fields: 0, state: kept.state }
}

/** The row of a kept block: drawn from its bytes when it passed its check, and its state alone otherwise. */
function rowOfKept(kept: KeptBlock, reference: RemoteReference): RemoteRow {
  return kept.signed === null ? unshown(kept) : rowOf(parsed(kept.signed), reference)
}

/** What a row that is the node shows now, from the cache alone. */
export function headOf(db: Db, reference: RemoteReference): RemoteHead {
  const node = nodeOf(db, reference.author, reference.id)
  if (node === null) return { reference, state: 'reading', row: null, name: null, author: null, readAt: null }
  const at = { ...reference, domain: node.domain }
  const kept = showsCopy(db, reference, node.state) ? blockOf(db, reference.author, reference.id) : null
  const signed = kept?.signed == null ? null : parsed(kept.signed)
  return {
    reference,
    state: node.state,
    row: signed === null ? null : rowOf(signed, at),
    name: signed === null ? null : remoteName(signed.block.content),
    author: authorFor(db, reference),
    readAt: node.readAt,
    ...(signed === null ? {} : { released: signed.block.published_at }),
    ...(node.since === null ? {} : { since: node.since }),
  }
}

/**
 * What the author made of the node as the cache holds it, for "Check for
 * changes" to compare: the row, its name and its fields as they draw, the ids
 * it lists, and the fingerprint of each block kept under it. The node's own
 * fingerprint stays out, since publishing the same text again changes it. Null
 * with no copy of the node's own block.
 */
export function contentOf(db: Db, reference: RemoteReference): string | null {
  const root = blockOf(db, reference.author, reference.id)?.signed
  if (root == null) return null
  const signed = parsed(root)
  return JSON.stringify({
    row: rowOf(signed, reference),
    name: remoteName(signed.block.content),
    fields: fieldsOf(signed, reference),
    lists: signed.block.children ?? [],
    under: keptUnder(db, reference),
  })
}

/** The properties of block `parentId` and the rows under it, from the cache alone. A withdrawn node shows none. */
export function underOf(db: Db, reference: RemoteReference, parentId: string): RemoteUnder {
  const none: RemoteUnder = { fields: [], rows: [], total: 0, over: 'none' }
  const node = nodeOf(db, reference.author, reference.id)
  if (node !== null && !showsCopy(db, reference, node.state)) return none
  const parent = blockOf(db, reference.author, parentId)?.signed
  if (parent == null) return none
  const at = { ...reference, domain: node?.domain ?? reference.domain }
  const signed = parsed(parent)
  const rows = childrenOf(db, reference.author, parentId).map((kept) => rowOfKept(kept, at))
  return { fields: fieldsOf(signed, at), rows, total: signed.block.children?.length ?? 0, over: 'none' }
}

// --- what vouches for a block ------------------------------------------------

/**
 * The removals of `signers` for checking an answer, each asked for at most once
 * in `FRESH_MS` (a kept removal never again), or `unreachable` when the instance
 * didn't answer for one, since a removal can then not be ruled out.
 */
async function removalsOf(db: Db, client: RemoteClient, signers: readonly Signer[], now: number): Promise<DeviceRemoval[] | 'unreachable'> {
  const removals: DeviceRemoval[] = []
  for (const signer of signers) {
    const kept = removalOf(db, signer.person, signer.device)
    if (kept?.removal != null) removals.push(JSON.parse(kept.removal) as DeviceRemoval)
    if (kept !== null && (kept.removal !== null || now - kept.readAt < FRESH_MS)) continue
    const removal = await askRemoval(client, signer)
    if (removal === 'unreachable') return 'unreachable'
    putRemoval(db, signer, removal === null ? null : JSON.stringify(removal), now)
    if (removal !== null) removals.push(removal)
  }
  return removals
}

/** The removals the cache holds for the computers that signed an author's claim and card. */
function keptRemovals(db: Db, signers: ReadonlyArray<Signer | undefined>): DeviceRemoval[] {
  return signers.flatMap((signer) => {
    const kept = signer === undefined ? null : removalOf(db, signer.person, signer.device)?.removal
    return kept == null ? [] : [JSON.parse(kept) as DeviceRemoval]
  })
}

/** Reads the author's handle and name at `domain`, at most once in `FRESH_MS`, believing each only from its checked document. */
async function readAuthor(db: Db, client: RemoteClient, author: PublicKeyHex, domain: string, now: number): Promise<void> {
  const kept = authorOf(db, author)
  if (kept !== null && kept.domain === domain && now - kept.readAt < FRESH_MS) return
  const answer = await client.readAuthor({ params: { author } })
  if (!answer.ok) return
  const { claim, profile, release } = answer.value
  const proof = (signed: { signer: { device: PublicKeyHex; statement: { issuer: PublicKeyHex } } } | undefined) =>
    signed === undefined ? undefined : { person: signed.signer.statement.issuer, device: signed.signer.device }
  const removals = keptRemovals(db, [proof(claim), proof(profile)])
  const handle = claimedName(claim, { domain, author, removals })
  const name = cardName(profile, { author, removals })
  putAuthor(db, {
    author,
    domain,
    handle,
    name: name === null ? null : remoteText(name, AUTHOR_NAME_MOST),
    claim: handle === null ? null : JSON.stringify(claim),
    card: name === null ? null : JSON.stringify(profile),
    release: releaseHolds(release, { domain, author }) === null ? null : JSON.stringify(release),
    movedTo: kept?.movedTo ?? null,
    readAt: now,
  })
}

/** Reads who wrote the node, for a copy whose rows were read before its own block: at most once in `FRESH_MS`, as above. */
export const readAuthorOf = (db: Db, { author }: RemoteReference, reader: Reader, domain: string): Promise<void> =>
  readAuthor(db, reader.clientOf(domain), author, domain, reader.now())

// --- refusals ----------------------------------------------------------------

/** A read's refusal, as far as the code below reads it: the code, and the document that says why. */
interface Refusal {
  code: string
  error?: InstanceError
}

/**
 * What a refused read of the node `reference` means, kept in the cache: the
 * state and its date, the text dropped when the author withdrew the node and
 * the reader hadn't placed it, and
 * the copy kept when the instance didn't answer. A release that names a new
 * place answers that place, for the caller to read there once.
 */
function refused(
  db: Db,
  {
    reference,
    domain,
    refusal,
    client,
    reader,
    now,
  }: { reference: RemoteReference; domain: string; refusal: Refusal; client: RemoteClient; reader: Reader; now: number },
): { moved: string } | RemoteState {
  const { author, id } = reference
  let state: RemoteState = refusalOf(refusal.code, client)
  let since: string | undefined
  if (state === 'unpublished') {
    since = unpublishedAt(refusal.error?.tombstone, { author, id }) ?? undefined
    if (since === undefined) state = 'unchecked'
  } else if (state === 'left') {
    const release = releaseHolds(refusal.error?.release, { domain, author })
    if (release === null) state = 'unchecked'
    else if (release.moved_to !== undefined && release.moved_to !== domain && mayFollow(domain, release.moved_to)) return { moved: release.moved_to }
    else since = release.released_at
  }
  putNode(db, { ...reference, domain, state, ...(state === 'unreachable' ? {} : { readAt: now }), ...(since === undefined ? {} : { since }) }, now)
  if (WITHDRAWN.has(state) && !(FREEZES.has(state) && reader.placed?.(reference) === true)) dropNodeText(db, author, id)
  return state
}

/** Keeps a node whose author moved a second time in one read as left, since a move is followed once, and drops its text. */
function leftAgain(db: Db, reference: RemoteReference, domain: string, now: number): void {
  putNode(db, { ...reference, domain, state: 'left', readAt: now }, now)
  dropNodeText(db, reference.author, reference.id)
}

/** Remembers that the author moved to `moved`, so every later read of theirs asks there. */
function rememberMove(db: Db, author: PublicKeyHex, moved: string): void {
  const kept = authorOf(db, author)
  if (kept !== null) putAuthor(db, { ...kept, movedTo: moved })
}

// --- reading -----------------------------------------------------------------

/** What one block of an answer is kept as: its bytes when it passes, and the verdict alone otherwise. */
function readOf(signed: SignedBlock, { author, id, removals }: { author: PublicKeyHex; id: string; removals: readonly DeviceRemoval[] }): ReadBlock {
  const text = JSON.stringify(signed)
  if (Buffer.byteLength(text) > BLOCK_BYTES_MOST) return { id, state: 'too-large' }
  const verdict = checked(signed, { author, id, removals })
  return verdict.ok ? { id, state: 'shown', signed: text, fingerprint: verdict.fingerprint } : { id, state: verdict.state }
}

/** Reads the node's own block at `domain`, and follows a move once. */
async function readNode(db: Db, reference: RemoteReference, reader: Reader, domain: string, follow: boolean): Promise<void> {
  const { author, id } = reference
  const now = reader.now()
  const client = reader.clientOf(domain)
  const answer = await client.readBlock({ params: { author, id } })
  if (!answer.ok) {
    const state = refused(db, { reference, domain, refusal: answer, client, reader, now })
    if (typeof state === 'string') return
    if (follow) {
      rememberMove(db, author, state.moved)
      await readNode(db, reference, reader, state.moved, false)
      return
    }
    leftAgain(db, reference, domain, now)
    return
  }
  const removals = await removalsOf(db, client, [signerOf(answer.value)], now)
  if (removals === 'unreachable') {
    putNode(db, { ...reference, domain, state: 'unreachable' }, now)
    return
  }
  const read = readOf(answer.value, { author, id, removals })
  putBlocks(db, reference, [read], now)
  putNode(db, { ...reference, domain, state: read.state, readAt: now }, now)
  if (read.state !== 'shown') return
  makeRoom(db, { keep: reference })
  await readAuthor(db, client, author, domain, now)
}

/** Reads the node's own block from its instance, keeps what passed, and answers what its row now shows. */
export async function readHead(db: Db, reference: RemoteReference, reader: Reader): Promise<RemoteHead> {
  await readNode(db, reference, reader, domainOf(db, reference), true)
  return headOf(db, reference)
}

/** The blocks of a tree's answer reached from `rootId` through the rows of blocks that passed, each checked, in the order reached. */
async function reachedReads(
  blocks: readonly SignedBlock[],
  rootId: string,
  author: PublicKeyHex,
  removals: readonly DeviceRemoval[],
  looked: ReadonlySet<string>,
): Promise<ReadBlock[]> {
  const byId = new Map<string, SignedBlock>()
  for (const signed of blocks) if (!byId.has(signed.block.id)) byId.set(signed.block.id, signed)
  const queue = [rootId]
  const queued = new Set(queue)
  const reads: ReadBlock[] = []
  // The walk goes on into the rows it adds to `queue`, since an array's iterator reads its length at each step.
  await eachInUnits(queue, (id) => {
    const signed = byId.get(id)
    if (signed === undefined) return
    const read = looked.has(signerKey(signerOf(signed))) ? readOf(signed, { author, id, removals }) : ({ id, state: 'too-many-signers' } as const)
    reads.push(read)
    if (read.state !== 'shown') return
    for (const child of signed.block.children ?? []) {
      if (queued.has(child)) continue
      queued.add(child)
      queue.push(child)
    }
  })
  return reads
}

/** The rows under `parentId` as this read found them, those the cache stopped keeping included. */
function underFrom(reads: readonly ReadBlock[], reference: RemoteReference, parentId: string): Omit<RemoteUnder, 'over'> {
  const byId = new Map(reads.map((read) => [read.id, read]))
  const parent = byId.get(parentId)
  if (parent?.state !== 'shown') return { fields: [], rows: [], total: 0 }
  const signed = parsed(parent.signed)
  const listed = signed.block.children ?? []
  const rows = listed.flatMap((id) => {
    const read = byId.get(id)
    if (read === undefined) return []
    return [read.state === 'shown' ? rowOf(parsed(read.signed), reference) : unshown(read)]
  })
  return { fields: fieldsOf(signed, reference), rows, total: listed.length }
}

/** The signers of an answer whose removals are looked up: the first `SIGNERS_MOST` of them, in the answer's order. */
function lookedUp(blocks: readonly SignedBlock[]): Map<string, Signer> {
  const signers = new Map<string, Signer>()
  for (const signed of blocks) {
    const signer = signerOf(signed)
    if (signers.size < SIGNERS_MOST) signers.set(signerKey(signer), signer)
  }
  return signers
}

/** What a refused read of a tree answers: the cache's rows with the state, and for the node's own block, the refusal kept and a move followed once. */
async function refusedTree(
  db: Db,
  at: { reference: RemoteReference; parentId: string; domain: string; reader: Reader; follow: boolean },
  refusal: Refusal,
  client: RemoteClient,
): Promise<UnderRead> {
  const { reference, parentId, domain, reader, follow } = at
  if (parentId !== reference.id) return { ...underOf(db, reference, parentId), state: refusalOf(refusal.code, client) }
  const now = reader.now()
  const state = refused(db, { reference, domain, refusal, client, reader, now })
  if (typeof state === 'string') return { ...underOf(db, reference, parentId), state }
  rememberMove(db, reference.author, state.moved)
  if (!follow) {
    leftAgain(db, reference, domain, now)
    return { fields: [], rows: [], total: 0, over: 'none', state: 'left' }
  }
  putNode(db, { ...reference, domain: state.moved, state: 'reading' }, now)
  return readUnder(db, reference, parentId, reader, false)
}

/**
 * Reads block `parentId` of the node `reference` with the rows under it, keeps
 * what passed, and answers its properties and rows as this read found them. A
 * tree over `ANSWER_BYTES_MOST` is asked for once more with
 * `TREE_READ_SMALL` blocks, and is `too-large` when that is over too. `over` is
 * `answer` when rows right under the block were cut from the answer, and `kept`
 * when the cache stopped keeping for the node.
 */
export async function readUnder(db: Db, reference: RemoteReference, parentId: string, reader: Reader, follow = true): Promise<UnderRead> {
  const { author, id } = reference
  const root = parentId === id
  // A block outside the node is read under no reference of it.
  if (!root && !keeps(db, reference, parentId)) return { fields: [], rows: [], total: 0, over: 'none', state: 'missing' }
  const domain = domainOf(db, reference)
  const client = reader.clientOf(domain)
  const ask = (limit: number) => client.readTree({ params: { author, id: parentId }, query: { limit: String(limit) } })
  let answer = await ask(TREE_READ_MOST)
  if (!answer.ok && answer.code === 'too-large') answer = await ask(TREE_READ_SMALL)
  if (!answer.ok) return refusedTree(db, { reference, parentId, domain, reader, follow }, answer, client)
  const now = reader.now()
  const blocks = answer.value.blocks.slice(0, TREE_READ_MOST)
  const signers = lookedUp(blocks)
  const removals = await removalsOf(db, client, [...signers.values()], now)
  if (removals === 'unreachable') {
    if (root) putNode(db, { ...reference, domain, state: 'unreachable' }, now)
    return { ...underOf(db, reference, parentId), state: 'unreachable' }
  }
  const reads = await reachedReads(blocks, parentId, author, removals, new Set(signers.keys()))
  const { kept, full } = putBlocks(db, reference, reads, now)
  const state = reads[0]?.state ?? 'missing'
  if (root) putNode(db, { ...reference, domain, state, readAt: now, treeReadAt: now }, now)
  if (kept > 0) makeRoom(db, { keep: reference })
  const under = underFrom(reads, { ...reference, domain }, parentId)
  const cut = answer.value.truncated || answer.value.blocks.length > TREE_READ_MOST
  return { ...under, over: overOf({ full, cut }, under), state }
}

/**
 * `kept` when the cache stopped keeping for the node, and `answer` when a limit
 * cut rows right under the block from the answer. A row the instance left out
 * for being unpublished is no cut.
 */
function overOf({ full, cut }: { full: boolean; cut: boolean }, under: Omit<RemoteUnder, 'over'>): RemoteUnder['over'] {
  if (full) return 'kept'
  return cut && under.rows.length < under.total ? 'answer' : 'none'
}
