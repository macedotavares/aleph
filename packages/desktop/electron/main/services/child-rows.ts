// A block's children: its rows in your order, a window of them, their
// counts and places, and the rows a gesture opens under it
// (docs/plans/split-placements.md, seam 6).

import { LIBRARY_BLOCK_ID, type BlockWithPlacement, type ChildPlace, present } from '@aleph/shared'
import { DAYS_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { builtSql, toBlock, toPlacement, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { rawAll } from './sql-rows.js'
import { finishRows, splitTags, tagsCsvSql } from './complete-rows.js'
import { libraryOrphans } from './library-filing.js'
import { unplacedNodes } from './shared-placed.js'
import { readNames } from './names.js'
import { attachViews, placeInView, getBlockView } from './views.js'
import { attachRowFacts } from './row-facts.js'
import { listRows } from './list-rows.js'
import { fieldCountSql } from './node-places.js'

// --- children --------------------------------------------------------------

// b.id, b.content, b.type, b.created_at, b.updated_at,
// p.id, p.block_id, p.parent_id, p.position, p.created_at,
// placement_count, prop_value_refs, b.kind, tags_csv, p.is_reference,
// b.template_tag, b.note, b.task_state, b.code_header, b.closed_at,
// b.clip_place, b.clip_document, b.aliases, built
type ChildRow = [
  string,
  string,
  string | null,
  number,
  number,
  string,
  string,
  string | null,
  string,
  number,
  number,
  number,
  string | null,
  string | null,
  number,
  string | null,
  string,
  string | null,
  string | null,
  number | null,
  string | null,
  string | null,
  string | null,
  string | null,
]

export function getChildren(ctx: Ctx, parentId: string | null): BlockWithPlacement[] {
  const items = childRows(ctx, parentId, null)
  // The Library's own rows say which are orphans (./library-filing.ts).
  if (parentId === LIBRARY_BLOCK_ID) {
    const orphans = libraryOrphans(ctx.db)
    for (const item of items) if (orphans.has(item.block.id)) item.orphan = true
  }
  // Network's rows say which nodes the outline holds nowhere (./shared-placed.ts).
  if (parentId === SHARED_BLOCK_ID) {
    const unplaced = unplacedNodes(ctx.db)
    for (const item of items) if (unplaced.has(item.block.id)) item.notPlaced = true
  }

  // One FTS query for the whole set instead of N. This is the Library hot
  // path; with hundreds of children the saving is the user-visible
  // difference between row data appearing progressively and landing in one
  // frame.
  const places = finishRows(ctx, items, 'later')
  // Each row's own view, for its chip; and this list in its parent's view
  // (V1, docs/plans/views.md), still in your order.
  attachViews(
    ctx.db,
    items.map((i) => i.block),
  )
  const shown = parentId === null ? items : placeInView(ctx, getBlockView(ctx.db, parentId), items)
  // The facts in the order the list shows its rows, so a long list's first
  // rows carry them (`ROW_FACTS_CAP`).
  attachRowFacts(ctx, inShownOrder(shown), places)
  return shown
}

/**
 * `rows` in the order their list shows them: by the rank its view gave each
 * (`placeInView`), which runs from 0 to their number, or as they are. The
 * list itself keeps your order.
 */
function inShownOrder(rows: BlockWithPlacement[]): BlockWithPlacement[] {
  if (rows.length === 0 || present(rows[0]).view === undefined) return rows
  const out = new Array<BlockWithPlacement>(rows.length)
  for (const row of rows) out[present(row.view).rank] = row
  return out
}

/**
 * `blockId`'s row under `parentId`, as `getChildren` lists it, read alone;
 * null when the block has no placement there. The hoisted title's row in its
 * parent view: found by listing the parent, a page in the Library waited
 * 156 ms for every Library row (2026-10-17). It carries no orphan mark,
 * which reads the whole Library. A row of the Shared node says whether the
 * outline holds its node nowhere, as `getChildren`'s does: a window reads a
 * row alone when its facts change, and its mark has to stay.
 */
export function getChildUnder(ctx: Ctx, parentId: string, blockId: string): BlockWithPlacement | null {
  const items = childRows(ctx, parentId, blockId).slice(0, 1)
  if (parentId === SHARED_BLOCK_ID) for (const item of items) if (unplacedNodes(ctx.db).has(item.block.id)) item.notPlaced = true
  finishRows(ctx, items)
  attachViews(
    ctx.db,
    items.map((i) => i.block),
  )
  return items[0] ?? null
}

/** The rows under `parentId` in your order, every one or `blockId`'s alone, before `finishRows`. */
function childRows(ctx: Ctx, parentId: string | null, blockId: string | null): BlockWithPlacement[] {
  return childRowsIn(ctx, parentId, blockId === null ? {} : { blockId }).rows
}

/**
 * Which of a parent's rows `childRowsIn` reads (EA10,
 * docs/plans/ea10-long-lists-by-window.md, §2): all of them in your order,
 * or a window of them.
 */
export interface ChildRowsWindow {
  /** That block's row alone. */
  blockId?: string
  /** These placements alone, in your order: a kept order's window. */
  placements?: readonly string[]
  /** These blocks' rows alone: the Library's orphans. */
  only?: readonly string[]
  /** Done tasks left out, as a view hiding them leaves them. */
  hideDone?: boolean
  /** These placements alone: the rows a filtered list shows under this parent (`list-filter.ts`). */
  shown?: readonly string[]
  /** The rows after this place in your order, `[position, rowid]`. */
  after?: readonly [string, number]
  /** The rows before it, nearest last. */
  before?: readonly [string, number]
  /** Counted from the list's end: `limit` rows before the last `offset`, in the list's order. */
  last?: boolean
  limit?: number
  offset?: number
}

/** The condition `childRowsIn` and `countChildRows` share, with its parameters. */
function childRowsFilter(parentId: string | null, w: ChildRowsWindow): { sql: string; params: unknown[] } {
  const parts = ['p.parent_id IS ?']
  const params: unknown[] = [parentId]
  if (w.blockId !== undefined) {
    parts.push('p.block_id = ?')
    params.push(w.blockId)
  }
  if (w.only !== undefined) {
    parts.push('p.block_id IN (SELECT value FROM json_each(?))')
    params.push(JSON.stringify(w.only))
  }
  // A trashed block's rows go with it, so they are left out everywhere a
  // page lists; under a trashed parent they are that block's, listed for the
  // Trash to open (TV1, docs/plans/trash-view.md).
  parts.push('(p.block_id NOT IN (SELECT block_id FROM trash) OR ? IN (SELECT block_id FROM trash))')
  params.push(parentId)
  if (w.hideDone === true) parts.push("(b.task_state IS NULL OR b.task_state != 'done')")
  if (w.shown !== undefined) {
    parts.push('p.id IN (SELECT value FROM json_each(?))')
    params.push(JSON.stringify(w.shown))
  }
  // A range on the position the index seeks to, and the ties on it after
  // (or before) the row by rowid: as one OR, SQLite walked the index from
  // the list's start.
  if (w.after !== undefined) {
    parts.push('p.position >= ? AND NOT (p.position = ? AND p.rowid <= ?)')
    params.push(w.after[0], w.after[0], w.after[1])
  }
  if (w.before !== undefined) {
    parts.push('p.position <= ? AND NOT (p.position = ? AND p.rowid >= ?)')
    params.push(w.before[0], w.before[0], w.before[1])
  }
  return { sql: parts.join(' AND '), params }
}

/** How many rows `childRowsIn` would read for `w`, its limit and offset aside. */
export function countChildRows(ctx: Ctx, parentId: string | null, w: Omit<ChildRowsWindow, 'limit' | 'offset' | 'placements' | 'last'>): number {
  // A list's own length is kept (EA15b part 5b, `list-rows.ts`): a row read
  // where a count walked every row of the list.
  if (parentId !== null && w.blockId === undefined && w.only === undefined && w.shown === undefined && w.after === undefined && w.before === undefined) {
    const kept = listRows(ctx.db, [parentId]).get(parentId)
    return kept === undefined ? 0 : kept.rows - (w.hideDone === true ? kept.done : 0)
  }
  const { sql, params } = childRowsFilter(parentId, w)
  const join = w.hideDone === true ? ' JOIN blocks b ON b.id = p.block_id' : ''
  return statement(ctx.db, `SELECT COUNT(*) FROM placements p${join} WHERE ${sql}`, { pluck: true }).get(...params) as number
}

/**
 * `countChildRows`, stopped at `stretch` rows (EA15b part 5b): an answer
 * under `stretch` is the count; one that reaches it says only that the rows
 * are at least that many.
 */
export function countChildRowsUpTo(
  ctx: Ctx,
  parentId: string | null,
  w: Omit<ChildRowsWindow, 'limit' | 'offset' | 'placements' | 'last'>,
  stretch: number,
): number {
  const { sql, params } = childRowsFilter(parentId, w)
  const join = w.hideDone === true ? ' JOIN blocks b ON b.id = p.block_id' : ''
  return statement(ctx.db, `SELECT COUNT(*) FROM (SELECT 1 FROM placements p${join} WHERE ${sql} LIMIT ?)`, { pluck: true }).get(
    ...params,
    Math.max(1, Math.floor(stretch)),
  ) as number
}

/** A row as a kept order holds it (EA10, `list-kept.ts`): its placement, its place in your order, and what a view sorts by. */
export interface OrderRow {
  placement: string
  tie: readonly [position: string, rowid: number]
  block: { id: string; content: string; createdAt: number; updatedAt: number }
}

/** The rows `childRowsIn` reads for `w`, in your order, each with what a view orders it by alone. */
export function childOrderRows(ctx: Ctx, parentId: string | null, w: Pick<ChildRowsWindow, 'only' | 'hideDone'>): OrderRow[] {
  const { sql, params } = childRowsFilter(parentId, w.hideDone === true ? { hideDone: true } : {})
  // Rows named by their blocks are found by them, on (block, parent): the
  // list's own index would walk every row of a long one to find a few.
  const from = w.only === undefined ? 'placements p' : 'json_each(?) j CROSS JOIN placements p ON p.block_id = j.value'
  return (
    rawAll(
      ctx.db,
      `SELECT p.id, p.position, p.rowid, b.id, b.content, b.created_at, b.updated_at
         FROM ${from} JOIN blocks b ON b.id = p.block_id
        WHERE ${sql} ORDER BY p.position ASC, p.rowid ASC`,
      ...(w.only === undefined ? [] : [JSON.stringify(w.only)]),
      ...params,
    ) as Array<[string, string, number, string, string, number, number]>
  ).map(([placement, position, rowid, id, content, createdAt, updatedAt]) => ({
    placement,
    tie: [position, rowid] as const,
    block: { id, content, createdAt, updatedAt },
  }))
}

/**
 * The rows under `parentId` that `w` names, in your order, before
 * `finishRows`; with each its placement's rowid, which breaks a tie of
 * positions as the index does.
 */
export function childRowsIn(ctx: Ctx, parentId: string | null, w: ChildRowsWindow): { rows: BlockWithPlacement[]; rowids: number[] } {
  // Property-value blocks (those used as values in property pills) live
  // under Library and are first-class browseable nodes — show them in
  // the listing alongside everything else.
  //
  // Tags are pulled in via GROUP_CONCAT so the row arrives with its
  // tags already populated. Without this, useTags fetches async after
  // mount and the row reflows once tags arrive — the layout animations
  // then visibly auto-animate the width change.
  const { sql, params } = childRowsFilter(parentId, w)
  // Rows named by their placements are found by them: the list's own index
  // would walk every row of a long one to find a window's.
  const from = w.placements === undefined ? 'placements p' : 'json_each(?) j CROSS JOIN placements p ON p.id = j.value'
  const named = w.placements === undefined ? [] : [JSON.stringify(w.placements)]
  // The index on (parent, position) holds each placement's rowid after its
  // position, so this order is the index's: a window past a row seeks to it.
  const backwards = w.before !== undefined || w.last === true
  const order = backwards ? 'p.position DESC, p.rowid DESC' : 'p.position ASC, p.rowid ASC'
  const limit =
    w.limit === undefined ? '' : ` LIMIT ${Math.max(0, Math.floor(w.limit))}${w.offset === undefined ? '' : ` OFFSET ${Math.max(0, Math.floor(w.offset))}`}`
  const raw = rawAll(
    ctx.db,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                ${fieldCountSql('b.id')} AS prop_value_refs,
                b.kind,
                ${tagsCsvSql('b.id')} AS tags_csv,
                p.is_reference,
                b.template_tag,
                b.note,
                b.task_state,
                b.code_header,
                b.closed_at,
                b.clip_place,
                b.clip_document,
                b.aliases,
                ${builtSql('b.id')},
                p.rowid
         FROM ${from}
         JOIN blocks b ON b.id = p.block_id
         WHERE ${sql}
         ORDER BY ${order}${limit}`,
    ...named,
    ...params,
  ) as Array<[...ChildRow, number]>
  // Read nearest first, before a place: the list's order is the other way.
  const rows = backwards ? raw.reverse() : raw
  return { rows: rows.map((row) => toChildRow(row.slice(0, 24) as ChildRow)), rowids: rows.map((row) => row[24]) }
}

function toChildRow(row: ChildRow): BlockWithPlacement {
  const placementCount = row[10]
  const propValueRefs = row[11]
  // The whole block, as `getBlock` reads it: a row its list brought reads
  // no block of its own (EA6).
  const block = toBlock({
    id: row[0],
    content: row[1],
    type: row[2],
    kind: row[12],
    created_at: row[3],
    updated_at: row[4],
    template_tag: row[15],
    note: row[16],
    task_state: row[17],
    code_header: row[18],
    closed_at: row[19],
    clip_place: row[20],
    clip_document: row[21],
    built: row[23],
  })
  const aliases = readNames(row[22])
  if (aliases.length > 0) block.aliases = aliases
  return {
    block,
    placement: toPlacement({
      id: row[5],
      block_id: row[6],
      parent_id: row[7],
      position: row[8],
      created_at: row[9],
      is_reference: row[14],
    }),
    placementCount,
    propValueRefCount: propValueRefs,
    referenceCount: placementCount + propValueRefs,
    tags: splitTags(row[13]),
    ancestors: [],
  }
}

/**
 * Several parents' children in one call, in the order asked. The renderer
 * refreshes every list a structural edit touched together, so they land in
 * one commit (`docs/plans/u3a-one-commit-edits.md`).
 */
/** Every live row under `parentId`, in your order, whatever its view leaves out of its list. */
export function childPlaces(ctx: Ctx, parentId: string): ChildPlace[] {
  return (
    ctx.db
      .prepare('SELECT id, block_id, position FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY position, rowid')
      .all(parentId) as Array<{ id: string; block_id: string; position: string }>
  ).map((r) => ({ placementId: r.id, blockId: r.block_id, position: r.position }))
}

export function getChildrenOf(ctx: Ctx, parentIds: Array<string | null>): BlockWithPlacement[][] {
  return parentIds.map((parentId) => getChildren(ctx, parentId))
}

/**
 * How many rows opening `blockIds` puts on screen: each block's children and
 * its fields' values, which its open row lists under it. What the expansion
 * guard weighs before a step of Cmd+Opt+→ (docs/plans/expansion-guard.md):
 * a tagged row's values cost as much to show as its children. A trashed
 * block's rows aren't listed, so they aren't counted.
 */
export function countRowsUnder(ctx: Ctx, blockIds: readonly string[]): number {
  if (blockIds.length === 0) return 0
  const ids = JSON.stringify([...new Set(blockIds)])
  const children = statement(
    ctx.db,
    'SELECT COUNT(*) FROM placements WHERE parent_id IN (SELECT value FROM json_each(?)) ' + 'AND block_id NOT IN (SELECT block_id FROM trash)',
    { pluck: true },
  ).get(ids) as number
  const values = statement(
    ctx.db,
    'SELECT COUNT(*) FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id ' + 'WHERE bp.block_id IN (SELECT value FROM json_each(?))',
    { pluck: true },
  ).get(ids) as number
  return children + values
}

/**
 * Which of `placementIds` sit in the page of `rootId`: under the page's own
 * block, or under any row below it, through any of a row's places, as the
 * outline draws children wherever their row shows. What Collapse All folds
 * beyond the rows on screen (TASKS.md, Outliner, 2026-10-18). The continuous
 * calendar's page is its days, which stay open: there, a row counts under a
 * day, and the years, months and days themselves don't.
 */
export function placementsUnder(ctx: Ctx, rootId: string, placementIds: readonly string[]): string[] {
  if (placementIds.length === 0) return []
  const seed =
    rootId === DAYS_BLOCK_ID
      ? 'SELECT d.block_id FROM placements y JOIN placements m ON m.parent_id = y.block_id ' +
        'JOIN placements d ON d.parent_id = m.block_id WHERE y.parent_id = @root'
      : 'SELECT @root'
  // One walk for the lot: the page's blocks, then each placement's parent.
  const blocks = new Set(
    ctx.db
      .prepare(`WITH RECURSIVE down(id) AS (${seed} UNION SELECT p.block_id FROM placements p JOIN down ON p.parent_id = down.id) SELECT id FROM down`)
      .pluck()
      .all({ root: rootId }) as string[],
  )
  const parentOf = ctx.db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck()
  return placementIds.filter((id) => {
    const parent = parentOf.get(id) as string | null | undefined
    return parent != null && blocks.has(parent)
  })
}
