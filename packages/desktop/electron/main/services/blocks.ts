// Blocks service — tags, block CRUD, search, tag schemas, block properties,
// property definitions and the calendar.
//
// Port of src-tauri/src/commands/blocks.rs. The SQL is carried over verbatim;
// only the parameter-binding idiom changes (rusqlite `?1`/`params![]` becomes
// better-sqlite3 `?` with positional arguments). Ordering clauses are
// load-bearing — sibling order and the canonical-placement choice both depend
// on them — so none of them were touched.
//
// Every exported function takes `ctx` first (rule §1/§2: services hold the
// logic, the IPC layer is routing only).

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { pluckGet, rawAll } from './sql-rows.js'
// Re-exported for the files the save path holds, until step 7 (seam 12):
// document/devices.test.ts, document/merge-upkeep.ts, org-sync/load.ts,
// org-sync/load-files.ts, org-sync/reload.ts and the org-sync tests
// fields-are-schema, pipeline-perf, reload, reload-drawer-keys,
// statements-once, tag-authoring, tag-containers and tag-integrity.
export { ensureTagContainer, getTagContainer, syncTagTemplate } from './tag-blocks.js'
// Re-exported for the tests the save path holds, until step 7 (seam 13):
// document/devices.test.ts and the org-sync tests kept-index, org-writer,
// pipeline-perf, snapshot, statements-once, tag-containers and
// tag-integrity.
export { addTagProperty, removeTagProperty } from './tag-schema.js'
// Re-exported for the files the save path holds, until step 7 (seam 14).
export { createBlock, setBlockNote, setTaskState, updateBlock } from './block-edits.js'
// Re-exported for the files the save path holds, until step 7 (seam 15).
export { addTag, deleteTag, getTagUsage, removeTag, renameTag } from './tag-edits.js'
// Re-exported for the tests the save path holds, until step 7 (seam 11):
// document/devices.test.ts, document/document.test.ts and the org-sync
// tests adhoc-properties, datetime, kept-index, pipeline-perf,
// properties-outline, property-values-roundtrip, reload, reserved-keys,
// snapshot, tag-integrity, task-repeat and trash-render.
export { addPropertyValue, getBlockProperties, hideBlockField, rebindPropertyValueRef, removePropertyValue } from './block-properties.js'
// Re-exported for the tests the save path holds, until the split's step 7
// (docs/plans/split-blocks.md, seam 9): document/devices.test.ts and the
// org-sync tests adhoc-properties, field-candidates, kept-index,
// options-from-search, properties-anchor, properties-outline,
// property-value-modes, snapshot, statements-once and tag-integrity.
export {
  createPropertyDefinition,
  deletePropertyDefinition,
  getOptionsContainer,
  getPropertyDefinition,
  getPropertyDefinitions,
  updatePropertyDefinition,
} from './property-definitions.js'
// Re-exported for the org-sync tests the save path holds, until step 7 (seam
// 10): adhoc-properties, field-candidates, fields-are-schema,
// properties-anchor and tag-integrity.
export { bindTypedFieldRow, searchFieldCandidates, unbindTypedFieldRow } from './typed-field-rows.js'
export { rewriteFilterField } from './query-rewrite.js'
import type {
  Block,
  CalendarPath,
  ContentKind,
} from '@aleph/shared'
import {
  DAYS_BLOCK_ID,
  flattenOrgLabel,
} from '@aleph/org'
import { newBlockId, yearBlockId, monthBlockId, dayBlockId, dayHeading, monthHeading, readDayHeading, readMonthHeading, readYearHeading, zonedInstant } from '@aleph/shared'
import { notCode } from './code-blocks.js'
import { readNames } from './names.js'
import { getBlockView } from './views.js'
import { AppError, nowMs, type Ctx } from './context.js'
import { batchPlaceCounts } from './clone-rule.js'
import { batchTaggedCounts, batchUnlistedPlacements, countBlockMentions } from './placements.js'
import { calendarPosition, findCalendarChild } from './calendar-blocks.js'
import { settleTrashHeld } from './trash-held.js'
import { tagsAtOrBelow } from './tag-lineage.js'
import { fieldCount, firstLiveFieldHolder } from './node-places.js'
import { readIndexZone } from '../org-file-state.js'

/**
 * Count visible "renderings" of this block: outline placements +
 * property-value references. Drives the clone-bullet decision in both
 * outline rows and property-value rows: a block with `> 1` rendering is
 * rendered as a diamond (one of multiple); `<= 1` rendering stays round
 * (this is the only rendering, or an unplaced/private orphan). Mentions
 * are excluded — they're inline links that don't render the block's
 * structure, so they don't make the block a clone in the bullet sense.
 */
export function getRenderingCount(ctx: Ctx, id: string): number {
  const { db } = ctx
  const placements =
    pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  const propRefs = fieldCount(db, id)
  return placements + propRefs
}

/**
 * The places an edit to this block reaches, as the clone rule counts them
 * (`batchPlaceCounts`, docs/plans/exact-clones.md, revised 2026-11-19): its
 * rows, the stand-ins naming it and the fields that hold it, its Library
 * entry and its pins left out. Drives the "editing in N places" warning,
 * so a node with one place doesn't warn, and a value's diamond: a node with
 * two or more places draws one beside each value that holds it.
 */
export function getPlaceCount(ctx: Ctx, id: string): number {
  return batchPlaceCounts(ctx, [id]).get(id)?.places ?? 0
}

/**
 * Count placements that anchor this block somewhere in the tree. Used to
 * drive the property-value clone-bullet decision: a value pointing to a
 * block with `>= 1` placement is shared with the rest of the workspace
 * (a clone-display); orphan targets stay round.
 */
export function getPlacementCount(ctx: Ctx, id: string): number {
  return (
    pluckGet<number>(ctx.db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  )
}

/**
 * Total references to a block: outline placements + appearances as a
 * property value + inline mentions in other blocks. Used by property-value
 * rows (which don't get the count from a listing query) to render the
 * reference badge.
 */
export function getReferenceCount(ctx: Ctx, id: string): number {
  const { db } = ctx
  const placements =
    pluckGet<number>(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', id) ?? 0
  const propRefs = fieldCount(db, id)
  const mentions = countBlockMentions(ctx, id)
  // What References lists: its Library entry and its pin never are
  // (`batchUnlistedPlacements`), and a tag's carriers are
  // (`batchTaggedCounts`).
  const unlisted = batchUnlistedPlacements(ctx, [id]).get(id) ?? 0
  const tagged = batchTaggedCounts(ctx, [id]).get(id) ?? 0
  return placements + propRefs + mentions + tagged - unlisted
}

/**
 * For a node with no row of its own, which lives in a field: the node whose
 * field holds it, the first of them out of the Trash, so the UI can go to
 * where it shows. Null when no live node's field holds it.
 */
export function findPropertyOwner(ctx: Ctx, blockId: string): string | null {
  return firstLiveFieldHolder(ctx.db, blockId)
}

/**
 * Which of `ids` the index holds. A page asks it after a reload: a node an
 * edit outside Aleph deleted is gone, and a view on it moves up its path
 * (`settledView`, the renderer's navigation).
 */
export function existingBlocks(ctx: Ctx, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  return ctx.db
    .prepare('SELECT id FROM blocks WHERE id IN (SELECT value FROM json_each(?))')
    .pluck()
    .all(JSON.stringify(ids)) as string[]
}

export function getBlock(ctx: Ctx, id: string): Block {
  const row = rawAll(
    ctx.db,
    'SELECT id, content, type, created_at, updated_at, kind, note, task_state, code_header, aliases, clip_place, clip_document, closed_at FROM blocks WHERE id = ?',
    id,
  )[0]
  if (row === undefined) {
    throw AppError.notFound(id)
  }
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }
  const note = row[6] as string
  if (note !== '') block.note = note
  const task = row[7] as string | null
  if (task === 'todo' || task === 'done') block.task = task
  const closedAt = row[12] as number | null
  if (task === 'done' && closedAt !== null) block.closedAt = closedAt
  const codeHeader = row[8] as string | null
  if (codeHeader !== null && codeHeader !== '') block.codeHeader = codeHeader
  // A clipping's place (MD2) and its PDF (MD2b).
  const clipPlace = row[10] as string | null
  if (clipPlace !== null && clipPlace !== '') block.clipPlace = clipPlace
  const clipDocument = row[11] as string | null
  if (clipDocument !== null && clipDocument !== '') block.clipDocument = clipDocument
  // Its other names (docs/plans/other-names.md).
  const aliases = readNames(row[9] as string | null)
  if (aliases.length > 0) block.aliases = aliases
  // How the list under it shows (V1, docs/plans/views.md).
  const view = getBlockView(ctx.db, id)
  if (view !== null) block.view = view
  return block
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

// A year, a month and a day are headed as Org's datetree heads them, `2026`,
// `2026-09 September`, `2026-09-24 Thursday` (docs/plans/datetree-names.md).
// Each is found among its siblings by the date it names, so a day Emacs wrote
// in another language, or with a wrong weekday, is the day Aleph opens.

/** The year's, the month's and the day's headings for a date; a date that is none is a typed error. */
function calendarHeadings(year: number, month: number, day: number): [string, string, string] {
  const headings: [string, string, string] = [String(year), monthHeading(year, month), dayHeading(year, month, day)]
  if (readYearHeading(headings[0]) === null || readDayHeading(headings[2]) === null) {
    throw AppError.invalidInput(`not a calendar date: ${year}-${month}-${day}`)
  }
  return headings
}

export function getOrCreateToday(ctx: Ctx): CalendarPath {
  const [year, month, day] = localToday()
  return getOrCreateDate(ctx, year, month, day)
}

/**
 * Resolve today's day block id WITHOUT creating any calendar blocks.
 * Returns null whenever any of the year/month/day blocks doesn't already
 * exist — callers that just want to check "are we on today?" (e.g. the
 * sidebar's Today button) shouldn't trigger lazy creation as a side effect.
 */
export function peekToday(ctx: Ctx): CalendarPath | null {
  return findDate(ctx, ...localToday())
}

/** A date's year, month and day blocks, if all three exist; nothing is made. */
function findDate(ctx: Ctx, year: number, month: number, day: number): CalendarPath | null {
  const { db } = ctx
  const [yearText, monthText, dayText] = calendarHeadings(year, month, day)

  const yearId = findCalendarChild(db, DAYS_BLOCK_ID, 1, yearText)
  if (yearId === null) {
    return null
  }
  const monthId = findCalendarChild(db, yearId, 2, monthText)
  if (monthId === null) {
    return null
  }
  const dayId = findCalendarChild(db, monthId, 3, dayText)
  if (dayId === null) {
    return null
  }
  return { dayId, monthId, yearId }
}

export function getOrCreateDate(
  ctx: Ctx,
  year: number,
  month: number,
  day: number,
): CalendarPath {
  // In a past version a day is found, never made: made there it was a page
  // nothing real holds, which a step through the history then landed on
  // with no way on, and Close couldn't open (2026-10-18).
  if (ctx.pastVersion === true) {
    const found = findDate(ctx, year, month, day)
    if (found === null) throw AppError.notFound(`${year}-${month}-${day}, not in this version`)
    return found
  }
  const now = nowMs()
  const [yearText, monthText, dayText] = calendarHeadings(year, month, day)

  const yearNode = findOrCreateCalendarChild(ctx.db, DAYS_BLOCK_ID, 1, yearText, now)
  const monthNode = findOrCreateCalendarChild(ctx.db, yearNode.id, 2, monthText, now)
  const dayNode = findOrCreateCalendarChild(ctx.db, monthNode.id, 3, dayText, now)

  // A day found asks for no save. Asked at every find, every open and every
  // visit to the Calendar wrote the whole file (E5, docs/efficiency-audit.md).
  if (yearNode.made || monthNode.made || dayNode.made) ctx.requestOrgSync()

  return { dayId: dayNode.id, monthId: monthNode.id, yearId: yearNode.id }
}

/**
 * Today as `[year, month, day]` on the user's clock (local time), the date
 * the day's title, the Today button and search's `today` read.
 */
function localToday(): [number, number, number] {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
}

/** `depth`: 1 for a year, 2 for a month, 3 for a day. `made`: it wasn't there. */
function findOrCreateCalendarChild(
  db: Database,
  parentId: string,
  depth: number,
  heading: string,
  now: number,
): { id: string; made: boolean } {
  const existing = findCalendarChild(db, parentId, depth, heading)
  if (existing !== null) {
    return { id: existing, made: false }
  }
  // Create new, by its date: a year since no file keeps its id (EA12c), a
  // month and a day so two devices that make one apart make the same (EA13).
  const dated = calendarIdOf(depth, heading)
  if (dated !== null && blockBackFromTrash(db, dated.id)) return { id: dated.id, made: true }
  // One with its date's id kept elsewhere (a day moved out of its month, or
  // renamed in Emacs) leaves the id to it.
  const blockId = dated !== null && !blockExists(db, dated.id) ? dated.id : newBlockId(now)
  // Its times are its date's first moment, in the home zone, as a load gives
  // them (docs/plans/leaner-files.md): the files write none. So is one whose
  // date's id another block holds, which takes a fresh id.
  const at = dated !== null ? zonedInstant(dated.y, dated.m, dated.d, 0, 0, readIndexZone(db)) : now
  db.prepare(
    'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
  ).run(blockId, heading, at, at)
  // In date order among its siblings.
  const nextPos = calendarPosition(db, parentId, depth, heading)
  const placementId = randomUUID()
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(placementId, blockId, parentId, nextPos, now)
  return { id: blockId, made: true }
}

/** A calendar heading's id from its date, with the date's first day; null for one that names none. */
function calendarIdOf(depth: number, heading: string): { id: string; y: number; m: number; d: number } | null {
  if (depth === 1) {
    const y = readYearHeading(heading)
    return y === null ? null : { id: yearBlockId(y), y, m: 1, d: 1 }
  }
  if (depth === 2) {
    const month = readMonthHeading(heading)
    return month === null ? null : { id: monthBlockId(month.y, month.m), y: month.y, m: month.m, d: 1 }
  }
  const day = readDayHeading(heading)
  return day === null ? null : { id: dayBlockId(day.y, day.m, day.d), ...day }
}

function blockExists(db: Database, id: string): boolean {
  return db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
}

/**
 * A year, month or day you deleted, wanted again: its id is its date's, so
 * it comes out of the trash, and what was under it stays there, each an
 * entry of its own. A new day in 2027 brings back none of the days you
 * deleted with 2027, and today's page none of the rows you deleted with it.
 */
function blockBackFromTrash(db: Database, id: string): boolean {
  const trashedAt = db.prepare('SELECT trashed_at FROM trash WHERE block_id = ? AND root_id IS NULL').pluck().get(id) as
    | number
    | undefined
  if (trashedAt === undefined) return false
  db.prepare(
    'INSERT OR REPLACE INTO trash (block_id, trashed_at) SELECT block_id, ? FROM placements WHERE parent_id = ?',
  ).run(trashedAt, id)
  db.prepare('DELETE FROM trash WHERE block_id = ?').run(id)
  settleTrashHeld(db)
  return true
}
