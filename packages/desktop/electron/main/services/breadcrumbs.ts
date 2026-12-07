// Breadcrumbs: the path a page opens a block under, the one place a jump
// shows as its trail, and each ancestor with its content
// (docs/plans/split-placements.md, seam 4).

import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, type AncestorEntry, present } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { pluckGet } from './sql-rows.js'
import { firstLiveFieldHolder } from './node-places.js'

/**
 * The place a page opens a block through when it was reached with no "from"
 * (docs/plans/library-out-of-paths.md, §1).
 *
 * `ancestors` is the same list `getBlockAncestors` returns (root → parent,
 * ROOT trimmed). A block with no placement of its own, reached through a
 * property value, opens under the *owner* of the property field.
 *
 * Not in `@aleph/shared` — the renderer declares its own copy in
 * `src/lib/tauri.ts`. Field names match it exactly.
 */
export interface BlockBreadcrumbs {
  ancestors: string[]
  /**
   * The ancestors through the block's one place outside the Library and
   * the pins, when it has exactly one: a jump (a link, Cmd+F, the graph, a
   * pin) shows that place as the trail (Miguel's answer of 2026-10-08,
   * TASKS.md, Outliner). Absent for a node the Library holds, a node with
   * no such place, or several (his answer of 2026-10-28).
   */
  solePlace?: string[]
  /**
   * Where the path starts in `solePlace`: at the nearest node the Library
   * holds, so a row under Kickoff opens under Kickoff; 0, the whole of it,
   * when absent.
   */
  solePathFrom?: number
  /**
   * Same chain as `ancestors`, but each entry carries the block's content.
   * Surfaces that detect roles by ancestor content (formatting a day block
   * as "Friday, 8 May" from its Calendar > year > month chain) read this
   * instead of doing N+1 follow-up fetches.
   */
  ancestorEntries: AncestorEntry[]
}

// --- ancestor path for a single block --------------------------------------

export function getBlockAncestors(ctx: Ctx, blockId: string): string[] {
  // Refuse to walk into a trashed block — the block may still satisfy
  // FK constraints in the placements table, so navigation would yield a
  // visible page for content the user has already deleted.
  const isTrashed = (pluckGet<number>(ctx.db, 'SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?)', blockId) ?? 0) !== 0
  if (isTrashed) {
    throw AppError.notFound(blockId)
  }

  const path: string[] = []
  let currentId = blockId

  for (let i = 0; i < 15; i += 1) {
    // Prefer the Library placement when the block has more than one,
    // so hoisting from a non-canonical context (e.g. a property field)
    // still yields the same breadcrumb trail as hoisting from Library. A
    // node with no row lives in its field, under its first live holder.
    const parentId =
      pluckGet<string | null>(
        ctx.db,
        `SELECT parent_id FROM placements
                 WHERE block_id = ?
                 ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
                 LIMIT 1`,
        currentId,
        LIBRARY_BLOCK_ID,
      ) ?? firstLiveFieldHolder(ctx.db, currentId)

    if (parentId !== null) {
      path.push(parentId)
      currentId = parentId
    } else {
      break
    }
  }

  path.reverse()
  // Root is not exposed in navigation — trim it from breadcrumb paths. The
  // first entry that survives becomes the view's `rootId`.
  return path.filter((id) => id !== ROOT_BLOCK_ID)
}

// --- hoist breadcrumbs (ancestors + optional property-field suffix) --------

/** Whether the Library holds `blockId`: a place of it is under the Library. */
function inLibrary(ctx: Ctx, blockId: string): boolean {
  return (pluckGet<number>(ctx.db, 'SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)', blockId, LIBRARY_BLOCK_ID) ?? 0) !== 0
}

/**
 * The path through the block's one place outside the Library and the pins,
 * or null when it has none or several: its parent there, under the parent's
 * own path (`BlockBreadcrumbs.solePlace`). The path stops at the nearest
 * node the Library holds (Miguel's answer of 2026-10-28): a row under
 * Kickoff, which the Library holds, opens under Kickoff alone, its stack
 * the Library and Kickoff and its path from Kickoff. A parent outside the
 * Library whose own path runs through it is read through its own one
 * place; a parent with no such place leaves none: no path names the Library
 * (docs/plans/library-out-of-paths.md).
 */
function solePlaceOf(ctx: Ctx, blockId: string, depth = 0): { stack: string[]; from: number } | null {
  if (depth > 15) return null
  const parents = ctx.db
    .prepare(
      `SELECT parent_id FROM placements
        WHERE block_id = ? AND parent_id IS NOT NULL AND parent_id != ? AND parent_id != ?
        LIMIT 2`,
    )
    .pluck()
    .all(blockId, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as string[]
  if (parents.length !== 1) return null
  const parent = present(parents[0])
  const walked = walkAncestors(ctx, parent)
  if (inLibrary(ctx, parent)) {
    const stack = [...walked, parent].filter((id) => id !== ROOT_BLOCK_ID)
    return { stack, from: stack.length - 1 }
  }
  if (!walked.includes(LIBRARY_BLOCK_ID) && !walked.includes(FAVORITES_BLOCK_ID)) {
    return { stack: [...walked, parent].filter((id) => id !== ROOT_BLOCK_ID), from: 0 }
  }
  const through = solePlaceOf(ctx, parent, depth + 1)
  return through === null ? null : { stack: [...through.stack, parent], from: through.from }
}

/**
 * The path above `startId`, Root left out: each node's row parent, its
 * Library entry first, or, for a node with no row, the first live holder
 * of the field it lives in (`firstLiveFieldHolder`).
 */
export function walkAncestors(ctx: Ctx, startId: string): string[] {
  const path: string[] = []
  let current = startId
  for (let i = 0; i < 15; i += 1) {
    const parent =
      pluckGet<string | null>(
        ctx.db,
        `SELECT parent_id FROM placements
                     WHERE block_id = ?
                     ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
                     LIMIT 1`,
        current,
        LIBRARY_BLOCK_ID,
      ) ?? firstLiveFieldHolder(ctx.db, current)
    if (parent !== null) {
      path.push(parent)
      current = parent
    } else {
      break
    }
  }
  path.reverse()
  return path.filter((id) => id !== ROOT_BLOCK_ID)
}

export function fetchAncestorEntries(ctx: Ctx, ids: string[]): AncestorEntry[] {
  return ids.map((id) => ({
    blockId: id,
    content: pluckGet<string>(ctx.db, 'SELECT content FROM blocks WHERE id = ?', id) ?? '',
  }))
}

export function getBlockBreadcrumbs(ctx: Ctx, blockId: string): BlockBreadcrumbs {
  const isTrashed = (pluckGet<number>(ctx.db, 'SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?)', blockId) ?? 0) !== 0
  if (isTrashed) {
    throw AppError.notFound(blockId)
  }

  const ancestors = walkAncestors(ctx, blockId)
  if (ancestors.length > 0) {
    // A node the Library holds opens where it lives, with no path.
    const sole = inLibrary(ctx, blockId) ? null : solePlaceOf(ctx, blockId)
    return {
      ancestors,
      ancestorEntries: fetchAncestorEntries(ctx, ancestors),
      ...(sole !== null ? { solePlace: sole.stack, ...(sole.from > 0 ? { solePathFrom: sole.from } : {}) } : {}),
    }
  }

  return { ancestors: [], ancestorEntries: [] }
}
