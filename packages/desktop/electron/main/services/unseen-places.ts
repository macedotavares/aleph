// The places a search for nodes in more than one place leaves out: those inside a node someone else shared that the
// person's outline holds nowhere (macedotavares/aleph-backlog#2433). The rule is the one a row's clone mark follows
// (`shownPlaceCounts`, ./clone-rule.ts, #2330), so the search and the mark agree.
//
// `block_places` keeps every place of a node, and the search reads it by a range. What is left out is read once as a
// query is compiled: how many such places each node has. The places a person gives a node themselves are no part of
// it, so a kept result re-tests the blocks a write names as ever, and is run again only when this read changed
// (`unseenMoved`).

import type { Database } from 'better-sqlite3'
import type { FilterNode } from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import { unseenPlaceCounts } from './clone-rule.js'
import { unplacedNodes } from './shared-placed.js'

/** What a query on places leaves out, as the index stood when it was compiled. */
export interface UnseenPlaces {
  /** The nodes someone else shared that the outline held nowhere. */
  readonly unplaced: ReadonlySet<string>
  /** The nodes with places inside those, by how many. */
  readonly byCount: ReadonlyMap<number, readonly string[]>
}

/** Whether a query asks for nodes in more than one place, or in one. */
function asksPlaces(node: FilterNode): boolean {
  if (node.kind === 'all' || node.kind === 'any') return node.children.some(asksPlaces)
  if (node.kind === 'not') return asksPlaces(node.child)
  return node.kind === 'shape' && node.shape === 'multi-placed'
}

function readUnseen(db: Database, unplaced: ReadonlySet<string>): UnseenPlaces {
  const byCount = new Map<number, string[]>()
  for (const [id, places] of unseenPlaceCounts(db, unplaced)) {
    const held = byCount.get(places)
    if (held === undefined) byCount.set(places, [id])
    else held.push(id)
  }
  return { unplaced, byCount }
}

/** What `filter` leaves out of its places, or null for a query that asks nothing of them. */
export function unseenPlaces(db: Database, filter: FilterNode): UnseenPlaces | null {
  return asksPlaces(filter) ? readUnseen(db, unplacedNodes(db)) : null
}

/**
 * A block in more than one place, as a person sees it. The places the clone rule counts (`batchPlaceCounts`,
 * ./clone-rule.ts), so the criterion and the diamond bullet agree, kept as they change (EA8, ./kept-counts.ts), less
 * those `unseen` holds. Binds one list for each count of them, and nothing where no such node is shared.
 */
export function multiPlacedSql(unseen: UnseenPlaces | null | undefined, params: string[]): string {
  const less = [...(unseen?.byCount ?? [])].map(([places, ids]) => {
    params.push(JSON.stringify(ids))
    return ` AND (bpl.places > ${String(places + 1)} OR b.id NOT IN (SELECT value FROM json_each(?)))`
  })
  return `EXISTS (SELECT 1 FROM block_places bpl WHERE bpl.block_id = b.id AND bpl.places > 1${less.join('')})`
}

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((id) => b.has(id))

const asText = (unseen: UnseenPlaces): string => JSON.stringify([...unseen.byCount].map(([places, ids]) => [places, [...ids].sort()]).sort())

/**
 * Whether what a kept query left out changed with a write that touched `ids`: a node someone else shared was placed or
 * taken out of the outline, or a write inside one the outline doesn't hold gave or took a place. The query is then
 * compiled and run again. One that asks nothing of places costs nothing, and where no such node is shared this is one
 * statement.
 */
export function unseenMoved(db: Database, before: UnseenPlaces | null | undefined, ids: Iterable<string>): boolean {
  if (before === null || before === undefined) return false
  const unplaced = unplacedNodes(db)
  if (!sameIds(unplaced, before.unplaced)) return true
  if (unplaced.size === 0) return false
  for (const id of ids) {
    if (unplaced.has(sharedNodeOf(db, id) ?? '')) return asText(readUnseen(db, unplaced)) !== asText(before)
  }
  return false
}
