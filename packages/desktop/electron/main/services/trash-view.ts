// The Trash view (TV1, docs/plans/trash-view.md): what the trash holds,
// listed from the index; Delete for good; Empty.
//
// A trashed block keeps its rows in the index across opens, and
// `.aleph/trash.org` holds them for a rebuild (EA4,
// docs/plans/ea4-trash-from-the-index.md). The view lists the entries the
// trash file writes (`org-sync/trash-render.ts`): each trashed block the
// Trash shows under none of the others, newest first. A trashed block with
// nothing to show, no place left or nothing in it, is not listed, and the
// next open drops it. The user can't see such a block, so there is nothing
// to decide.

import type { Database } from 'better-sqlite3'
import type { ReferenceEntry, TrashEntry } from '@aleph/shared'
import { compactUnwritten } from '../org-sync/compact.js'
import { trashEntries, trashShown } from '../org-sync/trash-render.js'
import { BLOCK_COLUMNS, PLACEMENT_COLUMNS, toBlock, toPlacement, type BlockRow, type Ctx, type PlacementRow } from './context.js'
import { liveAmong } from './library-filing.js'
import { buildAncestorPaths } from './placements.js'
import { settleTrashHeld } from './trash-held.js'

/** `rootId` and every block under it in `db`, through every placement. */
function subtree(db: Database, rootId: string): string[] {
  return db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT ? UNION SELECT p.block_id FROM placements p JOIN sub ON p.parent_id = sub.id
       )
       SELECT id FROM sub`,
    )
    .pluck()
    .all(rootId) as string[]
}

/** What the trash holds, newest first, for the view: read from the index, a few statements an entry. */
export function listTrashEntries(ctx: Ctx): TrashEntry[] {
  const { db } = ctx
  const entries = trashEntries(db, trashShown(db), ids => liveAmong(db, ids))
  const blockOf = db.prepare(`SELECT ${BLOCK_COLUMNS} FROM blocks WHERE id = ?`)
  const placementOf = db.prepare(`SELECT ${PLACEMENT_COLUMNS} FROM placements WHERE block_id = ? ORDER BY created_at ASC LIMIT 1`)
  const childCount = db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck()

  type Row = { id: string; at: number; block: BlockRow; placement: PlacementRow; children: number }
  const rows: Row[] = []
  for (const t of entries) {
    const block = blockOf.get(t.id) as BlockRow | undefined
    const placement = placementOf.get(t.id) as PlacementRow | undefined
    if (block === undefined || placement === undefined) continue
    rows.push({ id: t.id, at: t.at, block, placement, children: (childCount.get(t.id) as number) ?? 0 })
  }

  // Exact duplicates from the same place, with nothing under them, as one.
  const groups = new Map<string, Row[]>()
  const order: string[] = []
  for (const r of rows) {
    const key = r.children === 0 ? `${r.placement.parent_id}\u0000${r.block.content}` : `own\u0000${r.id}`
    const g = groups.get(key)
    if (g === undefined) {
      groups.set(key, [r])
      order.push(key)
    } else g.push(r)
  }

  const heads = order.map(k => groups.get(k)![0]!)
  const paths = buildAncestorPaths(ctx, heads.map(r => r.placement.parent_id))
  return order.map(k => {
    const group = groups.get(k)!
    const head = group[0]!
    const entry: ReferenceEntry = {
      block: toBlock(head.block),
      placement: toPlacement(head.placement),
      placementCount: 1,
      referenceCount: 0,
      ancestors: (head.placement.parent_id !== null ? paths.get(head.placement.parent_id) : undefined) ?? [],
    }
    return { ids: group.map(r => r.id), trashedAt: head.at, entry }
  })
}

/**
 * The blocks only `roots` hold: them, and what hangs only under blocks that
 * are theirs. A block with a place outside that set lives on, and so does
 * everything under it: the trashed block reached those rows through a node
 * it only held a place of, and they are that node's. Being under the
 * trashed block is not enough (2026-10-15: a trashed row held a place of
 * twelve Library nodes, read back from history with it, and Empty trash
 * took every row under those nodes).
 */
function ownedBy(db: Database, roots: readonly string[]): Set<string> {
  const owned = new Set<string>()
  for (const root of roots) for (const id of subtree(db, root)) owned.add(id)
  const keep = new Set(roots)
  const parentsOf = db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck()
  // Each pass lets go of what has a place outside; its rows' only place is
  // then outside too, and the next pass lets go of them.
  for (let changed = true; changed; ) {
    changed = false
    for (const id of owned) {
      if (keep.has(id)) continue
      if ((parentsOf.all(id) as Array<string | null>).every(p => p !== null && owned.has(p))) continue
      owned.delete(id)
      changed = true
    }
  }
  return owned
}

/**
 * Delete `ids` for good: their rows and everything only they held leave the
 * index, with their trash rows and their images' widths. History keeps every
 * version of the org file; the trash file's next save leaves them out.
 */
export function deleteForGood(ctx: Ctx, ids: readonly string[]): void {
  const { db } = ctx
  const trashed = ids.filter(id => db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck().get(id) !== undefined)
  if (trashed.length === 0) return
  const owned = [...ownedBy(db, trashed)]
  compactUnwritten(db, owned)
  const widths = db.prepare('DELETE FROM asset_widths WHERE block_id = ?')
  db.transaction(() => {
    for (const id of owned) widths.run(id)
  })()
  settleTrashHeld(db)
  ctx.requestOrgSync()
}

/** Everything in the trash, for good. */
export function emptyTrash(ctx: Ctx): void {
  deleteForGood(ctx, ctx.db.prepare('SELECT block_id FROM trash').pluck().all() as string[])
}
