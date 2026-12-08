// Where a node stands: its canonical parent, the parent a page opens it
// under, its home placement, and the paths shown beside its rows
// (docs/plans/split-placements.md, seam 3).

import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, type Placement, type AncestorEntry, present } from '@aleph/shared'
import { toPlacement, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { rawGet } from './sql-rows.js'
import { CANONICAL_ORDER, firstLiveFieldHolder } from './node-places.js'

/**
 * The order a path shown beside a node walks (docs/plans/library-out-of-paths.md,
 * §3): where the user put it, the oldest such place first, then the Library,
 * and Favorites last of all. Display only: the canonical order above still
 * decides the home placement, links and a jump's stack.
 */
const LOCATION_ORDER = `(parent_id = '${FAVORITES_BLOCK_ID}') ASC, (parent_id = '${LIBRARY_BLOCK_ID}') ASC, created_at ASC, rowid ASC`

/** Each block's first placement in the canonical order, for every block or those `where` keeps. */
const canonicalParentsSql = (where: string): string =>
  `SELECT block_id, parent_id FROM (
     SELECT block_id, parent_id, ROW_NUMBER() OVER (PARTITION BY block_id ORDER BY ${CANONICAL_ORDER}) AS n
       FROM placements ${where}
   ) WHERE n = 1`

/**
 * Every placed block's canonical parent, in one query: what
 * `pickCanonicalPlacement` answers for one block, for all of them. A root
 * placement's parent is null.
 */
export function canonicalParents(ctx: Ctx): Map<string, string | null> {
  const rows = ctx.db.prepare(canonicalParentsSql('')).all() as Array<{ block_id: string; parent_id: string | null }>
  return new Map(rows.map((r) => [r.block_id, r.parent_id]))
}

/**
 * The canonical parents of `ids` alone, each read by key (EA9,
 * docs/plans/ea9-semantic-index-by-change.md); a block with no placement is
 * left out, as `canonicalParents` leaves it out.
 */
export function canonicalParentsOf(ctx: Ctx, ids: readonly string[]): Map<string, string | null> {
  if (ids.length === 0) return new Map()
  const rows = statement(ctx.db, canonicalParentsSql('WHERE block_id IN (SELECT value FROM json_each(?))')).all(JSON.stringify(ids)) as Array<{
    block_id: string
    parent_id: string | null
  }>
  return new Map(rows.map((r) => [r.block_id, r.parent_id]))
}

/**
 * The parents the pages above each of `ids` are read through (the semantic
 * index's documents, docs/plans/values-as-places.md): its canonical parent,
 * and for a node with no row of its own the first live node whose field
 * holds it (`firstLiveFieldHolder`). A root's parent is null; a node in
 * neither place is left out.
 */
export function pageParentsOf(ctx: Ctx, ids: readonly string[]): Map<string, string | null> {
  const found = canonicalParentsOf(ctx, ids)
  for (const id of ids) {
    if (found.has(id)) continue
    const holder = firstLiveFieldHolder(ctx.db, id)
    if (holder !== null) found.set(id, holder)
  }
  return found
}

/**
 * Pick the canonical placement for a block, as the app shows it (the
 * breadcrumbs a clone's hoist follows). Library is canonical: any placement
 * whose `parent_id == LIBRARY_BLOCK_ID` wins. Otherwise the oldest
 * placement is canonical so the result is deterministic; among placements
 * sharing a `created_at` the sort falls back to scan order, i.e. the lowest
 * rowid — the first one inserted.
 *
 * Not the copy the org file writes in full: that one is chosen by
 * `SerializeModel.setCanonical` (`serialize-data.ts`), the earliest placement the writer reaches.
 *
 * Returns null if the block has no placements.
 */
export function pickCanonicalPlacement(ctx: Ctx, blockId: string): Placement | null {
  let row: unknown[] | undefined
  try {
    row = rawGet(
      ctx.db,
      `SELECT id, block_id, parent_id, position, created_at, is_reference
         FROM placements
         WHERE block_id = ?
         ORDER BY ${CANONICAL_ORDER}
         LIMIT 1`,
      blockId,
    )
  } catch (err) {
    console.warn('[placements] a canonical placement could not be read:', blockId, err instanceof Error ? err.message : err)
  }
  if (row === undefined) return null
  const r = row as [string, string, string | null, string, number, number]
  return toPlacement({
    id: r[0],
    block_id: r[1],
    parent_id: r[2],
    position: r[3],
    created_at: r[4],
    is_reference: r[5],
  })
}

/**
 * Where the path above a listed node starts: its placement's parent, unless
 * that is the node's Library entry or its pin, which are no place
 * (docs/plans/library-out-of-paths.md, §3). Then where the node lives, if it
 * lives anywhere else.
 */
export function pathParentId(ctx: Ctx, blockId: string, parentId: string | null): string | null {
  if (parentId !== LIBRARY_BLOCK_ID && parentId !== FAVORITES_BLOCK_ID) return parentId
  const lives = statement(
    ctx.db,
    `SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL
       AND parent_id NOT IN (SELECT block_id FROM trash) ORDER BY ${LOCATION_ORDER} LIMIT 1`,
    { pluck: true },
  ).get(blockId) as string | undefined
  return lives ?? parentId
}

/**
 * Build ancestor breadcrumb paths for a set of placement parent ids.
 * Returns a map from parent_id → AncestorEntry[] (root → parent order).
 */
export function buildAncestorPaths(ctx: Ctx, parentIds: Array<string | null>): Map<string, AncestorEntry[]> {
  // Each ancestor's parent where it lives, so the breadcrumb walks the same
  // trail whichever clone the entry points to, and names a node's place
  // outside the Library when it has one (LOCATION_ORDER). A trashed parent is
  // no place. Looked up as the walks climb, a level at a time for every walk
  // at once: one indexed query per ancestor, a window's paths at 500k blocks
  // ran 11,778 statements for 2,884 rows (E99, EA15b part 18); loading every
  // placement to draw twenty breadcrumbs took 100 ms at 100,000 blocks (S3,
  // docs/plans/s3-search-box.md). A node with no such parent that lives in a
  // field is under its first live holder (`node-places.ts`).
  const parentsOf = statement(
    ctx.db,
    `SELECT block_id, parent_id FROM (
       SELECT block_id, parent_id, ROW_NUMBER() OVER (PARTITION BY block_id ORDER BY ${LOCATION_ORDER}) AS n
         FROM placements
        WHERE block_id IN (SELECT value FROM json_each(?)) AND parent_id IS NOT NULL
          AND parent_id NOT IN (SELECT block_id FROM trash)
     ) WHERE n = 1`,
    { raw: true },
  )
  const parentMap = new Map<string, string | undefined>()
  /** The parents of `ids` not looked up yet, in one statement. */
  const askParents = (ids: readonly string[]): void => {
    const ask = [...new Set(ids.filter((id) => !parentMap.has(id)))]
    if (ask.length === 0) return
    try {
      const found = new Map(parentsOf.all(JSON.stringify(ask)) as Array<[string, string]>)
      for (const id of ask) parentMap.set(id, found.get(id) ?? firstLiveFieldHolder(ctx.db, id) ?? undefined)
    } catch {
      // why: callers degrade to a shorter breadcrumb.
      for (const id of ask) if (!parentMap.has(id)) parentMap.set(id, undefined)
    }
  }

  // Collect all unique starting parent ids
  const starting = new Set<string>()
  for (const p of parentIds) {
    if (p !== null) starting.add(p)
  }

  // Walk the chains together, a level a statement, and collect every
  // ancestor block id we need content for. Hard depth cap: a cycle in the
  // placement graph would otherwise spin forever, and no real outline is
  // fifteen levels of breadcrumb deep.
  const allAncestors = new Set<string>(starting)
  const pathsRaw = new Map<string, string[]>()
  let walking = [...starting].map((pid) => ({ path: [pid], current: pid }))
  for (const w of walking) pathsRaw.set(present(w.path[0]), w.path)
  for (let depth = 1; depth < 15 && walking.length > 0; depth += 1) {
    askParents(walking.map((w) => w.current))
    const climbing: typeof walking = []
    for (const w of walking) {
      const next = parentMap.get(w.current)
      if (next === undefined) continue
      w.path.push(next)
      allAncestors.add(next)
      w.current = next
      climbing.push(w)
    }
    walking = climbing
  }
  for (const path of pathsRaw.values()) path.reverse() // root → parent order

  // Content for all ancestor blocks, in one statement
  const contentMap = new Map<string, string>(
    statement(ctx.db, 'SELECT id, content FROM blocks WHERE id IN (SELECT value FROM json_each(?))', { raw: true }).all(
      JSON.stringify([...allAncestors]),
    ) as Array<[string, string]>,
  )

  // Convert to AncestorEntry lists. Drop Root, which is never exposed in
  // breadcrumbs (matches the behavior of getBlockAncestors).
  const result = new Map<string, AncestorEntry[]>()
  for (const [pid, ids] of pathsRaw) {
    const entries: AncestorEntry[] = ids.filter((id) => id !== ROOT_BLOCK_ID).map((id) => ({ blockId: id, content: contentMap.get(id) ?? '' }))
    result.set(pid, entries)
  }
  return result
}
