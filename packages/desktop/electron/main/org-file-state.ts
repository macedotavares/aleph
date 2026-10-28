// What the index knows about the org file (P1,
// docs/plans/p1-index-outlives-launch.md).
//
// The index outlives the launch, so every write records the text it put in
// the file: its hash, its size, when, and the load's version that built the
// index (`org-sync/load-version.ts`, EA11). A launch that finds the file with
// that hash, and the same version, opens the index with no load
// (`open-workspace.ts`). `dirty` says the index has changed since,
// which after a crash means it holds an edit the file lacks.
//
// Each write also records the blocks it left out of the files that still
// hold rows (`org_unwritten`): an empty calendar day, a trashed block the
// trash file leaves out (EA4, `workspace-trash.ts`). The next load of the
// files would not have them, so the next open drops them
// (`org-sync/compact.ts`).

import type { Database } from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ANCHOR_IDS } from '@aleph/org'

export interface OrgFileState {
  sha256: string
  size: number
  writtenAt: number
  dirty: boolean
  /** The load's version that built the index (`LOAD_STAMP`), in the column `build`. */
  loadVersion: string
}

export function hashText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function readOrgFileState(db: Database): OrgFileState | null {
  const row = db
    .prepare('SELECT sha256, size, written_at, dirty, build FROM org_file_state WHERE id = 1')
    .get() as { sha256: string; size: number; written_at: number; dirty: number; build: string } | undefined
  if (row === undefined) return null
  return { sha256: row.sha256, size: row.size, writtenAt: row.written_at, dirty: row.dirty !== 0, loadVersion: row.build }
}

/**
 * Record `text` as what the file now holds, and the index as matching it.
 *
 * Call it in the same synchronous tick as the serialize that produced
 * `text` and `written`, so no write from the window lands between the two.
 */
export function recordOrgFile(
  db: Database,
  text: string,
  written: ReadonlySet<string>,
  loadVersion: string,
  now: number = Date.now(),
  /** What the text leaves out, when the caller worked it out (P2's writer). */
  unwritten?: readonly string[],
): void {
  unwritten ??= leftOut(db, written)
  db.transaction(() => {
    db.prepare(
      'INSERT INTO org_file_state (id, sha256, size, written_at, dirty, build) VALUES (1, ?, ?, ?, 0, ?) ' +
        'ON CONFLICT(id) DO UPDATE SET sha256 = excluded.sha256, size = excluded.size, ' +
        'written_at = excluded.written_at, dirty = 0, build = excluded.build',
    ).run(hashText(text), Buffer.byteLength(text, 'utf8'), now, loadVersion)
    db.prepare('DELETE FROM org_unwritten').run()
    const insert = db.prepare('INSERT INTO org_unwritten (block_id) VALUES (?)')
    for (const id of unwritten) insert.run(id)
  })()
}

/** The index has changed since the file was last written. */
export function markIndexDirty(db: Database): void {
  db.prepare('UPDATE org_file_state SET dirty = 1 WHERE id = 1').run()
}

/** The blocks the last write left out that still hold rows. */
export function unwrittenBlocks(db: Database): string[] {
  return db.prepare('SELECT block_id FROM org_unwritten').pluck().all() as string[]
}

/**
 * Every block the text leaves out that holds anything: a placement, either
 * end of one, a tag, a property, a query, a definition or a tag's settings.
 * A row with none of those is a stub, the shape a load gives a block the file
 * only links to, and needs nothing done.
 */
export function leftOut(db: Database, written: ReadonlySet<string>): string[] {
  const ids = db.prepare('SELECT id FROM blocks').pluck().all() as string[]
  const candidates = ids.filter(id => !written.has(id) && !ANCHORS.has(id))
  if (candidates.length === 0) return []
  const holds = holdsRows(db)
  return candidates.filter(holds)
}

const ANCHORS = new Set<string>(ANCHOR_IDS)

/** Whether a block the text leaves out matters to a load: an anchor never does. */
export function isAnchor(id: string): boolean {
  return ANCHORS.has(id)
}

/**
 * Whether a block holds anything a load would build from the file. A block
 * the text leaves out holds nothing only when it is a stub, the shape a load
 * gives a block the file only links to.
 */
export function holdsRows(db: Database): (id: string) => boolean {
  const holds = db
    .prepare(
      'SELECT EXISTS (SELECT 1 FROM placements WHERE block_id = @id OR parent_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM block_tags WHERE block_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM block_properties WHERE block_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM block_hidden_fields WHERE block_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM block_search_queries WHERE block_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM block_trails WHERE block_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM block_views WHERE block_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM property_definitions WHERE id = @id) ' +
        'OR EXISTS (SELECT 1 FROM tag_colors WHERE tag_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM tag_extends WHERE tag_id = @id OR parent_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM tag_tasks WHERE tag_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM tag_clippings WHERE tag_id = @id) ' +
        'OR EXISTS (SELECT 1 FROM tag_children WHERE tag_id = @id OR child_id = @id)',
    )
    .pluck()
  return id => holds.get({ id }) === 1
}

let stamp: string | null = null

/**
 * The build, as the hash of the main process's bundle (`packages/org` and
 * `packages/shared` are bundled in), which History names in each version.
 * The index records the load's version instead (`org-sync/load-version.ts`,
 * EA11): until then an index another build loaded was rebuilt.
 */
export function buildStamp(): string {
  if (stamp === null) {
    try {
      stamp = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex').slice(0, 16)
    } catch {
      stamp = 'unknown'
    }
  }
  return stamp
}
