// What `remote.db` holds of a node, as the node's index is made from it
// (`node-index.ts`): its blocks, the words that stand in place of each one that
// can't be shown, and the words each list ends with. A node that shows no copy
// (its author or its instance withdrew it, no check vouches for it, or the
// reader said no to its instance) is one row that says so, with none of its
// author's text.

import { createHash } from 'node:crypto'
import type { Database as Db } from 'better-sqlite3'
import { REMOTE_OVER, REMOTE_STATE_LINES, TREE_READ_SMALL, type PublicKeyHex, type RemoteReference, type RemoteState, type SignedBlock } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { eachInUnits } from '../published/units.js'
import type { NodeCopy } from './node-index.js'
import { SHOWS_COPY } from './read.js'
import { authorOf, blockOf, nodeOf, WITHDRAWN, type KeptBlock } from './store.js'

/**
 * How the last read of a block's rows left its list: cut where the instance's
 * answer was (`answer`) or where the cache stops keeping (`kept`), not read
 * because the instance didn't answer (`unread`), or read whole, so that a row
 * still missing is one the instance doesn't give (`whole`).
 */
export type ListEnd = 'answer' | 'kept' | 'unread' | 'whole'

/** What a node's index is made from. */
export interface KeptCopy extends NodeCopy {
  /** Whether the author's text shows; else the index is one row of Aleph's words. */
  shown: boolean
  /** The blocks whose rows, or some of them, were never read: they are as the list opens. */
  waiting: ReadonlySet<string>
  /** What tells this copy from another without reading its text: each block's fingerprint or state, and how its list ends. */
  mark: string
}

type Node = Pick<RemoteReference, 'author' | 'id'>
type KeptRow = Omit<KeptBlock, 'signed'>

/** Each block the node keeps, without its text. */
function rowsOf(db: Db, { author, id }: Node): KeptRow[] {
  return statement(
    db,
    `SELECT b.id, b.fingerprint, b.state, b.read_at AS readAt FROM members m CROSS JOIN blocks b ON b.author = m.author AND b.id = m.block
     WHERE m.author = ? AND m.node = ? ORDER BY b.id`,
  ).all(author, id) as KeptRow[]
}

/** The author's nodes that show a copy, the one looked at last first: those that keep `block`, or with none given every one. */
export function nodesKeeping(db: Db, author: PublicKeyHex, block: string | null): Node[] {
  return statement(
    db,
    `SELECT n.author, n.id FROM nodes n WHERE n.author = @author AND n.blocks > 0 AND n.state IN (SELECT value FROM json_each(@shows))
       AND (@block IS NULL OR EXISTS (SELECT 1 FROM members m WHERE m.author = n.author AND m.node = n.id AND m.block = @block))
     ORDER BY n.id IS @block DESC, n.looked_at DESC`,
  ).all({ author, block, shows: JSON.stringify([...SHOWS_COPY]) }) as Node[]
}

/** The author's nodes that were withdrawn, each with its state and when it was learned. */
function withdrawnOf(db: Db, author: PublicKeyHex): Map<string, { state: RemoteState; readAt: number }> {
  const rows = statement(db, 'SELECT id, state, coalesce(read_at, 0) AS readAt FROM nodes WHERE author = ? AND state IN (SELECT value FROM json_each(?))').all(
    author,
    JSON.stringify([...WITHDRAWN]),
  ) as Array<{ id: string; state: RemoteState; readAt: number }>
  return new Map(rows.map((row) => [row.id, row]))
}

/** The state a node is in for the reader: what its instance last said, or that they said no to that instance. Null for a node never read. */
export function stateFor(db: Db, reference: RemoteReference, allowed: boolean): RemoteState | null {
  if (!allowed) return 'not-allowed'
  const state = nodeOf(db, reference.author, reference.id)?.state ?? null
  return state === 'reading' ? null : state
}

/** Whether a node in `state` shows the copy kept of it. */
export const showsCopy = (state: RemoteState | null): boolean => state === null || SHOWS_COPY.has(state)

/** Aleph's words for a block or a node in `state`, which stand in its place. */
function wordsFor(db: Db, { domain, author }: RemoteReference, state: RemoteState): string {
  if (state === 'not-allowed') return `Aleph doesn’t read nodes from ${domain}. Turn it on in Settings › Previews.`
  const by = authorOf(db, author)
  const Who = by?.name ?? (by?.handle == null ? 'Its author' : `@${by.handle}`)
  return REMOTE_STATE_LINES[state]({ where: domain, Who, on: '', read: null }) ?? ''
}

/** A copy that is one row of Aleph's words. */
function saying(reference: RemoteReference, words: string): KeptCopy {
  return {
    reference,
    domain: reference.domain,
    blocks: new Map(),
    unshown: new Map([[reference.id, words]]),
    ends: new Map(),
    shown: false,
    waiting: new Set(),
    mark: words,
  }
}

/** The words a list ends with, when the last read of it left rows out. */
const endWords = (end: ListEnd | undefined, domain: string): string | undefined => {
  if (end === 'answer' || end === 'kept') return REMOTE_OVER[end]
  return end === 'unread' ? `${domain} didn’t answer, so these nodes can’t be read yet.` : undefined
}

/**
 * The copy kept of the node `reference` names, read a piece at a time; null
 * when none was ever read, or with `unanswered`, after a read that brought none,
 * one row that says so. `endOf` tells how the last read of a block's rows left
 * its list, by the fingerprint the block had then.
 */
export async function keptNode(
  db: Db,
  reference: RemoteReference,
  { allowed, unanswered, endOf }: { allowed: boolean; unanswered: boolean; endOf: (blockId: string, fingerprint: string | null) => ListEnd | undefined },
): Promise<KeptCopy | null> {
  const state = stateFor(db, reference, allowed)
  const node = nodeOf(db, reference.author, reference.id)
  const domain = node?.domain ?? reference.domain
  if (!showsCopy(state)) return saying(reference, wordsFor(db, { ...reference, domain }, state ?? 'missing'))
  const kept = rowsOf(db, reference)
  const root = kept.find((row) => row.id === reference.id)
  if (root === undefined) return state === null && !unanswered ? null : saying(reference, wordsFor(db, { ...reference, domain }, 'unreachable'))
  if (root.state !== 'shown') return saying(reference, wordsFor(db, { ...reference, domain }, root.state))

  const withdrawn = withdrawnOf(db, reference.author)
  const blocks = new Map<string, SignedBlock>()
  const unshown = new Map<string, string>()
  const marks: string[] = [domain]
  await eachInUnits(kept, (row) => {
    // A row that is a node of its own, unpublished since it was read as a row here, shows none of its text here either.
    const gone = withdrawn.get(row.id)
    const signed = gone !== undefined && gone.readAt >= row.readAt ? null : (blockOf(db, reference.author, row.id)?.signed ?? null)
    marks.push(`${row.id} ${signed === null ? (gone?.state ?? row.state) : (row.fingerprint ?? '')}`)
    if (signed === null) unshown.set(row.id, wordsFor(db, { ...reference, domain }, gone?.state ?? (row.state === 'shown' ? 'missing' : row.state)))
    else blocks.set(row.id, JSON.parse(signed) as SignedBlock)
  })

  const ends = new Map<string, string>()
  const waiting = new Set<string>()
  const fingerprints = new Map(kept.map((row) => [row.id, row.fingerprint]))
  await eachInUnits(blocks, ([id, { block }]) => {
    const end = endOf(id, fingerprints.get(id) ?? null)
    const words = endWords(end, domain)
    if (words !== undefined) ends.set(id, words)
    const listed = block.children ?? []
    if (end === undefined && listed.length > 0) {
      const missing = listed.filter((child) => !blocks.has(child) && !unshown.has(child)).length
      // One empty row stands for a list none of which was read, so that its row shows it can open.
      if (missing === listed.length) ends.set(id, '')
      // A read that took as many rows as it may can have been cut inside a list. A smaller one left out only what its instance doesn't give.
      if (missing === listed.length || (missing > 0 && kept.length >= TREE_READ_SMALL)) waiting.add(id)
    }
    if (end !== undefined) marks.push(`${id} ${end}`)
  })
  return { reference, domain, blocks, unshown, ends, shown: true, waiting, mark: createHash('sha1').update(marks.join('\n')).digest('base64') }
}
