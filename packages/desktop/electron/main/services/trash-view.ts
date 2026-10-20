// The Trash view (TV1, docs/plans/trash-view.md): what the trash holds, read
// back from history when the index no longer has it; Delete for good; Empty.
//
// A trashed block's rows stay for the session, for undo, and the next open
// drops them (`compactUnwritten`), keeping the trash row: its id and time.
// So when the view lists, a trash row whose block the index lost is read
// back from the newest version of the file that holds it, its rows and
// everything under it copied into the index, still in the trash. Nothing
// new is stored: the next open drops them again.
//
// A trash row with nothing to show is left out of the list: a block no
// version holds (a field's own value block, which the file keeps as a
// value line, not a heading; a block trashed before its first save), or
// one with no place left. Its row stays, and Empty trash takes it with the
// rest. The user can't see such a block, so there is nothing to decide.

import type { Database } from 'better-sqlite3'
import type { ReferenceEntry, TrashEntry, TrashProgress } from '@aleph/shared'
import type { HistoryEntry } from '../history/workspace-history.js'
import { compactUnwritten } from '../org-sync/compact.js'
import { BLOCK_COLUMNS, PLACEMENT_COLUMNS, toBlock, toPlacement, type BlockRow, type Ctx, type PlacementRow } from './context.js'
import { buildAncestorPaths } from './placements.js'

/** What one read of history shares across the blocks it reads back. */
type Reads = { texts: Map<string, Promise<string>>; parents: Map<string, Promise<string | null>> }

/** The newest version among `entries` that holds `blockId`, with its text, or null when none does. */
async function versionHolding(ctx: Ctx, blockId: string, entries: HistoryEntry[], reads: Reads): Promise<{ commit: string; text: string } | null> {
  const history = ctx.history
  if (history === undefined) return null
  const marker = `:ID: ${blockId}\n`
  const textAt = (commit: string): Promise<string> => {
    let t = reads.texts.get(commit)
    if (t === undefined) {
      t = history.textAt(commit)
      reads.texts.set(commit, t)
    }
    return t
  }
  const parentOf = (commit: string): Promise<string | null> => {
    let p = reads.parents.get(commit)
    if (p === undefined) {
      p = history.parentOf(commit)
      reads.parents.set(commit, p)
    }
    return p
  }
  for (const e of entries.slice(0, 8)) {
    const text = await textAt(e.commit)
    if (text.includes(marker)) return { commit: e.commit, text }
    const parent = await parentOf(e.commit)
    if (parent !== null) {
      const before = await textAt(parent)
      if (before.includes(marker)) return { commit: parent, text: before }
    }
  }
  return null
}

// The ids history couldn't read back, per index: a block no version holds
// never gains one (a trashed block is never written again), so one look is
// enough for the session. The next open brings a new index and a new set.
const lostIds = new WeakMap<Database, Set<string>>()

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
 * Copy `rootId`'s rows, and everything under it, from `version` into `live`:
 * the blocks the index lacks, with their tags, fields, values and queries,
 * the child lists under them, and the root's own place when its parent is
 * still there. A block the index still holds (a clone placed elsewhere)
 * keeps its live rows.
 */
export function copyTrashedSubtree(version: Database, live: Database, rootId: string): void {
  const ids = subtree(version, rootId)
  const has = live.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  const missing = ids.filter(id => has.get(id) === undefined)
  if (missing.length === 0) return
  const fresh = new Set(missing)
  const rows = (sql: string, ...args: unknown[]) => version.prepare(sql).all(...args) as Array<Record<string, unknown>>
  const insert = (table: string, row: Record<string, unknown>, ignore = true) => {
    const cols = Object.keys(row)
    try {
      live
        .prepare(`INSERT ${ignore ? 'OR IGNORE ' : ''}INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
        .run(...cols.map(c => row[c] as never))
    } catch {
      // A row that points at something gone since (a definition deleted):
      // left out, as a load leaves out what it can't place.
    }
  }
  live.transaction(() => {
    const valueBlocks = new Set<string>()
    for (const id of missing) {
      for (const r of rows('SELECT * FROM blocks WHERE id = ?', id)) insert('blocks', r)
      for (const t of ['block_tags', 'block_search_queries', 'block_trails', 'block_hidden_fields', 'block_views']) {
        for (const r of rows(`SELECT * FROM ${t} WHERE block_id = ?`, id)) insert(t, r)
      }
      for (const bp of rows('SELECT * FROM block_properties WHERE block_id = ?', id)) {
        insert('block_properties', bp)
        for (const v of rows('SELECT * FROM block_property_values WHERE property_id = ?', bp['id'])) {
          insert('block_property_values', v)
          if (typeof v['ref_block_id'] === 'string') valueBlocks.add(v['ref_block_id'])
        }
      }
    }
    // A value's own block, which no placement reaches.
    for (const id of valueBlocks) {
      if (has.get(id) !== undefined) continue
      for (const r of rows('SELECT * FROM blocks WHERE id = ?', id)) insert('blocks', r)
    }
    const placed = live.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').pluck()
    for (const id of ids) {
      if (!fresh.has(id) && id !== rootId) continue
      for (const p of rows('SELECT * FROM placements WHERE parent_id = ?', id)) {
        if (placed.get(p['block_id'], id) === undefined) insert('placements', p)
      }
    }
    // The root's own place, under a parent still there.
    for (const p of rows('SELECT * FROM placements WHERE block_id = ?', rootId)) {
      if (has.get(p['parent_id']) === undefined || placed.get(rootId, p['parent_id']) !== undefined) continue
      insert('placements', p)
    }
  })()
}

/**
 * Read the blocks of `blockIds` the index no longer holds back from history,
 * still trashed: one read of the log for all of them, each file text and
 * each version's parent read once, one scratch index per version that
 * holds any of them, and an id no version holds remembered as lost (your
 * second look, 2026-10-09: a log and a few reads per block took seconds on
 * a long list; your third look, same day: a scratch index of the whole
 * file per block was most of what was left).
 */
export async function reviveTrashed(ctx: Ctx, blockIds: readonly string[], onProgress?: (progress: TrashProgress) => void): Promise<void> {
  const { db } = ctx
  if (ctx.versions === undefined || ctx.history === undefined) return
  let lost = lostIds.get(db)
  if (lost === undefined) {
    lost = new Set()
    lostIds.set(db, lost)
  }
  const has = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  const wanted = blockIds.filter(id => !lost!.has(id) && has.get(id) === undefined)
  if (wanted.length === 0) return
  // How far the read has got: the view says so while it waits.
  let done = 0
  const total = wanted.length
  onProgress?.({ done, total })
  const versions = await ctx.history.versionsOfMany(wanted)
  const reads: Reads = { texts: new Map(), parents: new Map() }
  // The blocks each version gives back, so the version is indexed once.
  const byVersion = new Map<string, { text: string; ids: string[] }>()
  for (const id of wanted) {
    const found = await versionHolding(ctx, id, versions.get(id) ?? [], reads)
    if (found === null) {
      lost.add(id)
      onProgress?.({ done: ++done, total })
      continue
    }
    const group = byVersion.get(found.commit)
    if (group === undefined) byVersion.set(found.commit, { text: found.text, ids: [id] })
    else group.ids.push(id)
  }
  for (const { text, ids } of byVersion.values()) {
    const version = ctx.versions.scratchDb(text)
    try {
      for (const id of ids) {
        copyTrashedSubtree(version, db, id)
        onProgress?.({ done: ++done, total })
      }
    } finally {
      version.close()
    }
  }
}

/** What the trash holds, newest first, for the view; `onProgress` hears the read back from history as it goes. */
export async function listTrashEntries(ctx: Ctx, onProgress?: (progress: TrashProgress) => void): Promise<TrashEntry[]> {
  const { db } = ctx
  const trash = db.prepare('SELECT block_id AS id, trashed_at AS at FROM trash ORDER BY trashed_at DESC').all() as Array<{
    id: string
    at: number
  }>
  await reviveTrashed(
    ctx,
    trash.map(t => t.id),
    onProgress,
  )

  const trashed = new Set(trash.map(t => t.id))
  const blockOf = db.prepare(`SELECT ${BLOCK_COLUMNS} FROM blocks WHERE id = ?`)
  const placementOf = db.prepare(`SELECT ${PLACEMENT_COLUMNS} FROM placements WHERE block_id = ? ORDER BY created_at ASC LIMIT 1`)
  const childCount = db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck()
  const valueCount = db
    .prepare('SELECT COUNT(*) FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?')
    .pluck()
  const tagCount = db.prepare('SELECT COUNT(*) FROM block_tags WHERE block_id = ?').pluck()
  const parentsOf = db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck()

  // Under a trashed block, a block is that block's: listed with it.
  const underTrashed = (id: string): boolean => {
    let level = [id]
    for (let depth = 0; depth < 30 && level.length > 0; depth++) {
      const up = level.flatMap(x => parentsOf.all(x) as string[])
      if (up.some(p => trashed.has(p))) return true
      level = up
    }
    return false
  }

  type Row = { id: string; at: number; block: BlockRow; placement: PlacementRow; children: number }
  const rows: Row[] = []
  for (const t of trash) {
    if (underTrashed(t.id)) continue
    const block = blockOf.get(t.id) as BlockRow | undefined
    const placement = placementOf.get(t.id) as PlacementRow | undefined
    // Nothing to show: left out (above).
    if (block === undefined || placement === undefined) continue
    const children = (childCount.get(t.id) as number) ?? 0
    // An empty node (no text, no links, no values, nothing under it)
    // bypasses the trash: nothing in it to get back.
    if (block.content.trim() === '' && children === 0 && valueCount.get(t.id) === 0 && tagCount.get(t.id) === 0) {
      continue
    }
    rows.push({ id: t.id, at: t.at, block, placement, children })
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
 * index, with their images' widths, and the trash forgets them. History
 * keeps every version.
 */
export function deleteForGood(ctx: Ctx, ids: readonly string[]): void {
  const { db } = ctx
  const trashed = ids.filter(id => db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck().get(id) !== undefined)
  if (trashed.length === 0) return
  const owned = [...ownedBy(db, trashed)]
  compactUnwritten(db, owned)
  const forget = db.prepare('DELETE FROM trash WHERE block_id = ?')
  const widths = db.prepare('DELETE FROM asset_widths WHERE block_id = ?')
  db.transaction(() => {
    for (const id of trashed) forget.run(id)
    for (const id of owned) widths.run(id)
  })()
  ctx.requestOrgSync()
}

/** Everything in the trash, for good. */
export function emptyTrash(ctx: Ctx): void {
  deleteForGood(ctx, ctx.db.prepare('SELECT block_id FROM trash').pluck().all() as string[])
}
