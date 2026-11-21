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
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, type ListWindow, type ReferenceEntry, type TrashEntry } from '@aleph/shared'
import { compactUnwritten } from '../org-sync/compact.js'
import { trashEntries, trashShown } from '../org-sync/trash-render.js'
import { BLOCK_COLUMNS, PLACEMENT_COLUMNS, toBlock, toPlacement, type BlockRow, type Ctx, type PlacementRow } from './context.js'
import { statement } from '../db/statements.js'
import { liveAmong } from './library-filing.js'
import { buildAncestorPaths, completeRows } from './placements.js'
import { settleTrashHeld } from './trash-held.js'
import { clearTemplateMarks } from './tag-replace.js'

/**
 * An entry's path is the place it was deleted from: a page before the
 * Library or Pinned, which hold a node without being where it stands, and
 * the oldest of each. A node whose only place was the Library shows it (the
 * Trash's own decoration, `EntryPath`'s `libraryAlone`).
 */
const ASIDE = [LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID] as const
const PAGE_FIRST = 'ORDER BY parent_id IN (?, ?) ASC, created_at ASC'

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

/**
 * The Trash's windows, each its entries from its start, newest first, with
 * how many it lists (EA10, docs/plans/ea10-long-lists-by-window.md, §2).
 * Which trashed blocks are entries, and which go together, is read once of
 * every one, lightly; the windows' entries alone are built with their paths,
 * and come whole (`completeRows`), so a row reads nothing as it mounts. A row
 * that read its own drew its note and its task box a moment late, grew,
 * and the scroll's correction carried it out of the window before it was
 * measured: scrolling up stuck at it (your recording of 2026-11-16).
 */
export function readTrashWindows(ctx: Ctx, windows: ReadonlyArray<readonly [start: number, count: number]>): Array<ListWindow<TrashEntry>> {
  const { db } = ctx
  const groups = trashGroups(ctx)
  const blockOf = statement(db, `SELECT ${BLOCK_COLUMNS} FROM blocks WHERE id = ?`)
  const placementOf = statement(db, `SELECT ${PLACEMENT_COLUMNS} FROM placements WHERE block_id = ? ${PAGE_FIRST} LIMIT 1`)
  return windows.map(([start, count]) => {
    const from = Math.max(0, Math.min(Math.floor(start), groups.length))
    const shown = groups.slice(from, from + Math.max(0, Math.floor(count)))
    const heads = shown.map(g => ({ block: blockOf.get(g.ids[0]) as BlockRow, placement: placementOf.get(g.ids[0], ...ASIDE) as PlacementRow }))
    const paths = buildAncestorPaths(ctx, heads.map(h => h.placement.parent_id))
    const rows = shown.map((g, i): TrashEntry => {
      const { block, placement } = heads[i]!
      const entry: ReferenceEntry = {
        block: toBlock(block),
        placement: toPlacement(placement),
        placementCount: 1,
        referenceCount: 0,
        ancestors: (placement.parent_id !== null ? paths.get(placement.parent_id) : undefined) ?? [],
      }
      return { ids: g.ids, trashedAt: g.at, entry }
    })
    completeRows(ctx, rows.map(t => t.entry))
    return { length: groups.length, start: from, rows }
  })
}

/**
 * The Trash's entries, newest first, each the trashed blocks it stands for:
 * exact duplicates from the same place with nothing under them go as one.
 */
function trashGroups(ctx: Ctx): Array<{ ids: string[]; at: number }> {
  const { db } = ctx
  const entries = trashEntries(db, trashShown(db), ids => liveAmong(db, ids))
  if (entries.length === 0) return []
  // Each entry's text, first place and rows, in one read.
  const facts = new Map(
    (
      statement(
        db,
        `SELECT j.value, b.content,
                (SELECT parent_id FROM placements WHERE block_id = j.value ${PAGE_FIRST} LIMIT 1),
                (SELECT COUNT(*) FROM placements WHERE parent_id = j.value)
           FROM json_each(?) j JOIN blocks b ON b.id = j.value
          WHERE EXISTS (SELECT 1 FROM placements WHERE block_id = j.value)`,
        { raw: true },
      ).all(...ASIDE, JSON.stringify(entries.map(t => t.id))) as Array<[string, string, string | null, number]>
    ).map(([id, content, parent, children]) => [id, { content, parent, children }]),
  )
  const groups = new Map<string, { ids: string[]; at: number }>()
  for (const t of entries) {
    const f = facts.get(t.id)
    if (f === undefined) continue
    const key = f.children === 0 ? `${f.parent}\u0000${f.content}` : `own\u0000${t.id}`
    const group = groups.get(key)
    if (group === undefined) groups.set(key, { ids: [t.id], at: t.at })
    else group.ids.push(t.id)
  }
  return [...groups.values()]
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
 *
 * A copy of a Template row that stays (one you typed under, which the
 * row's Delete left where it was) loses its tie to the row going for good:
 * its `template_tag` and `template_source_id` are cleared, as a tag's
 * replace clears them, and it keeps its text and its rows (backlog
 * 01a1fc71-9433, the user's answer of 2026-11-21). Deleting for good has no
 * undo, so neither has this.
 */
export function deleteForGood(ctx: Ctx, ids: readonly string[]): void {
  const { db } = ctx
  const trashed = ids.filter(id => db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck().get(id) !== undefined)
  if (trashed.length === 0) return
  const owned = [...ownedBy(db, trashed)]
  const gone = new Set(owned)
  const copiesOf = db.prepare('SELECT id FROM blocks WHERE template_source_id = ?').pluck()
  const tied = owned.flatMap(id => (copiesOf.all(id) as string[]).filter(copy => !gone.has(copy)))
  if (tied.length > 0) clearTemplateMarks(ctx, tied)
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
