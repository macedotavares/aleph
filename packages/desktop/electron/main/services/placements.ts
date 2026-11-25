// Placement, reference/backlink and breadcrumb services.
//
// Placements are the outline: a block can sit in many places at once, and
// every row the user sees is a (block, placement) pair. Everything in this
// file is synchronous — better-sqlite3 has no async API, and the IPC layer
// above is routing only (rule §1/§2).

import { randomUUID } from 'node:crypto'
import { MADE_HERE, blankLinkSpans, newBlockId } from '@aleph/shared'
import { holderSections } from './tag-field-settings.js'
import { Buffer } from 'node:buffer'
import {
  ANCHOR_BLOCK_IDS,
  FAVORITES_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  LIST_FIRST_WINDOW,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  codeTitle,
  formatOrgLink,
  generateNKeysBetween,
  QUOTE_KIND,
  noterPage,
  holdsInOrder,
  searchWords,
} from '@aleph/shared'
import type {
  AncestorEntry,
  Block,
  BlockReferences,
  BlockWithPlacement,
  ChildPlace,
  ClonedInEntry,
  ContentKind,
  ConvertedToClone,
  InverseRelation,
  ListWindow,
  Placement,
  PropertyReferenceGroup,
  ReferenceEntry,
  RemovedRow,
  RowFacts,
  UnlinkedMentions,
} from '@aleph/shared'
import { DAYS_BLOCK_ID, FIELDS_KIND, PROPERTIES_BLOCK_ID, TEMPLATE_KIND, flattenOrgLabel, indexToKey } from '@aleph/org'
import { AppError, nowMs, toBlock, toPlacement, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { searchText } from '../db/search-words.js'
import { ftsQuote } from './search-match.js'
import { resolveCanonicalTarget, soleLinkTarget } from './canonical.js'
import { isCodeBlock, notCode } from './code-blocks.js'
import { batchPlaceCounts, cloneRule, linkOnlyRow, type PlaceCount } from './clone-rule.js'
import { tagCarrierCounts } from './kept-counts.js'
import { madeHereCount, madeHerePlacements } from './place-pins.js'
import { resolveTagForTemplateBlock, syncTagTemplate,
  fieldsParentOfPlacement,
  getTagContainer,
  reconcileTagFields,
} from './blocks.js'
import { assertNotIntoCalendar, calendarDayDate, isCalendarBlock } from './calendar-blocks.js'
import { DATE_VALUES_COVERING_DAY_SQL } from './date-values.js'
import { isTagBlock, isTagContainerOnTag, routeUnderTag } from './tag-containers.js'
import { isPropertyDefinition } from './properties-anchor.js'
import { positionAfterLast } from './positions.js'
import { assertNotIntoLibrary, isFileable, libraryOrphans, libraryPositionAt, livenessOf, placesOutsideLibrary, reconcileLibraryFiling } from './library-filing.js'
import {
  assertCanEnterProperties,
  assertCanPlaceUnderProperties,
  ensureDefinitionRow,
  leaveProperties,
} from './properties-anchor.js'
import { nodeNames } from './node-names.js'
import { readNames } from './names.js'
import { attachViews, getBlockView, placeInView } from './views.js'
import { attachRowFacts } from './row-facts.js'
import { listRows } from './list-rows.js'
import { noteCopyMoved } from './template-declines.js'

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

function isAnchorId(id: string): boolean {
  return ANCHOR_BLOCK_IDS.has(id)
}

// --- query plumbing --------------------------------------------------------
//
// The SELECTs below are carried over verbatim, which means several of them
// project two columns that share a name (`b.id` and `p.id`, `b.created_at`
// and `p.created_at`). An object-mode row would silently collapse those into
// one key, so every multi-column read runs in better-sqlite3's raw mode and
// is indexed positionally, exactly as the original `row.get(n)` calls were.

// Through the statement cache (`db/statements.ts`): several of these run once
// per block inside one call.
function rawAll(ctx: Ctx, sql: string, ...params: unknown[]): unknown[][] {
  return statement(ctx.db, sql, { raw: true }).all(...params) as unknown[][]
}

function rawGet(ctx: Ctx, sql: string, ...params: unknown[]): unknown[] | undefined {
  return statement(ctx.db, sql, { raw: true }).get(...params) as unknown[] | undefined
}

function pluckGet<T>(ctx: Ctx, sql: string, ...params: unknown[]): T | undefined {
  return statement(ctx.db, sql, { pluck: true }).get(...params) as T | undefined
}

function pluckAll<T>(ctx: Ctx, sql: string, ...params: unknown[]): T[] {
  return statement(ctx.db, sql, { pluck: true }).all(...params) as T[]
}

/** A count query that swallows failures, standing in for `.unwrap_or(0)`. */
function countOr(ctx: Ctx, fallback: number, sql: string, ...params: unknown[]): number {
  try {
    return pluckGet<number>(ctx, sql, ...params) ?? fallback
  } catch {
    return fallback
  }
}

/** Stands in for rusqlite's `?` on a `query_row` that found nothing. */
function requireRow<T>(row: T | undefined): T {
  if (row === undefined) {
    throw new AppError('Database', 'Query returned no rows')
  }
  return row
}

/** `.skip(offset).take(limit)` over an already-materialised vector. */
function paginate<T>(items: T[], offset: number, limit: number): T[] {
  return items.slice(offset, offset + limit)
}

// GROUP_CONCAT(tag, char(31)) — unit separator, chosen because it can't
// occur inside a tag name.
const TAG_SEPARATOR = '\u001f'

function splitTags(csv: string | null): string[] {
  return csv === null ? [] : csv.split(TAG_SEPARATOR)
}

// --- mention counting ------------------------------------------------------

/**
 * The value blocks that mention a block (O5): unplaced blocks a property value
 * points at, whose content holds a pill of the target. "Directed by @Wong
 * Kar-wai" on a film is one, and it mentions Chen Ka-wing on the film's
 * behalf. A placed block's mentions are counted through its placements, so it
 * is left out here. Binds two `?`: the target, twice.
 */
export const VALUE_BLOCKS_MENTIONING_SQL =
  'SELECT w.source_id FROM block_links w ' +
  "WHERE w.target = ? AND w.kind = 'id' AND w.source_kind = 'block' AND w.source_id != ? " +
  'AND w.source_id NOT IN (SELECT block_id FROM trash) ' +
  'AND NOT EXISTS (SELECT 1 FROM placements pw WHERE pw.block_id = w.source_id)'

/**
 * Count placements of other (non-trashed) blocks whose content links to
 * `blockId` via `[[id:…]]`. Each placement contributes one — a clone of
 * a mentioning block counts as a separate occurrence, matching what the
 * "Mentioned in" panel displays. A Library entry doesn't count, since
 * filing makes it (docs/plans/library-home-clones.md, D3), unless the
 * mentioning block lives nowhere else. A value holding a pill of `blockId` beside
 * text counts one for its (non-trashed) holder, matching "Appears as".
 */
export function countBlockMentions(ctx: Ctx, blockId: string): number {
  return countOr(
    ctx,
    0,
    `SELECT (SELECT COALESCE(SUM(MAX(1, n)), 0) FROM (
         SELECT SUM(CASE WHEN p.parent_id = ? THEN 0 ELSE 1 END) AS n
         FROM block_links l
         JOIN blocks b ON b.id = l.source_id
         JOIN placements p ON p.block_id = b.id
         WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block'
         AND b.id != ?
         AND b.id NOT IN (SELECT block_id FROM trash)
         AND ${notCode('b')}
         GROUP BY b.id))
       + (SELECT COUNT(*) FROM (${VALUE_BLOCKS_MENTIONING_SQL}) vm
         CROSS JOIN block_property_values bpv ON bpv.ref_block_id = vm.source_id
         JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bp.block_id NOT IN (SELECT block_id FROM trash))`,
    LIBRARY_BLOCK_ID,
    blockId,
    blockId,
    blockId,
    blockId,
  )
}

/**
 * A placement of a property definition under a tag's Fields container: the
 * tag lists it under "Used by tags" (`tag_properties`), so "Cloned in" leaves
 * it out. The row's count keeps it, since References lists it there (the
 * user's decision of 2026-09-30, kept 2026-11-25). Written for `placements`
 * with no alias.
 */
const IN_FIELDS_SQL = `(block_id IN (SELECT id FROM property_definitions)
  AND parent_id IN (SELECT id FROM blocks WHERE kind = '${FIELDS_KIND}'))`

/**
 * How many of each block's placements References never lists: its Library
 * entry, which filing makes and the user never placed
 * (docs/plans/library-home-clones.md, D3), and its pin under Favorites, a
 * bookmark the sidebar draws. A reference count takes both out, so it counts
 * what the list shows: a pinned search node on Home read "1" over an empty
 * References panel.
 */
export function batchUnlistedPlacements(ctx: Ctx, blockIds: string[]): Map<string, number> {
  const out = new Map<string, number>()
  if (blockIds.length === 0) return out
  // The ids as one parameter: SQLite takes 32,766, and a list can hold
  // more rows (E18, docs/efficiency-audit.md).
  for (const [id, n] of rawAll(
    ctx,
    `SELECT block_id, COUNT(DISTINCT parent_id) FROM placements
       WHERE parent_id IN (?, ?) AND block_id IN (SELECT value FROM json_each(?)) GROUP BY block_id`,
    LIBRARY_BLOCK_ID,
    FAVORITES_BLOCK_ID,
    JSON.stringify(blockIds),
  ) as unknown[][]) {
    out.set(id as string, Number(n))
  }
  return out
}

/**
 * For each tag block among `blockIds` (placed directly under Tags), how many
 * live blocks carry the tag or a tag that extends it (T7): the "Tagged with
 * this" section of its References (`readTaggedWindow`), which a reference
 * count takes in so the tag's row shows it. Other blocks are absent. The
 * counts are kept as they change (EA8, `kept-counts.ts`), where each read
 * counted every carrier: 42 ms for the Tags page's list at 100,000 blocks.
 */
export function batchTaggedCounts(ctx: Ctx, blockIds: string[]): Map<string, number> {
  const out = new Map<string, number>()
  if (blockIds.length === 0) return out
  // Only a tag has a count, and most lists hold none.
  const tags = rawAll(
    ctx,
    `SELECT DISTINCT b.id, b.content FROM placements p CROSS JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = ? AND p.block_id IN (SELECT value FROM json_each(?))
        AND b.id NOT IN (SELECT block_id FROM trash)`,
    TAGS_BLOCK_ID,
    JSON.stringify(blockIds),
  ) as Array<[string, string]>
  if (tags.length === 0) return out
  const counts = tagCarrierCounts(ctx.db, tags.map(([, name]) => name))
  for (const [id, name] of tags) {
    const n = counts.get(name)
    if (n !== undefined && n > 0) out.set(id, n)
  }
  return out
}

/** Whether one placement renders as a clone, by the rule above. */
export function isClonePlacement(ctx: Ctx, placementId: string): boolean {
  const p = ctx.db
    .prepare('SELECT block_id, parent_id, is_reference FROM placements WHERE id = ?')
    .get(placementId) as { block_id: string; parent_id: string | null; is_reference: number } | undefined
  if (p === undefined) return false
  const counts = batchPlaceCounts(ctx, [p.block_id]).get(p.block_id)
  return cloneRule(p.parent_id, p.is_reference === 1, counts)
}

/** Each link-only row among `blockIds` (`linkOnlyRow`), with the node it names. */
export function batchLinkOnlyTargets(ctx: Ctx, blockIds: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  if (blockIds.length === 0) return out
  const rows = rawAll(
    ctx,
    `SELECT l.source_id, l.target FROM block_links l JOIN blocks b ON b.id = l.source_id
      WHERE l.source_id IN (SELECT value FROM json_each(?)) AND l.kind IN ('id', 'ref')
        AND l.source_kind = 'block' AND l.sole = 1 AND b.id != l.target AND ${linkOnlyRow('b')}`,
    JSON.stringify([...new Set(blockIds)]),
  ) as Array<[string, string]>
  for (const [source, target] of rows) out.set(source, target)
  return out
}

/**
 * The places `target` has besides the row `blockId`, a link alone on its row
 * to it: its rows, its fields and the other links alone on their rows
 * (`batchPlaceCounts`), less what this row's saved text gave it.
 */
export function otherPlaces(ctx: Ctx, blockId: string, target: string): number {
  const places = batchPlaceCounts(ctx, [target]).get(target)?.places ?? 0
  const own = (rawAll(
    ctx,
    `SELECT COUNT(*) FROM placements p JOIN block_links l ON l.source_id = p.block_id
      JOIN blocks b ON b.id = p.block_id
      WHERE p.block_id = ? AND l.target = ? AND l.kind IN ('id', 'ref') AND l.source_kind = 'block' AND l.sole = 1
        AND p.parent_id IS NOT ? AND p.parent_id IS NOT ? AND p.parent_id NOT IN (SELECT block_id FROM trash)
        AND ${linkOnlyRow('b')}`,
    blockId,
    target,
    LIBRARY_BLOCK_ID,
    FAVORITES_BLOCK_ID,
  )[0]?.[0] as number | undefined) ?? 0
  return places - own
}

/**
 * The node a link-only row draws as a clone of, or null: for a row no list
 * brought, and for a row being typed whose text is one link to `target`,
 * saved or not yet (docs/plans/exact-clones.md). The row counts as one place
 * of the node wherever it is, in place of what its saved text gave it, and
 * the node must be one the Library files, as anything placed twice is.
 */
export function linkRowCloneOf(ctx: Ctx, blockId: string, target: string): string | null {
  if (target === blockId || !isFileable(ctx.db, target)) return null
  // Counted as one place wherever it stands.
  return otherPlaces(ctx, blockId, target) + 1 >= 2 ? target : null
}

/**
 * Finish a batch of rows. Reference counts start as placements plus values:
 * add the links mentioning each block and, for a tag, the blocks carrying it
 * (`batchTaggedCounts`), and take out the placements References never
 * lists, its Library entry and its pin (`batchUnlistedPlacements`). Mark
 * each row a clone or not, by the rule
 * above. The raw placement count is left alone: structure and cleanup still
 * see every placement. Gives each row its facts too, unless `facts` is
 * `later`: a list a view orders gives them in its order (`getChildren`),
 * with the Library entries and pins this returns.
 */
export function finishRows<
  T extends {
    block: { id: string }
    placement: { parentId: string | null; isReference?: boolean }
    placementCount: number
    propValueRefCount?: number
    referenceCount: number
    isClone?: boolean
    facts?: RowFacts
  },
>(ctx: Ctx, rows: T[], facts: 'now' | 'later' = 'now'): ReadonlyMap<string, PlaceCount> {
  const ids = rows.map((r) => r.block.id)
  const mentions = batchCountBlockMentions(ctx, ids)
  const unlisted = batchUnlistedPlacements(ctx, ids)
  const tagged = batchTaggedCounts(ctx, ids)
  const places = batchPlaceCounts(ctx, ids)
  for (const row of rows) {
    row.referenceCount += mentions.get(row.block.id) ?? 0
    row.referenceCount += tagged.get(row.block.id) ?? 0
    row.referenceCount -= unlisted.get(row.block.id) ?? 0
    const c = places.get(row.block.id)
    row.isClone = cloneRule(row.placement.parentId, row.placement.isReference === true, c)
  }
  // The places an edit reaches and the fields, for the row to draw with
  // the rest (EA6): it reads nothing for itself as it mounts.
  if (facts === 'now') attachRowFacts(ctx, rows, places)
  return places
}

// b.id, b.content, b.type, b.created_at, b.updated_at, b.kind,
// b.template_tag, b.note, b.task_state, b.code_header, b.closed_at,
// b.clip_place, b.clip_document, b.aliases, tags_csv, placement_count,
// prop_value_refs
type WholeRow = [
  string,
  string,
  string | null,
  number,
  number,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  number | null,
  string | null,
  string | null,
  string | null,
  string | null,
  number,
  number,
]

/**
 * Make the rows a list of entries builds from a few columns (References,
 * inverse relations, unlinked mentions, Related, a tag's page, a search's
 * results) what a node's own list makes its rows (`childRows`): each block
 * whole, as `getBlock` reads it, with its tags, its renderings and its
 * placement's own mark; then finish them (`finishRows`: the counts, the
 * clone mark and the facts, in the order given) and give each block its
 * view. A row that carries them reads nothing for itself as it mounts
 * (EA6), so a list that lands no change set (a search clause's target)
 * keeps rows that read their own.
 */
export function completeRows<T extends BlockWithPlacement>(ctx: Ctx, rows: T[]): T[] {
  if (rows.length === 0) return rows
  const whole = new Map<string, { block: Block; tags: string[]; placements: number; values: number }>()
  for (const r of statement(
    ctx.db,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind,
            b.template_tag, b.note, b.task_state, b.code_header, b.closed_at,
            b.clip_place, b.clip_document, b.aliases,
            (SELECT GROUP_CONCAT(tag, char(31)) FROM block_tags WHERE block_id = b.id),
            (SELECT COUNT(*) FROM placements WHERE block_id = b.id),
            (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id)
       FROM blocks b
      WHERE b.id IN (SELECT value FROM json_each(?))`,
    { raw: true },
  ).all(JSON.stringify([...new Set(rows.map((row) => row.block.id))])) as WholeRow[]) {
    const block = toBlock({
      id: r[0],
      content: r[1],
      type: r[2],
      created_at: r[3],
      updated_at: r[4],
      kind: r[5],
      template_tag: r[6],
      note: r[7],
      task_state: r[8],
      code_header: r[9],
      closed_at: r[10],
      clip_place: r[11],
      clip_document: r[12],
      aliases: r[13],
    })
    whole.set(r[0], { block, tags: splitTags(r[14]), placements: r[15], values: r[16] })
  }
  const references = new Set(
    statement(ctx.db, 'SELECT id FROM placements WHERE id IN (SELECT value FROM json_each(?)) AND is_reference = 1', {
      pluck: true,
    }).all(JSON.stringify(rows.map((row) => row.placement.id))) as string[],
  )
  for (const row of rows) {
    const w = whole.get(row.block.id)
    if (w === undefined) continue
    row.block = w.block
    row.tags = w.tags
    row.placement = { ...row.placement, isReference: references.has(row.placement.id) }
    row.placementCount = w.placements
    row.propValueRefCount = w.values
    row.referenceCount = w.placements + w.values
  }
  const places = finishRows(ctx, rows)
  // A listing shows a node as its rows show it: one listed through its
  // Library entry takes the diamond while its rows are clones (your answer
  // of 2026-11-19, docs/plans/exact-clones.md). The Library's own page lists
  // its rows by `getChildren`, where an entry is never a clone.
  for (const row of rows) if (row.placement.parentId === LIBRARY_BLOCK_ID) row.isClone = listedIsClone(row.placement, places.get(row.block.id))
  attachViews(ctx.db, rows.map((row) => row.block))
  return rows
}

/** A listing's row, by the clone rule: through the Library entry, as the node's rows read. */
function listedIsClone(placement: { parentId: string | null; isReference?: boolean }, counted: PlaceCount | undefined): boolean {
  return cloneRule(placement.parentId === LIBRARY_BLOCK_ID ? null : placement.parentId, placement.isReference === true, counted)
}

/** Whether a listing's row at `placementId` draws as a clone (`completeRows`). */
export function isListedClonePlacement(ctx: Ctx, placementId: string): boolean {
  const p = ctx.db
    .prepare('SELECT block_id, parent_id, is_reference FROM placements WHERE id = ?')
    .get(placementId) as { block_id: string; parent_id: string | null; is_reference: number } | undefined
  if (p === undefined) return false
  return listedIsClone({ parentId: p.parent_id, isReference: p.is_reference === 1 }, batchPlaceCounts(ctx, [p.block_id]).get(p.block_id))
}

/**
 * Batched version of `countBlockMentions`: the links to every target in
 * one lookup of `block_links` (EA5), where it matched the targets in the
 * full-text index and parsed each matching text. For a list of N target
 * ids this replaces N lookups, the reason the per-row version must not
 * creep back into these loops.
 *
 * Semantics match the per-id helper: each *placement* of a mentioning
 * block contributes one to the target's count, regardless of how many
 * times the target id appears in that block's content (so a mention
 * repeated three times in the same content still counts as one — what
 * the original COUNT(*) over an FTS-matched JOIN computed). A value block
 * with no placement contributes one per value pointing at it, as
 * `countBlockMentions` counts it.
 */
export function batchCountBlockMentions(ctx: Ctx, blockIds: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const id of blockIds) counts.set(id, 0)
  if (blockIds.length === 0) {
    return counts
  }
  const targets = JSON.stringify(blockIds)
  // Each block that links to a target, by its places outside the Library
  // (one at least), and a value's block by the values that hold it.
  const rows = rawAll(
    ctx,
    `SELECT l.target, MAX(1, SUM(CASE WHEN p.parent_id = ? THEN 0 ELSE 1 END)) AS placement_count
       FROM block_links l
       JOIN blocks b ON b.id = l.source_id
       JOIN placements p ON p.block_id = b.id
       WHERE l.target IN (SELECT value FROM json_each(?)) AND l.kind = 'id' AND l.source_kind = 'block'
       AND b.id != l.target
       AND b.id NOT IN (SELECT block_id FROM trash)
       AND ${notCode('b')}
       GROUP BY l.target, b.id
     UNION ALL
     SELECT l.target, COUNT(bpv.id)
       FROM block_links l
       JOIN blocks b ON b.id = l.source_id
       JOIN block_property_values bpv ON bpv.ref_block_id = b.id
       JOIN block_properties bp ON bp.id = bpv.property_id
       WHERE l.target IN (SELECT value FROM json_each(?)) AND l.kind = 'id' AND l.source_kind = 'block'
       AND b.id != l.target
       AND b.id NOT IN (SELECT block_id FROM trash)
       AND bp.block_id NOT IN (SELECT block_id FROM trash)
       AND NOT EXISTS (SELECT 1 FROM placements pw WHERE pw.block_id = b.id)
       GROUP BY l.target, b.id`,
    LIBRARY_BLOCK_ID,
    targets,
    targets,
  )
  for (const raw of rows) {
    const [target, placementCount] = raw as [string, number]
    counts.set(target, (counts.get(target) ?? 0) + placementCount)
  }
  return counts
}

// --- children --------------------------------------------------------------

// b.id, b.content, b.type, b.created_at, b.updated_at,
// p.id, p.block_id, p.parent_id, p.position, p.created_at,
// placement_count, prop_value_refs, b.kind, tags_csv, p.is_reference,
// b.template_tag, b.note, b.task_state, b.code_header, b.closed_at,
// b.clip_place, b.clip_document, b.aliases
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
]

export function getChildren(ctx: Ctx, parentId: string | null): BlockWithPlacement[] {
  const items = childRows(ctx, parentId, null)
  // The Library's own rows say which are orphans (./library-filing.ts).
  if (parentId === LIBRARY_BLOCK_ID) {
    const orphans = libraryOrphans(ctx.db)
    for (const item of items) if (orphans.has(item.block.id)) item.orphan = true
  }

  // One FTS query for the whole set instead of N. This is the Library hot
  // path; with hundreds of children the saving is the user-visible
  // difference between row data appearing progressively and landing in one
  // frame.
  const places = finishRows(ctx, items, 'later')
  // Each row's own view, for its chip; and this list in its parent's view
  // (V1, docs/plans/views.md), still in your order.
  attachViews(ctx.db, items.map((i) => i.block))
  const shown = parentId === null ? items : placeInView(ctx.db, getBlockView(ctx.db, parentId), items)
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
  if (rows.length === 0 || rows[0]!.view === undefined) return rows
  const out = new Array<BlockWithPlacement>(rows.length)
  for (const row of rows) out[row.view!.rank] = row
  return out
}

/**
 * `blockId`'s row under `parentId`, as `getChildren` lists it, read alone;
 * null when the block has no placement there. The hoisted title's row in its
 * parent view: found by listing the parent, a page in the Library waited
 * 156 ms for every Library row (2026-10-17). It carries no orphan mark,
 * which reads the whole Library.
 */
export function getChildUnder(ctx: Ctx, parentId: string, blockId: string): BlockWithPlacement | null {
  const items = childRows(ctx, parentId, blockId).slice(0, 1)
  finishRows(ctx, items)
  attachViews(ctx.db, items.map((i) => i.block))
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
export function countChildRowsUpTo(ctx: Ctx, parentId: string | null, w: Omit<ChildRowsWindow, 'limit' | 'offset' | 'placements' | 'last'>, stretch: number): number {
  const { sql, params } = childRowsFilter(parentId, w)
  const join = w.hideDone === true ? ' JOIN blocks b ON b.id = p.block_id' : ''
  return statement(ctx.db, `SELECT COUNT(*) FROM (SELECT 1 FROM placements p${join} WHERE ${sql} LIMIT ?)`, { pluck: true }).get(...params, Math.max(1, Math.floor(stretch))) as number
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
      ctx,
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
  const limit = w.limit === undefined ? '' : ` LIMIT ${Math.max(0, Math.floor(w.limit))}${w.offset === undefined ? '' : ` OFFSET ${Math.max(0, Math.floor(w.offset))}`}`
  const raw = rawAll(
    ctx,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind,
                (SELECT GROUP_CONCAT(tag, char(31)) FROM block_tags WHERE block_id = b.id) AS tags_csv,
                p.is_reference,
                b.template_tag,
                b.note,
                b.task_state,
                b.code_header,
                b.closed_at,
                b.clip_place,
                b.clip_document,
                b.aliases,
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
  return { rows: rows.map((row) => toChildRow(row.slice(0, 23) as ChildRow)), rowids: rows.map((row) => row[23]) }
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
      .prepare(
        'SELECT id, block_id, position FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY position, rowid',
      )
      .all(parentId) as Array<{ id: string; block_id: string; position: string }>
  ).map((r) => ({ placementId: r.id, blockId: r.block_id, position: r.position }))
}

export function getChildrenOf(ctx: Ctx, parentIds: (string | null)[]): BlockWithPlacement[][] {
  return parentIds.map((parentId) => getChildren(ctx, parentId))
}

// --- placement CRUD --------------------------------------------------------

/** What `routeUnderTag` needs to know about a block. */
function blockShape(ctx: Ctx, blockId: string): { id: string; kind: string | null; content: string } {
  const row = ctx.db.prepare('SELECT kind, content FROM blocks WHERE id = ?').get(blockId) as
    | { kind: string | null; content: string }
    | undefined
  if (row === undefined) throw AppError.notFound(blockId)
  return { id: blockId, kind: row.kind, content: row.content }
}

export function createPlacement(
  ctx: Ctx,
  blockId: string,
  requestedParentId: string | null,
  requestedPosition: string,
  isReference?: boolean,
): Placement {
  // Placed directly on a tag, a plain block goes into its Template (C2).
  const parentId = routeUnderTag(ctx, requestedParentId, blockShape(ctx, blockId))
  const position =
    parentId === requestedParentId ? requestedPosition : positionAfterLast(ctx.db, parentId as string)
  if (parentId === PROPERTIES_BLOCK_ID) assertCanPlaceUnderProperties(ctx.db, blockId)
  assertNotIntoLibrary(null, parentId)
  assertNotIntoCalendar(ctx.db, parentId)
  // A clone dropped into its own subtree would place the block inside
  // itself, as a move or a mention there would (both refuse it): cut off
  // from every root, and a cycle every walk down the tree has to survive.
  if (parentId !== null && isInsideItself(ctx.db, blockId, parentId)) {
    throw AppError.invalidInput('a block cannot be placed inside itself')
  }
  const now = nowMs()
  const placementId = randomUUID()
  const reference = isReference ?? false

  ctx.db
    .prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(placementId, blockId, parentId, position, now, reference ? 1 : 0)
  // Pasting a definition into a tag's `Fields` as a reference binds it, as
  // dragging it there does.
  const fieldsParent = fieldsParentOfPlacement(ctx, placementId)
  if (fieldsParent !== null) reconcileTagFields(ctx, fieldsParent)

  const result: Placement = {
    id: placementId,
    blockId,
    parentId,
    position,
    createdAt: now,
    isReference: reference,
  }
  // A second place files an untagged node in the Library (./library-filing.ts).
  reconcileLibraryFiling(ctx, blockId)

  ctx.requestOrgSync()

  return result
}

/**
 * Detach a single placement of a block. Used to delete *this rendering* of
 * a clone without trashing the underlying block (which would wipe every
 * other rendering too). Frontends should call this on multi-placement
 * rows; trashBlock remains the right call when only one placement exists.
 */
export function removePlacement(ctx: Ctx, placementId: string): void {
  // Captured BEFORE the delete: afterwards there is no row to ask.
  const fieldsParent = fieldsParentOfPlacement(ctx, placementId)
  const row = ctx.db.prepare('SELECT block_id, parent_id FROM placements WHERE id = ?').get(placementId) as
    | { block_id: string; parent_id: string | null }
    | undefined
  if (row === undefined) throw AppError.notFound(placementId)
  // A Library entry is the rule's to add and remove; the rule would put it
  // straight back. Deleting a Library row is `dissolveLibraryNode`.
  if (row.parent_id === LIBRARY_BLOCK_ID) {
    throw AppError.invalidInput('A Library entry is not removed on its own.')
  }
  ctx.db.prepare('DELETE FROM placements WHERE id = ?').run(placementId)
  // Deleting the row inside a tag's `Fields` container IS unbinding the
  // property from the tag. No separate "remove from schema" command.
  if (fieldsParent !== null) reconcileTagFields(ctx, fieldsParent)
  // One place fewer: an untagged node down to one place leaves the Library.
  reconcileLibraryFiling(ctx, row.block_id)

  ctx.requestOrgSync()
}

/**
 * Is `parentId` the block itself, or somewhere below it? Walks up from the
 * parent through every placement, since a cloned block has more than one
 * way to the root and any of them can lead back to `blockId`.
 */
export function isInsideItself(db: Ctx['db'], blockId: string, parentId: string): boolean {
  const parentsOf = db
    .prepare('SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL')
    .pluck()
  const seen = new Set<string>()
  const frontier = [parentId]
  for (let current = frontier.pop(); current !== undefined; current = frontier.pop()) {
    if (current === blockId) return true
    if (seen.has(current)) continue
    seen.add(current)
    for (const next of parentsOf.all(current) as string[]) frontier.push(next)
  }
  return false
}

export function movePlacement(
  ctx: Ctx,
  placementId: string,
  requestedParentId: string | null,
  requestedPosition: string,
  /**
   * Set only by undo of a move that brought a plain block INTO Properties
   * (a Shift+Tab out of a definition's subtree). Taking a definition out is
   * refused otherwise; this is the one case where the block is going back
   * to being what it was.
   */
  undoingPromotion = false,
  /**
   * Set only by undo of a move that took a row OUT of the Library (an orphan
   * moved to Home): putting it back is the one move into the Library.
   */
  restoringLibrary = false,
): Placement {
  // Both ends matter: dragging a definition OUT of a Fields container
  // unbinds it, dragging one IN binds it, and reordering inside one changes
  // the schema's column order.
  const fromFields = fieldsParentOfPlacement(ctx, placementId)
  // Entering or leaving the Properties anchor changes what the block IS
  // (./properties-anchor.ts). Both checks run before the move is written.
  const before = ctx.db
    .prepare('SELECT block_id, parent_id FROM placements WHERE id = ?')
    .get(placementId) as { block_id: string; parent_id: string | null } | undefined
  if (before === undefined) throw AppError.notFound(placementId)
  // Moved directly onto a tag, a plain block goes into its Template (C2).
  // A row of the tag's own Fields or Template is refused (Shift+Tab out of
  // either rings): a tag holds its configuration alone, and out of Template
  // the row would only go back to its end
  // (docs/plans/tag-page-config-only.md).
  if (
    requestedParentId !== null &&
    before.parent_id !== requestedParentId &&
    before.parent_id !== null &&
    isTagBlock(ctx, requestedParentId) &&
    (getTagContainer(ctx, requestedParentId, TEMPLATE_KIND) === before.parent_id ||
      getTagContainer(ctx, requestedParentId, FIELDS_KIND) === before.parent_id)
  ) {
    throw AppError.invalidInput('A tag’s rows stay in its Fields or Template.')
  }
  // And a tag's Fields and Template stay on it.
  if (before.parent_id !== requestedParentId && isTagContainerOnTag(ctx, before.block_id, [FIELDS_KIND, TEMPLATE_KIND])) {
    throw AppError.invalidInput('A tag’s Fields and Template stay on it.')
  }
  const newParentId =
    before.parent_id === requestedParentId
      ? requestedParentId
      : routeUnderTag(ctx, requestedParentId, blockShape(ctx, before.block_id))
  if (newParentId !== null && isInsideItself(ctx.db, before.block_id, newParentId)) {
    // A block placed under itself or one of its descendants is cut off from
    // every root: nothing reaches it again, and the org file can't write it.
    throw AppError.invalidInput('A block cannot move inside itself.')
  }
  if (!restoringLibrary) assertNotIntoLibrary(before.parent_id, newParentId)
  // Rows go in a day, never straight under the Calendar, a year or a month.
  assertNotIntoCalendar(ctx.db, newParentId)
  // The Library keeps its pages in the order they were made (EA12): a page
  // goes back where it was when that keeps the order, else to its
  // creation's place, and none is moved within it.
  if (before.parent_id === LIBRARY_BLOCK_ID && newParentId === LIBRARY_BLOCK_ID && !restoringLibrary) {
    throw AppError.invalidInput('The Library keeps its pages in the order they were made.')
  }
  const newPosition =
    newParentId === LIBRARY_BLOCK_ID
      ? libraryPositionAt(ctx.db, before.block_id, requestedPosition)
      : newParentId === requestedParentId
        ? requestedPosition
        : positionAfterLast(ctx.db, newParentId as string)
  const entering = newParentId === PROPERTIES_BLOCK_ID && before.parent_id !== PROPERTIES_BLOCK_ID
  const leaving = before.parent_id === PROPERTIES_BLOCK_ID && newParentId !== PROPERTIES_BLOCK_ID
  if (entering) assertCanEnterProperties(ctx.db, before.block_id, placementId)
  if (leaving) leaveProperties(ctx.db, before.block_id, undoingPromotion)

  // A tagged node or a clone moved out was filed again by the rule; the
  // row coming back takes that entry's place.
  if (restoringLibrary && newParentId === LIBRARY_BLOCK_ID) {
    ctx.db
      .prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ? AND id != ?')
      .run(before.block_id, LIBRARY_BLOCK_ID, placementId)
  }
  const rows = ctx.db
    .prepare('UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
    .run(newParentId, newPosition, placementId).changes

  if (rows === 0) {
    throw AppError.notFound(placementId)
  }
  if (entering) ensureDefinitionRow(ctx.db, before.block_id, nowMs())
  // Out of the Library (to Home), or under a parent that is gone: where the
  // node sits changed, so does whether it is filed.
  if (!restoringLibrary) reconcileLibraryFiling(ctx, before.block_id)
  const toFields = fieldsParentOfPlacement(ctx, placementId)
  if (fromFields !== null) reconcileTagFields(ctx, fromFields)
  if (toFields !== null && toFields !== fromFields) reconcileTagFields(ctx, toFields)

  const row = requireRow(
    rawGet(
      ctx,
      'SELECT id, block_id, parent_id, position, created_at, is_reference FROM placements WHERE id = ?',
      placementId,
    ),
  ) as [string, string, string | null, string, number, number]

  const placement = toPlacement({
    id: row[0],
    block_id: row[1],
    parent_id: row[2],
    position: row[3],
    created_at: row[4],
    is_reference: row[5],
  })

  // A Template row's copy moved out of the node it came with stays out of
  // it; moved into one, that node takes it again
  // (docs/plans/template-rows-you-delete.md).
  if (before.parent_id !== newParentId) noteCopyMoved(ctx, before.block_id, before.parent_id, newParentId)

  // Template broadcast: if the move puts the block inside a tag block's
  // subtree, push the resulting template state out to every existing tagged
  // block. Same hook as createBlock — keeps tagged nodes in sync with the
  // canonical template. A failure to resolve the tag is not fatal: the move
  // itself already succeeded.
  if (newParentId !== null) {
    let resolved: [string, string] | null = null
    try {
      resolved = resolveTagForTemplateBlock(ctx, newParentId)
    } catch {
      resolved = null
    }
    if (resolved !== null) {
      const tag = resolved[1]
      const now = nowMs()
      syncTagTemplate(ctx, tag, now)
    }
  }

  ctx.requestOrgSync()

  return placement
}

// A joined block + placement row, as the listings below select it:
// b.id, b.content, b.type, b.created_at, b.updated_at,
// p.id, p.block_id, p.parent_id, p.position, p.created_at,
// placement_count, prop_value_refs, b.kind
type JoinedRow = [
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
]

// --- clone conversion ------------------------------------------------------

/**
 * The block a row whose whole text links to `requestedBlockId` would become
 * a placement of, or a throw when it stays a row holding the link. The
 * guards every conversion shares: the blur's (`convertToClone`) and the
 * load's (`convertSoleLinkWrappers`, ../org-sync/sole-link-wrappers.ts).
 * Every caller treats a throw as "leave the row as a link".
 */
export function cloneTarget(
  ctx: Ctx,
  parentId: string | null,
  containerBlockId: string,
  requestedBlockId: string,
): string {
  // A row under Properties is a definition; turning it into a clone of
  // something else would trash the definition and put a non-definition in
  // its place (./properties-anchor.ts).
  if (parentId === PROPERTIES_BLOCK_ID) {
    throw AppError.invalidInput('A property cannot be turned into a clone.')
  }

  // 1. Check referenced block exists and is not trashed.
  const refExists =
    countOr(
      ctx,
      0,
      'SELECT COUNT(*) FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)',
      requestedBlockId,
    ) > 0
  if (!refExists) {
    throw AppError.notFound(requestedBlockId)
  }

  // 1b. A placement names an identity. The link that got us here may point at
  // a wrapper — a block that is itself nothing but a link — in which case the
  // placement has to be of the block behind it, or the row becomes a clone of
  // a clone. Collapsing onto the container itself is the degenerate version of
  // the same mistake and is refused outright. See ./canonical.ts.
  const referencedBlockId = resolveCanonicalTarget(ctx.db, requestedBlockId)
  if (referencedBlockId === containerBlockId) {
    throw AppError.invalidInput('a block cannot be a clone of itself')
  }

  // 1c. A date is linked. It is never cloned: the day under Calendar is the
  // one original, and a row that mentions it stays a row holding the link. Every
  // caller treats the throw as "leave the row as a link"; the serializer
  // gives such a row a drawer so a reload keeps it one. See
  // ./calendar-blocks.ts.
  if (isCalendarBlock(ctx.db, referencedBlockId)) {
    throw AppError.invalidInput('a calendar date can only be linked')
  }

  // 1d. The conversion trashes the row, and a row with a note (O6) would take
  // its note with it. It stays a block holding the link, as 1c's rows do.
  const containerNote = rawGet(ctx, 'SELECT note FROM blocks WHERE id = ?', containerBlockId) as
    | [string]
    | undefined
  if (containerNote !== undefined && containerNote[0] !== '') {
    throw AppError.invalidInput('a row with a note stays a block of its own')
  }
  // So does a task (O8): "TODO @Plato" is a task that links to Plato.
  const containerTask = rawGet(ctx, 'SELECT task_state FROM blocks WHERE id = ?', containerBlockId) as
    | [string | null]
    | undefined
  if (containerTask !== undefined && containerTask[0] !== null) {
    throw AppError.invalidInput('a task stays a block of its own')
  }
  // And so does a row with a tag or a field: "#colega @Anwar" carries more
  // than its link, which the conversion would take away with the row.
  const containerCarries = pluckGet<number>(
    ctx,
    'SELECT EXISTS (SELECT 1 FROM block_tags WHERE block_id = ?) OR EXISTS (SELECT 1 FROM block_properties WHERE block_id = ?)',
    containerBlockId,
    containerBlockId,
  )
  if (containerCarries === 1) {
    throw AppError.invalidInput('a row with a tag or a field stays a block of its own')
  }

  // 1e. A mention of the row's own ancestor, the parent it sits under
  // included, would place that block inside itself: cut off from every
  // root, as a move into itself would be (`movePlacement` refuses it the
  // same way). The row stays a block holding the link, as 1c's rows do.
  if (parentId !== null && isInsideItself(ctx.db, referencedBlockId, parentId)) {
    throw AppError.invalidInput('a block cannot be placed inside itself')
  }

  // 1f. A link alone on its row whose node has no other place is a link,
  // and stays one: it becomes a placement of the node only once the node is
  // in a second place, as a clone (your words of 2026-11-19: "i don't want it
  // to look and behave *like* a link. i want it to *be* a link!",
  // docs/plans/exact-clones.md, decision 9). A row, a field and a link alone
  // on another row count; this row doesn't.
  if (otherPlaces(ctx, containerBlockId, referencedBlockId) === 0) {
    throw AppError.invalidInput('a link to a node in no other place stays a link')
  }

  // 2. The one collision to look for: the container's parent already holds a
  // placement of the ref (e.g. linking to a search node that already lives
  // in Today from another block in Today), which `UNIQUE(block_id,
  // parent_id)` would refuse. (The other, a second Library placement, went
  // with the Library filing itself: ./library-filing.ts.)
  // SQLite's `IS` matches NULL = NULL, mirroring the unique index's
  // semantics over a nullable parent_id. Null for orphan/root parents.
  const existingAtParent = rawGet(
    ctx,
    'SELECT id, position, created_at FROM placements WHERE block_id = ? AND parent_id IS ?',
    referencedBlockId,
    parentId,
  ) as [string, string, number] | undefined

  // It is refused. Reusing the existing placement folded the new row into
  // the old one and trashed it: an @-mention typed in a day that already
  // held the block vanished on Enter (TASKS.md, 2026-09-24). A block can be
  // placed under a parent only once, so the row stays what the user typed —
  // a block whose content is the link, which renders as the same pill — and
  // the serializer gives it a drawer so a reload keeps it a block of its own.
  // Every caller treats a throw as "leave the row as a link".
  if (existingAtParent !== undefined) {
    throw AppError.invalidInput('the referenced block is already placed under this parent')
  }

  // A row at the Library's top level cannot become a placement there: the
  // Library files itself (./library-filing.ts). It stays a link row.
  if (parentId === LIBRARY_BLOCK_ID) {
    throw AppError.invalidInput('The Library files itself.')
  }

  return referencedBlockId
}

/**
 * The row at a placement, when it holds nothing but its text and that one
 * place: no note, task, tag, field, view, query, other names or clipping,
 * no row under it and no other place, and nothing links to it or names it
 * in a field. Such a row leaves nothing for the Trash to keep when Aleph
 * takes it away as it tidies the outline; anything more goes to the trash.
 */
const bareRowSql = (children: string) => `
  SELECT b.id, b.content, b.type, b.created_at, b.updated_at, p.parent_id, p.position, p.created_at, p.is_reference
    FROM placements p JOIN blocks b ON b.id = p.block_id
   WHERE p.id = ?
     AND b.kind IS NULL AND b.template_tag IS NULL AND b.template_source_id IS NULL
     AND b.note = '' AND b.task_state IS NULL AND b.closed_at IS NULL AND b.planning IS NULL
     AND b.code_header IS NULL AND b.aliases IS NULL AND b.last_repeat IS NULL
     AND b.clip_place IS NULL AND b.clip_document IS NULL
     AND b.id NOT IN (SELECT block_id FROM trash)
     AND NOT EXISTS (SELECT 1 FROM placements o WHERE o.block_id = b.id AND o.id != p.id)
     AND NOT EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = b.id${children})
     AND NOT EXISTS (SELECT 1 FROM block_tags WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_properties WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_hidden_fields WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_template_declines WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_views WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_search_queries WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_trails WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM asset_widths WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM property_definitions WHERE id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_links WHERE target = b.id)`
const BARE_ROW_SQL = bareRowSql('')
// Bare but for rows under it that are in the trash: bare once they move out.
const BARE_BUT_TRASHED_SQL = bareRowSql(' AND c.block_id NOT IN (SELECT block_id FROM trash)')

export function bareRow(ctx: Ctx, placementId: string, sql = BARE_ROW_SQL): RemovedRow | null {
  const row = statement(ctx.db, sql, { raw: true }).get(placementId) as
    | [string, string, ContentKind | null, number, number, string | null, string, number, number]
    | undefined
  if (row === undefined) return null
  return {
    block: { id: row[0], content: row[1], type: row[2], createdAt: row[3], updatedAt: row[4] },
    placement: { id: placementId, parentId: row[5], position: row[6], createdAt: row[7], isReference: row[8] !== 0 },
  }
}

/** A row `bareRow` read, gone for good: its place, then the row. */
export function removeForGood(ctx: Ctx, row: RemovedRow): void {
  statement(ctx.db, 'DELETE FROM placements WHERE id = ?').run(row.placement.id)
  statement(ctx.db, 'DELETE FROM blocks WHERE id = ?').run(row.block.id)
  ctx.requestOrgSync()
}

/** A row taken away for good, made again as it was, in its place: its undo. */
export function restoreRemovedRow(ctx: Ctx, row: RemovedRow): void {
  const { block, placement } = row
  if (pluckGet(ctx, 'SELECT 1 FROM blocks WHERE id = ?', block.id) !== undefined) {
    throw AppError.invalidInput(`The row is here already: ${block.id}`)
  }
  statement(ctx.db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(block.id, block.content, block.type, block.createdAt, block.updatedAt)
  statement(ctx.db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)')
    .run(placement.id, block.id, placement.parentId, placement.position, placement.createdAt, placement.isReference ? 1 : 0)
  // The rows it held in the trash, back under it.
  for (const h of row.held ?? []) {
    statement(ctx.db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(block.id, h.position, h.placementId)
  }
  ctx.requestOrgSync()
}

/**
 * The wrappers this session made from a node's own place, wrapper to node: a
 * row typed beside the node's own row, or a row Tabbed under it
 * (`reifyPlacementToWrapper`). Brought back to the node's link alone, such a
 * row is the node's own placement again, written `[[id:…]]` as Emacs reads
 * it, where any other row holding a link alone is a row made with @
 * (`[[ref:…]]`). The kind decides where an untagged node lives once that
 * row is its one place: a row you typed is its home, one made with @ leaves
 * it in the Library (docs/plans/exact-clones.md, revised 2026-11-19). The
 * index holds only the kind, which the file writes, so the kept index still
 * equals a rebuild.
 */
const ownWrappers = new WeakMap<Ctx['db'], Map<string, string>>()

/**
 * Run `fn` with the wrappers made from a node's own place kept as they are,
 * whatever it does to them: a preview of an edit that rolls its writes back
 * (./outline-edit.ts) keeps this memory of them too.
 */
export function keepingOwnWrappers<T>(ctx: Ctx, fn: () => T): T {
  const before = ownWrappers.get(ctx.db)
  const copy = before === undefined ? undefined : new Map(before)
  try {
    return fn()
  } finally {
    if (copy === undefined) ownWrappers.delete(ctx.db)
    else ownWrappers.set(ctx.db, copy)
  }
}

/**
 * The rows under a row that are in the trash, moved out to where it stands:
 * after it under its parent, in their order, each keeping its trash. A pill
 * row whose last row you deleted (a wrapper, `reifyPlacementToWrapper`)
 * then goes for good as it turns back, and the Trash lists the row you
 * deleted alone, where it was "Marcos Alves" with the row inside it, two
 * entries for a node you never deleted (your Inbox, 2026-11-15). Restored,
 * a row comes back beside the pill. Returns what its undo puts back.
 */
function moveTrashedRowsOut(ctx: Ctx, blockId: string, parentId: string, position: string): Array<{ placementId: string; position: string }> {
  const rows = statement(
    ctx.db,
    'SELECT id, position FROM placements WHERE parent_id = ? AND block_id IN (SELECT block_id FROM trash) ORDER BY position, rowid',
  ).all(blockId) as Array<{ id: string; position: string }>
  if (rows.length === 0) return []
  const next = pluckGet<string>(
    ctx,
    'SELECT position FROM placements WHERE parent_id = ? AND position > ? ORDER BY position LIMIT 1',
    parentId,
    position,
  )
  const keys = generateNKeysBetween(position, next ?? null, rows.length)
  const move = statement(ctx.db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  rows.forEach((r, i) => move.run(parentId, keys[i]!, r.id))
  return rows.map((r) => ({ placementId: r.id, position: r.position }))
}

export function convertToClone(
  ctx: Ctx,
  containerPlacementId: string,
  requestedBlockId: string,
  // Whether the new placement is a reference (`[[ref:…]]`), as an @-mention
  // makes it. The undo of a wrapper passes what the place was before, so a
  // node's own placement comes back as its own (`[[id:…]]`); left out, a
  // wrapper made from the node's own place comes back as its own too. The
  // kind decides filing once it is the node's one place: a row made with @
  // keeps an untagged node in the Library (docs/plans/exact-clones.md,
  // revised 2026-11-19).
  asReference?: boolean,
  /** The new placement's id and its time, when the window made them (P4). */
  given: { placementId?: string; at?: number } = {},
): ConvertedToClone {
  const now = given.at ?? nowMs()

  // 1. Read the container placement to get parent_id, position, and container block_id.
  const containerRow = rawGet(
    ctx,
    'SELECT parent_id, position, block_id FROM placements WHERE id = ?',
    containerPlacementId,
  ) as [string | null, string, string] | undefined
  if (containerRow === undefined) {
    throw AppError.notFound(containerPlacementId)
  }
  const parentId = containerRow[0]
  const position = containerRow[1]
  const containerBlockId = containerRow[2]
  // The container goes below, every place of it with it: one
  // that stands elsewhere too (a wrapper cloned, a row made one link) stays
  // as it is, where this row's gesture would change those places as well.
  if (placesOutsideLibrary(ctx.db, containerBlockId, livenessOf(ctx.db), containerPlacementId, false) > 0) {
    throw AppError.invalidInput('the block stands elsewhere too, and stays as it is')
  }
  const referencedBlockId = cloneTarget(ctx, parentId, containerBlockId, requestedBlockId)
  const ownOf = ownWrappers.get(ctx.db)
  const wasOwn = ownOf?.get(containerBlockId) === referencedBlockId
  ownOf?.delete(containerBlockId)
  asReference ??= !wasOwn

  // 2. Insert a placement at the container's slot. New placements created
  // here are *references* (is_reference=1) — the user @-mentioned the
  // canonical somewhere it didn't already live, and adding children at this
  // location should reify it locally rather than propagating to the
  // canonical's children list. The undo of a wrapper says otherwise when
  // the place was the node's own (`asReference`).
  const newPlacementId = given.placementId ?? randomUUID()
  ctx.db
    .prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(newPlacementId, referencedBlockId, parentId, position, now, asReference ? 1 : 0)
  const resolvedPosition = position
  const resolvedCreatedAt = now

  // 3. The container goes: for good when it holds nothing but its link and
  // this place, so the Trash lists only what you deleted (your answer of
  // 2026-10-28); to the trash otherwise, where an undo finds it.
  let removed = bareRow(ctx, containerPlacementId)
  if (removed === null && parentId !== null && bareRow(ctx, containerPlacementId, BARE_BUT_TRASHED_SQL) !== null) {
    const held = moveTrashedRowsOut(ctx, containerBlockId, parentId, position)
    removed = bareRow(ctx, containerPlacementId)
    if (removed !== null) removed.held = held
  }
  if (removed !== null) {
    removeForGood(ctx, removed)
  } else {
    ctx.db
      .prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
      .run(containerBlockId, now)
  }
  // A clone of a definition landing in a tag's `Fields` binds it.
  if (parentId !== null) reconcileTagFields(ctx, parentId)
  // A new place: the rule files the block when it now has two, or keeps it
  // filed when its one place was made with @.
  reconcileLibraryFiling(ctx, referencedBlockId)
  const resolvedIsReference = countOr(ctx, 0, 'SELECT is_reference FROM placements WHERE id = ?', newPlacementId) === 1

  // 4. Org sync.
  ctx.requestOrgSync()

  // 5. Return new BlockWithPlacement.
  const placementCount = countOr(
    ctx,
    1,
    'SELECT COUNT(*) FROM placements WHERE block_id = ?',
    referencedBlockId,
  )
  const propValueRefs = countOr(
    ctx,
    0,
    'SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?',
    referencedBlockId,
  )

  const blockRow = requireRow(
    rawGet(
      ctx,
      'SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?',
      referencedBlockId,
    ),
  ) as [string, string, string | null, number, number, string | null]

  const block: Block = toBlock({
    id: blockRow[0],
    content: blockRow[1],
    type: blockRow[2],
    kind: blockRow[5],
    created_at: blockRow[3],
    updated_at: blockRow[4],
    template_tag: null,
  })

  const mentionsCount = countBlockMentions(ctx, referencedBlockId)
  return {
    block,
    placement: {
      id: newPlacementId,
      blockId: referencedBlockId,
      parentId,
      position: resolvedPosition,
      createdAt: resolvedCreatedAt,
      isReference: resolvedIsReference,
    },
    placementCount,
    propValueRefCount: propValueRefs,
    referenceCount:
      placementCount + propValueRefs + mentionsCount - (batchUnlistedPlacements(ctx, [referencedBlockId]).get(referencedBlockId) ?? 0),
    isClone: isClonePlacement(ctx, newPlacementId),
    tags: [],
    ancestors: [],
    removed,
  }
}

/**
 * Reify a placement of canonical X into a local wrapper block W with content
 * `[[id:X][label]]`. The placement row is updated in place (block_id swaps
 * from X to W), so React `placement.id`-keyed children stay mounted and the
 * move target for any concurrent operation remains valid.
 *
 * Use case: the user is about to add a child under what is currently a
 * placement of X. Without reification, the new child would attach to canonical
 * X and propagate to every placement. With reification, the local row becomes
 * an independent block W whose only content is a link to X; the child becomes
 * W's local child.
 *
 * Inverse: `convertToClone(W.placement, X)` — collapses the empty
 * wrapper back into a placement of X. The history layer uses this for undo.
 */
export function reifyPlacementToWrapper(
  ctx: Ctx,
  placementId: string,
  /**
   * The wrapper's id and the time it is made, when the window made them: a
   * Tab at the key shows the wrapper before the main process answers (P4).
   */
  given: { wrapperId?: string; at?: number } = {},
): BlockWithPlacement {
  const now = given.at ?? nowMs()

  // 1. Read placement coords and the canonical block it currently points at.
  // Preserve is_reference across the swap — the row is still semantically a
  // reference placement, just pointing at a wrapper now instead of canonical.
  const placementRow = rawGet(
    ctx,
    'SELECT parent_id, position, block_id, is_reference FROM placements WHERE id = ?',
    placementId,
  ) as [string | null, string, string, number] | undefined
  if (placementRow === undefined) {
    throw AppError.notFound(placementId)
  }
  const parentId = placementRow[0]
  const position = placementRow[1]
  const canonicalId = placementRow[2]
  const isReference = placementRow[3] !== 0
  if (parentId === LIBRARY_BLOCK_ID) {
    throw AppError.invalidInput('The Library files itself.')
  }

  // 2. Read canonical content so we can derive the wrapper's label
  // server-side. Deriving here (not from the client) avoids label drift
  // when the canonical was renamed in a different render pass.
  const canonicalContent = pluckGet<string>(
    ctx,
    'SELECT content FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)',
    canonicalId,
  )
  if (canonicalContent === undefined) {
    throw AppError.notFound(canonicalId)
  }

  // Already a wrapper. Its children are already local, so there is nothing to
  // make local; minting a second wrapper around it would produce a wrapper of
  // a wrapper and strand the children on the inner one. Hand the row back as
  // it is. See ./canonical.ts.
  const canonicalIsCode = isCodeBlock(ctx.db, canonicalId)
  if (!canonicalIsCode && soleLinkTarget(canonicalContent) !== null) {
    return {
      block: toBlock({
        id: canonicalId,
        content: canonicalContent,
        type: null,
        kind: null,
        created_at: now,
        updated_at: now,
        template_tag: null,
      }),
      placement: {
        id: placementId,
        blockId: canonicalId,
        parentId,
        position,
        createdAt: now,
        isReference,
      },
      placementCount: 1,
      propValueRefCount: 0,
      referenceCount: 1,
      tags: [],
      ancestors: [],
    }
  }

  const label = canonicalIsCode ? codeTitle(canonicalContent) : flattenOrgLabel(canonicalContent)
  const wrapperContent = formatOrgLink(canonicalId, label)

  // 3. Insert the wrapper block W. created_at and updated_at are the same
  // instant, so `now` is bound twice.
  const wrapperId = given.wrapperId ?? newBlockId(now)
  ctx.db
    .prepare(
      'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) ' +
        'VALUES (?, ?, NULL, NULL, ?, ?)',
    )
    .run(wrapperId, wrapperContent, now, now)

  // 4. Swap the placement to point at W. UPDATE (not delete+insert) preserves
  // the placement id so any in-flight UI keyed on `placement.id` is stable.
  // No UNIQUE(block_id, parent_id) collision risk: W is brand new with no
  // other placements.
  ctx.db.prepare('UPDATE placements SET block_id = ? WHERE id = ?').run(wrapperId, placementId)
  if (!isReference) {
    let own = ownWrappers.get(ctx.db)
    if (own === undefined) ownWrappers.set(ctx.db, (own = new Map()))
    own.set(wrapperId, canonicalId)
  }
  // The wrapper stands for the canonical, so its places are unchanged; asked
  // anyway, since the canonical lost a placement of its own.
  reconcileLibraryFiling(ctx, canonicalId)

  // 5. Org sync.
  ctx.requestOrgSync()

  // 6. Return the wrapper as a BlockWithPlacement so the caller can drop it
  // straight into its children-override cache without a re-query.
  const blockRow = requireRow(
    rawGet(
      ctx,
      'SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?',
      wrapperId,
    ),
  ) as [string, string, string | null, number, number, string | null]

  return {
    block: toBlock({
      id: blockRow[0],
      content: blockRow[1],
      type: blockRow[2],
      kind: blockRow[5],
      created_at: blockRow[3],
      updated_at: blockRow[4],
      template_tag: null,
    }),
    placement: {
      id: placementId,
      blockId: wrapperId,
      parentId,
      position,
      createdAt: now,
      isReference,
    },
    placementCount: 1,
    propValueRefCount: 0,
    // The wrapper itself isn't referenced from anywhere yet; it just
    // contains a link to X. Reference count therefore matches a fresh
    // single-placement block — the link inside it does not count as a
    // backlink to W.
    referenceCount: 1,
    tags: [],
    ancestors: [],
  }
}

// --- references — helpers --------------------------------------------------

/**
 * Strip org links `[[id:uuid][label]]` → `label`. Non-link text is kept as-is.
 *
 * PORT NOTE: the malformed-link branch emits the text before the `[[` twice —
 * once when the prefix is copied, then again as part of `remaining[..start+1]`.
 * Content containing an unterminated `[[id:` therefore comes back with a
 * duplicated prefix. Ported unchanged so the differential harness stays valid.
 */
export function stripOrgLinks(content: string): string {
  let result = ''
  let remaining = content
  while (remaining.length > 0) {
    const start = remaining.indexOf('[[id:')
    if (start !== -1) {
      // Copy text before the link
      result += remaining.slice(0, start)
      const afterPrefix = remaining.slice(start)
      // Find the ][
      const mid = afterPrefix.indexOf('][')
      if (mid !== -1) {
        const labelPart = afterPrefix.slice(mid + 2)
        // Find closing ]]
        const end = labelPart.indexOf(']]')
        if (end !== -1) {
          result += labelPart.slice(0, end)
          remaining = labelPart.slice(end + 2)
          continue
        }
      }
      // Malformed link — copy the [[ and advance past it
      result += remaining.slice(0, start + 1)
      remaining = remaining.slice(start + 1)
    } else {
      result += remaining
      break
    }
  }
  return result
}

/**
 * The order that makes a placement canonical: the Library first, then the
 * oldest, then the first inserted. One fragment, so `canonicalParents`
 * can't drift from `pickCanonicalPlacement`, nor the trash file's places
 * from either (`trash-render.ts`).
 */
// A pin is a bookmark, never a home (as for Library filing): a node shown in
// Favorites takes its path from where it lives. A loaded workspace stamps
// every placement with one time, so without this the file's order decided,
// and a pinned day read "25" in the sidebar, its path running through
// Favorites in place of its month.
export const CANONICAL_ORDER = `(parent_id = '${LIBRARY_BLOCK_ID}') DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC, rowid ASC`

/**
 * The order a path shown beside a node walks (docs/plans/library-out-of-paths.md,
 * §3): where the user put it, the oldest such place first, then the Library,
 * and Favorites last of all. Display only: the canonical order above still
 * decides the home placement, links and a jump's stack.
 */
const LOCATION_ORDER = `(parent_id = '${FAVORITES_BLOCK_ID}') ASC, (parent_id = '${LIBRARY_BLOCK_ID}') ASC, created_at ASC, rowid ASC`

/**
 * The placements a mentions list shows of a block `b`, placed at `p`: none
 * in Favorites, a pin being a sidebar affordance, and its Library entry only
 * when the block lives nowhere else (docs/plans/library-home-clones.md, D3).
 * "Mentioned in" and "Unlinked mentions" share it, so a filed row is listed
 * once in either: the unlinked list once showed it twice, at its Library
 * entry and at its place, both under the place's path.
 */
const LISTED_MENTION_SQL =
  `(p.parent_id IS NULL OR p.parent_id != '${FAVORITES_BLOCK_ID}')
   AND (p.parent_id IS NOT '${LIBRARY_BLOCK_ID}' OR NOT EXISTS (
     SELECT 1 FROM placements o WHERE o.block_id = b.id
       AND o.parent_id IS NOT '${LIBRARY_BLOCK_ID}' AND o.parent_id IS NOT '${FAVORITES_BLOCK_ID}'))`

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
  const rows = statement(ctx.db, canonicalParentsSql('WHERE block_id IN (SELECT value FROM json_each(?))')).all(
    JSON.stringify(ids),
  ) as Array<{ block_id: string; parent_id: string | null }>
  return new Map(rows.map((r) => [r.block_id, r.parent_id]))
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
      ctx,
      `SELECT id, block_id, parent_id, position, created_at, is_reference
         FROM placements
         WHERE block_id = ?
         ORDER BY ${CANONICAL_ORDER}
         LIMIT 1`,
      blockId,
    )
  } catch {
    return null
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
export function buildAncestorPaths(
  ctx: Ctx,
  parentIds: (string | null)[],
): Map<string, AncestorEntry[]> {
  // Each ancestor's parent where it lives, so the breadcrumb walks the same
  // trail whichever clone the entry points to, and names a node's place
  // outside the Library when it has one (LOCATION_ORDER). A trashed parent is
  // no place. Looked up as the walk climbs, one indexed query per ancestor:
  // loading every placement to draw twenty breadcrumbs took 100 ms at 100,000
  // blocks (S3, docs/plans/s3-search-box.md).
  const parentStmt = ctx.db
    .prepare(
      `SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL
         AND parent_id NOT IN (SELECT block_id FROM trash) ORDER BY ${LOCATION_ORDER} LIMIT 1`,
    )
    .pluck()
  const parentMap = new Map<string, string | undefined>()
  const parentOf = (id: string): string | undefined => {
    if (!parentMap.has(id)) {
      try {
        parentMap.set(id, (parentStmt.get(id) as string | undefined) ?? undefined)
      } catch {
        // Callers degrade to a shorter breadcrumb.
        parentMap.set(id, undefined)
      }
    }
    return parentMap.get(id)
  }

  // Collect all unique starting parent ids
  const starting = new Set<string>()
  for (const p of parentIds) {
    if (p !== null) starting.add(p)
  }

  // Walk chains and collect all ancestor block ids we need content for
  const allAncestors = new Set<string>()
  const pathsRaw = new Map<string, string[]>()

  for (const pid of starting) {
    const path: string[] = []
    let current = pid
    // Hard depth cap: a cycle in the placement graph would otherwise spin
    // forever, and no real outline is fifteen levels of breadcrumb deep.
    for (let i = 0; i < 15; i += 1) {
      path.push(current)
      allAncestors.add(current)
      const next = parentOf(current)
      if (next !== undefined) {
        current = next
      } else {
        break
      }
    }
    path.reverse() // root → parent order
    pathsRaw.set(pid, path)
  }

  // Bulk-load content for all ancestor blocks
  const contentMap = new Map<string, string>()
  for (const id of allAncestors) {
    const content = pluckGet<string>(ctx, 'SELECT content FROM blocks WHERE id = ?', id)
    if (content !== undefined) contentMap.set(id, content)
  }

  // Convert to AncestorEntry lists. Drop Root, which is never exposed in
  // breadcrumbs (matches the behavior of getBlockAncestors).
  const result = new Map<string, AncestorEntry[]>()
  for (const [pid, ids] of pathsRaw) {
    const entries: AncestorEntry[] = ids
      .filter((id) => id !== ROOT_BLOCK_ID)
      .map((id) => ({ blockId: id, content: contentMap.get(id) ?? '' }))
    result.set(pid, entries)
  }
  return result
}

// --- references — commands -------------------------------------------------

interface MentionRow {
  block: Block
  placement: Placement
  placementCount: number
  referenceCount: number
}

interface ParentRow {
  parent: BlockWithPlacement
  grandparentId: string | null
}

/**
 * The blocks holding a field whose value is `blockId`, one per holder and
 * value, light: the field's name and id, the holder, and its canonical
 * placement, in References' order (the field's name, then the newest
 * edit): References' "Appears as" groups and the named sections of inverse
 * relations (docs/plans/part-of-and-inverse.md). A window builds its own
 * entries' rows (`entryRows`, EA10).
 */
function holderRefs(ctx: Ctx, blockId: string): HolderRef[] {
  const dayDate = calendarDayDate(ctx.db, blockId)
  // The values first, by what they point at (EA5): the block, a value's
  // block holding a pill of it, and on a day's page the Date values whose
  // span covers it. In one OR the day's branch made every value a candidate,
  // a page's or a day's alike.
  const days = dayDate === null ? '' : `UNION ${DATE_VALUES_COVERING_DAY_SQL}`
  return (
    rawAll(
      ctx,
      `SELECT bp.key, bp.property_id, b.id, p.id, bpv.ref_block_id = ?
         FROM (SELECT id FROM block_property_values WHERE ref_block_id = ?
               UNION SELECT id FROM block_property_values WHERE ref_block_id IN (${VALUE_BLOCKS_MENTIONING_SQL})
               ${days}) held
         CROSS JOIN block_property_values bpv ON bpv.id = held.id
         JOIN block_properties bp ON bp.id = bpv.property_id
         JOIN blocks b ON b.id = bp.block_id
         JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
             LIMIT 1
         )
         WHERE b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY bp.key, b.updated_at DESC, b.id, bpv.id`,
      blockId,
      blockId,
      blockId,
      blockId,
      ...(dayDate === null ? [] : [dayDate, dayDate, dayDate]),
      LIBRARY_BLOCK_ID,
    ) as Array<[string, string, string, string, number | null]>
  ).map(([key, propertyId, holder, placement, direct]) => ({ key, propertyId, blockId: holder, placementId: placement, direct: direct === 1 }))
}

/** A holder of a field naming a block, as `holderRefs` lists it. */
interface HolderRef {
  key: string
  propertyId: string
  blockId: string
  placementId: string
  /** The value names the block itself; false for a value that mentions it beside other words, and for a Date value covering a day. */
  direct: boolean
}

/** The section each holder is listed under: its field's, when its value names the block itself. A value that mentions the block beside other words stays in References (docs/plans/one-field-type-for-writing.md). */
function sectionsOf(ctx: Ctx, refs: readonly HolderRef[]): Array<string | null> {
  const names = holderSections(ctx.db, refs)
  return refs.map((r, i) => (r.direct ? (names[i] ?? null) : null))
}

/**
 * The rows at `placementIds`, in that order, as a References list reads its
 * entries: each block at that place, with its counts. A place gone since is
 * left out.
 */
function entryRows(ctx: Ctx, placementIds: readonly string[]): MentionRow[] {
  if (placementIds.length === 0) return []
  const read = new Map<string, JoinedRow>()
  for (const row of rawAll(
    ctx,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
            p.id, p.block_id, p.parent_id, p.position, p.created_at,
            (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
            (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
            b.kind
       FROM json_each(?) j CROSS JOIN placements p ON p.id = j.value
       JOIN blocks b ON b.id = p.block_id`,
    JSON.stringify([...new Set(placementIds)]),
  ) as JoinedRow[]) {
    read.set(row[5], row)
  }
  return placementIds.flatMap((id) => {
    const row = read.get(id)
    return row === undefined ? [] : [mentionRow(row)]
  })
}

/** A joined row as a References entry's block and place, before its path. */
function mentionRow(row: JoinedRow): MentionRow {
  const placementCount = row[10]
  const propValueRefs = row[11]
  return {
    block: toBlock({ id: row[0], content: row[1], type: row[2], kind: row[12], created_at: row[3], updated_at: row[4], template_tag: null }),
    // A References listing: the reify rule doesn't fire here.
    placement: toPlacement({ id: row[5], block_id: row[6], parent_id: row[7], position: row[8], created_at: row[9], is_reference: 0 }),
    placementCount,
    referenceCount: placementCount + propValueRefs,
  }
}

/** `rows` as References entries, each with the path to where it is listed, each a row its list brought (EA6). */
function referenceEntries(ctx: Ctx, rows: readonly MentionRow[]): ReferenceEntry[] {
  const paths = buildAncestorPaths(ctx, rows.map((r) => pathParentId(ctx, r.block.id, r.placement.parentId)))
  const entries = rows.map((r) => {
    const pid = pathParentId(ctx, r.block.id, r.placement.parentId)
    return { ...r, ancestors: (pid !== null ? paths.get(pid) : undefined) ?? [] }
  })
  completeRows(ctx, entries)
  return entries
}

/** A start and a count: a window a caller asks of a list. */
export type WindowAsked = readonly [start: number, count: number]

/** Entries for places (placements) as a page's sections list them, in that order. */
export function placementEntries(ctx: Ctx, placementIds: readonly string[]): ReferenceEntry[] {
  return referenceEntries(ctx, entryRows(ctx, placementIds))
}

/** Windows of a list held as its entries' places, in order: their rows built for the windows alone. */
function placesWindows(ctx: Ctx, places: readonly string[], windows: readonly WindowAsked[]): Array<ListWindow<ReferenceEntry>> {
  return windows.map(([start, count]) => {
    const from = Math.max(0, Math.min(Math.floor(start), places.length))
    return { length: places.length, start: from, rows: referenceEntries(ctx, entryRows(ctx, places.slice(from, from + Math.max(0, Math.floor(count))))) }
  })
}

/** "Appears as" a field named `name`: its holders' places, one per holder and value, those its setting lists in no section. */
function fieldPlaces(ctx: Ctx, blockId: string, name: string): string[] {
  const refs = holderRefs(ctx, blockId)
  const sections = sectionsOf(ctx, refs)
  return refs.filter((r, i) => r.key === name && sections[i] === null).map((r) => r.placementId)
}

/**
 * The named sections of `blockId`, each with its fields and its holders'
 * places, one per holder, in References' order. A holder's section is the
 * one its field's setting names, its tag's or the field's own
 * (docs/plans/inverse-by-tag.md): one field's holders can split across
 * sections, and two fields or tags with one name share one.
 */
function namedSections(ctx: Ctx, blockId: string): Array<{ name: string; propertyIds: string[]; places: string[] }> {
  const refs = holderRefs(ctx, blockId)
  const names = sectionsOf(ctx, refs)
  const sections: Array<{ name: string; propertyIds: string[]; places: string[]; holders: Set<string> }> = []
  refs.forEach((r, i) => {
    const name = names[i]
    if (name === null || name === undefined) return
    let section = sections.find((x) => x.name === name)
    if (section === undefined) sections.push((section = { name, propertyIds: [], places: [], holders: new Set() }))
    if (!section.propertyIds.includes(r.propertyId)) section.propertyIds.push(r.propertyId)
    // One row per holder: a block holding two fields of one name is listed once.
    if (section.holders.has(r.blockId)) return
    section.holders.add(r.blockId)
    section.places.push(r.placementId)
  })
  return sections.map(({ name, propertyIds, places }) => ({ name, propertyIds, places }))
}

/**
 * The named sections under a block's Properties: the blocks whose fields
 * point at it, grouped by the inverse name their definitions give, two
 * fields of one name in one section (Miguel's answers of 2026-10-18), in
 * the order References lists them. Unfiltered. Each with its first `limit`
 * entries and its total; a window reads the rest (`readEntriesWindows`,
 * EA10).
 */
export function getInverseRelations(ctx: Ctx, blockId: string, limit: number = LIST_FIRST_WINDOW, withMade = false): InverseRelation[] {
  const sections: InverseRelation[] = namedSections(ctx, blockId).map(({ name, propertyIds, places }) => ({
    name,
    propertyIds,
    entries: referenceEntries(ctx, entryRows(ctx, places.slice(0, limit))),
    total: places.length,
  }))
  // On a place's own page, the notes made there come first (docs/plans/map-section.md, part 2).
  if (!withMade) return sections
  const made = madeHereCount(ctx, blockId)
  if (made === 0) return sections
  return [{ name: MADE_HERE, made: true, propertyIds: [], entries: placementEntries(ctx, madeHerePlacements(ctx, blockId, 0, limit)), total: made }, ...sections]
}

/** "Mentioned in": each place of a block whose text links to the block, as its count reads them (EA5). */
function mentionsSql(): string {
  // The links come first (CROSS JOIN keeps that order): ordered by when each
  // changed, SQLite would rather walk every block in that order and look
  // each up. Different blocks only: clones (which share block_id and
  // resolve through the placements table) are "Cloned in". A pin in
  // Favorites is a sidebar affordance, no reference, and a mentioning
  // block's Library entry counts only when the block lives nowhere else
  // (docs/plans/library-home-clones.md, D3).
  return `FROM block_links l
         CROSS JOIN blocks b ON b.id = l.source_id
         JOIN placements p ON p.block_id = b.id
         WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block'
         AND b.id != ?
         AND b.id NOT IN (SELECT block_id FROM trash)
         AND ${notCode('b')}
         AND ${LISTED_MENTION_SQL}`
}

/** "Mentioned in" from `offset`, newest edit first, `limit` of them, and how many it lists: a window in SQL (EA10). */
function mentionsPage(ctx: Ctx, blockId: string, offset: number, limit: number, counted?: number): { rows: MentionRow[]; total: number } {
  const total = counted ?? pluckGet<number>(ctx, `SELECT COUNT(*) ${mentionsSql()}`, blockId, blockId) ?? 0
  const from = Math.max(0, Math.min(Math.floor(offset), total))
  const places = pluckAll<string>(
    ctx,
    `SELECT p.id ${mentionsSql()} ORDER BY b.updated_at DESC, p.id LIMIT ? OFFSET ?`,
    blockId,
    blockId,
    Math.max(0, Math.floor(limit)),
    from,
  )
  return { rows: entryRows(ctx, places), total }
}

export function getBlockReferences(
  ctx: Ctx,
  blockId: string,
  mentionsLimit: number,
  mentionsOffset: number,
  clonesLimit: number,
  clonesOffset: number,
  propertyLimit: number,
  propertyOffset: number,
  currentParentId: string | null,
): BlockReferences {
  // --- 1. Mentions: every place of a block whose text links to it, the
  // page asked for read in SQL (EA10). ---
  const mentions = mentionsPage(ctx, blockId, mentionsOffset, mentionsLimit)

  // --- 2. Clones: every other placement of this same block, surfaced
  // as the *parent* it lives under (not the clone itself, which the
  // hoisted view already shows). Two clones sharing a parent collapse
  // to one entry; the breadcrumb stops at the grandparent so the parent
  // can render as an OutlineItem. Skip when the cloned block itself is
  // trashed — its placements are orphan rows the org file no longer
  // carries, and surfacing them produces phantom "Cloned in" entries.
  const blockTrashed = countOr(ctx, 0, 'SELECT COUNT(*) FROM trash WHERE block_id = ?', blockId)

  const fieldsParents = new Set(
    pluckAll<string>(
      ctx,
      `SELECT parent_id FROM placements WHERE block_id = ? AND ${IN_FIELDS_SQL}`,
      blockId,
    ),
  )
  const cloneParentIds: (string | null)[] =
    blockTrashed > 0
      ? []
      : pluckAll<string | null>(
          ctx,
          `SELECT parent_id FROM placements
         WHERE block_id = ?
         ORDER BY created_at ASC`,
          blockId,
        )
          // Exclude the placement the user is currently viewing through —
          // otherwise the hoisted location would appear in its own list.
          .filter((pid) => pid !== currentParentId)
          // Pinning the block adds a placement under Favorites, but pins
          // are a sidebar affordance — never surface them as a clone.
          .filter((pid) => pid !== FAVORITES_BLOCK_ID)
          // Nor the Library entry, which filing makes
          // (docs/plans/library-home-clones.md, D3).
          .filter((pid) => pid !== LIBRARY_BLOCK_ID)
          // Nor a tag's Fields, for a property: "Used by tags" lists it.
          .filter((pid) => pid === null || !fieldsParents.has(pid))

  // Dedup parent ids while preserving order.
  const seenParents = new Set<string>()
  const uniqueParentIds: string[] = cloneParentIds
    .filter((pid): pid is string => pid !== null)
    .filter((pid) => {
      if (seenParents.has(pid)) return false
      seenParents.add(pid)
      return true
    })
    // Skip placements directly under root — they have no parent block
    // to render as an outline item.
    .filter((pid) => pid !== ROOT_BLOCK_ID)

  // Each parent as a row at its canonical placement; its counts and marks
  // come with the rest of the entries (`completeRows`).
  const parents: ParentRow[] = []
  for (const pid of uniqueParentIds) {
    // Skip if the parent block is trashed.
    const trashed = countOr(ctx, 0, 'SELECT COUNT(*) FROM trash WHERE block_id = ?', pid)
    if (trashed > 0) {
      continue
    }
    const parentBlockRow = rawGet(
      ctx,
      'SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?',
      pid,
    ) as [string, string, string | null, number, number, string | null] | undefined
    if (parentBlockRow === undefined) {
      continue
    }
    const parentBlock = toBlock({
      id: parentBlockRow[0],
      content: parentBlockRow[1],
      type: parentBlockRow[2],
      kind: parentBlockRow[5],
      created_at: parentBlockRow[3],
      updated_at: parentBlockRow[4],
      template_tag: null,
    })
    const canonical = pickCanonicalPlacement(ctx, pid)
    if (canonical === null) {
      continue
    }
    parents.push({
      parent: { block: parentBlock, placement: canonical, placementCount: 0, referenceCount: 0 },
      grandparentId: canonical.parentId,
    })
  }

  const mentionedInTotal = mentions.total
  const clonedInTotal = parents.length

  // --- 3. Apply pagination ---
  const parentsPage = paginate(parents, clonesOffset, clonesLimit)

  // --- 4. Property references. Anchor each property-holding block to
  // its canonical placement (Library if present, else oldest) so a
  // block with multiple clones produces one entry, not one per clone.
  // A holder whose value holds a pill of the block beside text is listed
  // under that property too (O5): "Directed by @Chen Ka-wing" on the film.
  //
  // Binding order follows the SQL text, not the original argument order:
  // the Library id appears first (inside the canonical-placement
  // subquery), then the target block id, once for the direct reference and
  // twice for `VALUE_BLOCKS_MENTIONING_SQL`, then a day's date, twice: a
  // day lists the Date values it falls in, matched by date
  // (docs/plans/datetime.md, DT1).
  // The holders of a field with an inverse name are listed in its section
  // under the block's Properties (`getInverseRelations`), not here.
  const refs = holderRefs(ctx, blockId)
  const sections = sectionsOf(ctx, refs)
  const allProps = refs.filter((_, i) => sections[i] === null)

  // Group by property name, each group's page built for it alone.
  const propGroups: Array<[name: string, propertyId: string, places: string[]]> = []
  for (const row of allProps) {
    const group = propGroups.find((g) => g[0] === row.key)
    if (group !== undefined) group[2].push(row.placementId)
    else propGroups.push([row.key, row.propertyId, [row.placementId]])
  }
  const propPages = propGroups.map(([, , places]) => entryRows(ctx, paginate(places, propertyOffset, propertyLimit)))

  // --- 5. Build ancestor paths for all paginated results.
  // Mentions and property entries breadcrumb to their placement.parentId.
  // Cloned-in entries breadcrumb to the *grandparent* — the parent's own
  // canonical placement parent — since the parent itself is rendered as
  // an OutlineItem below the breadcrumb. A Library entry or a pin there
  // starts the path where the node lives instead (`pathParentId`).
  const allParentIds: (string | null)[] = [
    ...mentions.rows.map((r) => pathParentId(ctx, r.block.id, r.placement.parentId)),
    ...parentsPage.map((p) => pathParentId(ctx, p.parent.block.id, p.grandparentId)),
    ...propPages.flatMap((rows) => rows.map((r) => pathParentId(ctx, r.block.id, r.placement.parentId))),
  ]

  const ancestorMap = buildAncestorPaths(ctx, allParentIds)

  // --- 6. Assemble result ---
  const toRefEntry = (fts: MentionRow, ancestors: Map<string, AncestorEntry[]>): ReferenceEntry => {
    const pid = pathParentId(ctx, fts.block.id, fts.placement.parentId)
    const anc = (pid !== null ? ancestors.get(pid) : undefined) ?? []
    return {
      block: fts.block,
      placement: fts.placement,
      placementCount: fts.placementCount,
      referenceCount: fts.referenceCount,
      ancestors: anc,
    }
  }

  const mentionedIn: ReferenceEntry[] = mentions.rows.map((r) => toRefEntry(r, ancestorMap))

  const clonedIn: ClonedInEntry[] = parentsPage.map((p) => {
    const gid = pathParentId(ctx, p.parent.block.id, p.grandparentId)
    const anc = (gid !== null ? ancestorMap.get(gid) : undefined) ?? []
    return {
      parent: p.parent,
      clonedBlockId: blockId,
      ancestors: anc,
    }
  })

  const appearsAsProperty: PropertyReferenceGroup[] = propGroups.map(([name, pid, places], g) => {
    const total = places.length
    const entries: ReferenceEntry[] = propPages[g]!.map((pr) => {
      const parentId = pathParentId(ctx, pr.block.id, pr.placement.parentId)
      const anc = (parentId !== null ? ancestorMap.get(parentId) : undefined) ?? []
      return {
        block: pr.block,
        placement: pr.placement,
        placementCount: pr.placementCount,
        referenceCount: pr.referenceCount,
        ancestors: anc,
      }
    })
    return { propertyName: name, propertyId: pid, entries, total }
  })

  // --- 7. Tag blocks whose schema includes this block as a property ---
  const usedByTags: ReferenceEntry[] = (
    rawAll(
      ctx,
      'SELECT DISTINCT t.id, t.content, t.type, t.kind, t.created_at, t.updated_at, ' +
        '       pl.id, pl.block_id, pl.parent_id, pl.position, pl.created_at, pl.is_reference ' +
        'FROM tag_properties tp ' +
        'JOIN placements pl ON pl.parent_id = ? ' +
        'JOIN blocks t ON t.id = pl.block_id AND t.content = tp.tag ' +
        'WHERE tp.property_id = ? AND t.id NOT IN (SELECT block_id FROM trash) ' +
        'ORDER BY t.content ASC',
      TAGS_BLOCK_ID,
      blockId,
    )
  ).map((r) => ({
    block: toBlock({
      id: r[0] as string,
      content: r[1] as string,
      type: r[2] as string | null,
      kind: r[3] as string | null,
      created_at: r[4] as number,
      updated_at: r[5] as number,
    }),
    placement: toPlacement({
      id: r[6] as string,
      block_id: r[7] as string,
      parent_id: r[8] as string | null,
      position: r[9] as string,
      created_at: r[10] as number,
      is_reference: r[11] as number,
    }),
    placementCount: 1,
    referenceCount: 0,
    // A tag block's ancestor is the Tags anchor, and the entry needs it:
    // the bullet hoists along `ancestors`, so an empty list lands nowhere.
    ancestors: [{ blockId: TAGS_BLOCK_ID, content: 'Tags' }],
  }))

  // --- 8. Tags that extend this one (T7), when this block is a tag ---
  const extendedBy: ReferenceEntry[] = (
    rawAll(
      ctx,
      'SELECT t.id, t.content, t.type, t.kind, t.created_at, t.updated_at, ' +
        '       pl.id, pl.block_id, pl.parent_id, pl.position, pl.created_at, pl.is_reference ' +
        'FROM tag_extends e ' +
        'JOIN blocks t ON t.id = e.tag_id ' +
        'JOIN placements pl ON pl.block_id = t.id AND pl.parent_id = ? ' +
        "WHERE e.parent_id = ? AND t.content != '' AND t.id NOT IN (SELECT block_id FROM trash) " +
        'ORDER BY pl.position ASC',
      TAGS_BLOCK_ID,
      blockId,
    )
  ).map((r) => ({
    block: toBlock({
      id: r[0] as string,
      content: r[1] as string,
      type: r[2] as string | null,
      kind: r[3] as string | null,
      created_at: r[4] as number,
      updated_at: r[5] as number,
    }),
    placement: toPlacement({
      id: r[6] as string,
      block_id: r[7] as string,
      parent_id: r[8] as string | null,
      position: r[9] as string,
      created_at: r[10] as number,
      is_reference: r[11] as number,
    }),
    placementCount: 1,
    referenceCount: 0,
    ancestors: [{ blockId: TAGS_BLOCK_ID, content: 'Tags' }],
  }))

  // --- 9. The clippings of the PDF this block holds (MD2b), wherever they
  // are: every quote block whose `:NOTER_DOCUMENT:` names the PDF, and the
  // quote blocks with a place under this block that name none, from before
  // a clipping carried its PDF. Each as its row at its first place, in page
  // order. ---
  const CLIP_COLUMNS =
    'SELECT DISTINCT q.id, q.content, q.type, q.kind, q.created_at, q.updated_at, ' +
    '       pl.id, pl.block_id, pl.parent_id, pl.position, pl.created_at, pl.is_reference, ' +
    '       q.clip_place, q.clip_document, (SELECT COUNT(*) FROM placements WHERE block_id = q.id) ' +
    'FROM blocks q ' +
    'JOIN placements pl ON pl.id = (SELECT id FROM placements WHERE block_id = q.id ORDER BY created_at ASC, rowid ASC LIMIT 1) '
  const placeOf = (r: unknown[]) => noterPage(r[12] as string | null) ?? { page: Number.MAX_SAFE_INTEGER, top: null, left: null }
  const inPageOrder = (rows: unknown[][]) => rows.sort((a, b) => {
    const pa = placeOf(a)
    const pb = placeOf(b)
    return pa.page - pb.page || (pa.top ?? 0) - (pb.top ?? 0)
  })
  const entriesOf = (rows: unknown[][]): ReferenceEntry[] => {
    const ancestorsOf = buildAncestorPaths(ctx, rows.map((r) => r[8] as string | null))
    return rows.map((r) => {
      const pid = pathParentId(ctx, r[0] as string, r[8] as string | null)
      return {
        block: toBlock({
          id: r[0] as string,
          content: r[1] as string,
          type: r[2] as string | null,
          kind: r[3] as string | null,
          created_at: r[4] as number,
          updated_at: r[5] as number,
          clip_place: r[12] as string | null,
          clip_document: r[13] as string | null,
        }),
        placement: toPlacement({
          id: r[6] as string,
          block_id: r[7] as string,
          parent_id: r[8] as string | null,
          position: r[9] as string,
          created_at: r[10] as number,
          is_reference: r[11] as number,
        }),
        placementCount: r[14] as number,
        referenceCount: 0,
        ancestors: (pid !== null ? ancestorsOf.get(pid) : undefined) ?? [],
      }
    })
  }
  const own = ctx.db.prepare('SELECT content, kind, clip_document FROM blocks WHERE id = ?').get(blockId) as
    { content: string; kind: string | null; clip_document: string | null } | undefined
  const pdfPaths = [...(own?.content ?? '').matchAll(/\[\[file:([^\]\n]+?\.pdf)\]/giu)].map((m) => m[1]!)
  const clippings = entriesOf(
    pdfPaths.length === 0
      ? []
      : inPageOrder(rawAll(
          ctx,
          CLIP_COLUMNS +
            `WHERE q.kind = '${QUOTE_KIND}' AND q.clip_place IS NOT NULL AND q.id NOT IN (SELECT block_id FROM trash) ` +
            `AND (q.clip_document IN (${pdfPaths.map(() => '?').join(', ')}) ` +
            '     OR (q.clip_document IS NULL AND EXISTS (SELECT 1 FROM placements WHERE block_id = q.id AND parent_id = ?))) ' +
            'ORDER BY q.created_at ASC',
          ...pdfPaths,
          blockId,
        )),
  )

  // --- 9b. A clipping's own page (your answer of 2026-11-13): the rows
  // holding the PDF it was clipped from, as Clipped from, each at its first
  // place, by when it was made; then the other clippings of the same PDF in
  // page order, as the PDF's page lists them. Read by its
  // `:NOTER_DOCUMENT:`, so a copy of a clipping lists the same; the rows by
  // the links index, a lookup. ---
  const clipDocument = own?.kind === QUOTE_KIND ? own.clip_document : null
  const clippedFrom = entriesOf(
    clipDocument === null
      ? []
      : rawAll(
          ctx,
          CLIP_COLUMNS +
            "WHERE q.id IN (SELECT source_id FROM block_links WHERE target = ? AND kind = 'file' AND source_kind = 'block') " +
            `AND q.id NOT IN (SELECT block_id FROM trash) AND q.kind IS NOT '${QUOTE_KIND}' ` +
            'ORDER BY q.created_at ASC, q.id ASC',
          clipDocument,
        ),
  )
  const otherClippings = entriesOf(
    clipDocument === null
      ? []
      : inPageOrder(rawAll(
          ctx,
          CLIP_COLUMNS +
            `WHERE q.clip_document = ? AND q.kind = '${QUOTE_KIND}' AND q.clip_place IS NOT NULL AND q.id <> ? ` +
            'AND q.id NOT IN (SELECT block_id FROM trash) ' +
            'ORDER BY q.created_at ASC',
          clipDocument,
          blockId,
        )),
  )

  // --- 10. Every entry as a row its list brought (EA6), in one read: an
  // entry reads nothing for itself as it mounts. ---
  completeRows(ctx, [
    ...mentionedIn,
    ...clonedIn.map((c) => c.parent),
    ...appearsAsProperty.flatMap((g) => g.entries),
    ...usedByTags,
    ...extendedBy,
    ...clippings,
    ...clippedFrom,
    ...otherClippings,
  ])

  return {
    mentionedIn,
    mentionedInTotal,
    clonedIn,
    clonedInTotal,
    appearsAsProperty,
    usedByTags,
    extendedBy,
    clippings,
    clipDocument,
    clippedFrom,
    otherClippings,
  }
}

/**
 * Whether one of `ids` is an unlinked mention of `blockId` now, or is the
 * page itself, whose names are what the list looks for: a pause reads the
 * list again only then, or when one of them is listed, which the window
 * knows (EA9, docs/plans/ea9-semantic-index-by-change.md, §4). Today's
 * names and texts, as `getUnlinkedMentions` reads them.
 */
export function mentionsUnlinked(ctx: Ctx, blockId: string, ids: readonly string[]): boolean {
  if (ids.length === 0) return false
  if (ids.includes(blockId)) return true
  return (unlinkedAmong(ctx, blockId)?.(ids).size ?? 0) > 0
}

/**
 * Unlinked mentions' rule for `blockId`'s page, to ask of rows: of `ids`,
 * the ones the list holds, their text naming the page as the list's query
 * asks of the index, with no link to it. Rows in the Trash are the
 * caller's to leave out. Null when the page lists none: a tag's, a
 * field's, or one with no name of 4 bytes. Related asks it of the rows it
 * would list, since the page shows those already
 * (`docs/plans/related-blocks.md`, RB1b).
 */
export function unlinkedAmong(ctx: Ctx, blockId: string): ((ids: readonly string[]) => Set<string>) | null {
  if (isTagBlock(ctx, blockId) || isPropertyDefinition(ctx.db, blockId)) return null
  const match = mentionMatch(ctx, blockId)
  if (match === null) return null
  const linkedMarker = `[[id:${blockId}]`
  return (ids) => {
    const found = new Set<string>()
    if (ids.length === 0) return found
    const rows = statement(
      ctx.db,
      `SELECT b.id, b.content FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND b.id != ? AND ${notCode('b')}
         AND b.id NOT IN (SELECT id FROM property_definitions)`,
      { raw: true },
    ).all(JSON.stringify(ids), blockId) as Array<[string, string]>
    // The rule the list's query asks of the index, asked of each row's text.
    for (const [id, content] of rows) {
      if (content.includes(linkedMarker)) continue
      if (namesOutsideLinks(content, match.names)) found.add(id)
    }
    return found
  }
}

export function getUnlinkedMentions(
  ctx: Ctx,
  blockId: string,
  limit: number,
  offset: number,
): UnlinkedMentions {
  const places = unlinkedPlaces(ctx, blockId)
  const from = Math.max(0, Math.min(Math.floor(offset), places.length))
  return { entries: referenceEntries(ctx, entryRows(ctx, places.slice(from, from + Math.max(0, Math.floor(limit))))), total: places.length }
}

/**
 * "Unlinked mentions": the places of the blocks whose text names the block
 * as a whole word, with no link to it yet, newest edit first. Light (EA10):
 * the matches' ids and texts, which the total needs; a page builds its own
 * rows (`entryRows`).
 */
function unlinkedPlaces(ctx: Ctx, blockId: string): string[] {
  // A tag's or a field's name is schema, so its page lists no unlinked
  // mentions (TASKS.md, 2026-09-30): the #task page listed every row that
  // says "task", and a field's page every row that says "status". A tag
  // page has "Tagged with this" for what carries it, and a field's page
  // "Used by tags" for the tags that bind it.
  if (isTagBlock(ctx, blockId) || isPropertyDefinition(ctx.db, blockId)) return []

  // 1. The names to look for: the block's text with its links as their
  // labels, and its other names (docs/plans/other-names.md).
  requireRow(pluckGet<string>(ctx, 'SELECT content FROM blocks WHERE id = ?', blockId))
  // Each must be >= 4 bytes. Measured in UTF-8 bytes, not characters, so a
  // two-character CJK title clears the bar exactly as it did before.
  const match = mentionMatch(ctx, blockId)
  if (match === null) return []

  // 2. The rows whose text holds one of them, its words whole and in order,
  // by the one full-text index (S5): a link there reads as its label. A
  // field's name is schema, never a mention of a node: a definition named
  // "pessoas" came in once per place it has (under Properties, and its
  // binding in each tag's Fields) as an unlinked mention of "Pessoas".
  const linkedMarker = `[[id:${blockId}]`
  const rows = rawAll(
    ctx,
    `SELECT p.id, b.content
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM search_words WHERE search_words MATCH ?)
         AND b.id != ?
         AND b.id NOT IN (SELECT block_id FROM trash)
         AND b.id NOT IN (SELECT id FROM property_definitions)
         AND ${notCode('b')}
         AND ${LISTED_MENTION_SQL}
         ORDER BY b.updated_at DESC, p.id`,
    match.query,
    blockId,
  ) as Array<[string, string]>

  // 3. Those with no formal link to the block yet.
  // And a name outside every link and address: inside one, "Link this" has
  // nowhere to put the link.
  return rows.filter(([, content]) => !content.includes(linkedMarker) && namesOutsideLinks(content, match.names)).map(([place]) => place)
}

/**
 * Whether `content` says one of `names` (as words, whole and in order) at a
 * place a link can go: outside every link and address (`linkSpans`), the
 * spans `linkUnlinkedMention` skips too. A text with none reads as it is.
 */
function namesOutsideLinks(content: string, names: readonly string[][]): boolean {
  const words = searchText(blankLinkSpans(content), null).split(' ')
  return names.some((name) => holdsInOrder(words, name))
}

/**
 * The names an unlinked mention looks for (docs/plans/other-names.md): the
 * block's text as a label reads it and its other names, each of 4 bytes or
 * more, measured in UTF-8 bytes, so a two-character CJK title clears the bar;
 * as their words, and the full-text query for any of them in a row's text,
 * whole and in order. Null when the block has none.
 */
function mentionMatch(ctx: Ctx, blockId: string): { names: string[][]; query: string } | null {
  const names = nodeNames(ctx.db, blockId)
    .filter((n) => Buffer.byteLength(n, 'utf8') >= 4)
    .map(searchWords)
    .filter((words) => words.length > 0)
  if (names.length === 0) return null
  return { names, query: `{text} : (${names.map((words) => ftsQuote(words.join(' '))).join(' OR ')})` }
}

// --- a list of entries by window (EA10, docs/plans/ea10-long-lists-by-window.md, §2) ---

// Each takes a call's windows of one list together, so the list's length,
// or its entries' places, are read once however many windows it holds.

/** "Mentioned in"'s windows, each its entries from its start, with the list's length. */
export function readMentionsWindows(ctx: Ctx, blockId: string, windows: readonly WindowAsked[]): Array<ListWindow<ReferenceEntry>> {
  const total = pluckGet<number>(ctx, `SELECT COUNT(*) ${mentionsSql()}`, blockId, blockId) ?? 0
  return windows.map(([start, count]) => {
    const { rows } = mentionsPage(ctx, blockId, start, count, total)
    return { length: total, start: Math.max(0, Math.min(Math.floor(start), total)), rows: referenceEntries(ctx, rows) }
  })
}

/** "Appears as" the field named `name`, by window. */
export function readFieldWindows(ctx: Ctx, blockId: string, name: string, windows: readonly WindowAsked[]): Array<ListWindow<ReferenceEntry>> {
  return placesWindows(ctx, fieldPlaces(ctx, blockId, name), windows)
}

/** A named section of `blockId`, by window: none when it has no such section. */
export function readNamedWindows(ctx: Ctx, blockId: string, name: string, windows: readonly WindowAsked[]): Array<ListWindow<ReferenceEntry>> {
  return placesWindows(ctx, namedSections(ctx, blockId).find((section) => section.name === name)?.places ?? [], windows)
}

/** "Unlinked mentions", by window. */
export function readUnlinkedWindows(ctx: Ctx, blockId: string, windows: readonly WindowAsked[]): Array<ListWindow<ReferenceEntry>> {
  return placesWindows(ctx, unlinkedPlaces(ctx, blockId), windows)
}

// --- ancestor path for a single block --------------------------------------

export function getBlockAncestors(ctx: Ctx, blockId: string): string[] {
  // Refuse to walk into a trashed block — the block may still satisfy
  // FK constraints in the placements table, so navigation would yield a
  // visible page for content the user has already deleted.
  const isTrashed =
    (pluckGet<number>(ctx, 'SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?)', blockId) ?? 0) !==
    0
  if (isTrashed) {
    throw AppError.notFound(blockId)
  }

  const path: string[] = []
  let currentId = blockId

  for (let i = 0; i < 15; i += 1) {
    // Prefer the Library placement when the block has more than one,
    // so hoisting from a non-canonical context (e.g. a property field)
    // still yields the same breadcrumb trail as hoisting from Library.
    const parentId =
      pluckGet<string | null>(
        ctx,
        `SELECT parent_id FROM placements
                 WHERE block_id = ?
                 ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
                 LIMIT 1`,
        currentId,
        LIBRARY_BLOCK_ID,
      ) ?? null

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
  return (
    (pluckGet<number>(ctx, 'SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)', blockId, LIBRARY_BLOCK_ID) ?? 0) !== 0
  )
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
  const parent = parents[0]!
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

function walkAncestors(ctx: Ctx, startId: string): string[] {
  const path: string[] = []
  let current = startId
  for (let i = 0; i < 15; i += 1) {
    const parent =
      pluckGet<string | null>(
        ctx,
        `SELECT parent_id FROM placements
                     WHERE block_id = ?
                     ORDER BY (parent_id = ?) DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC
                     LIMIT 1`,
        current,
        LIBRARY_BLOCK_ID,
      ) ?? null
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

function fetchAncestorEntries(ctx: Ctx, ids: string[]): AncestorEntry[] {
  return ids.map((id) => ({
    blockId: id,
    content: pluckGet<string>(ctx, 'SELECT content FROM blocks WHERE id = ?', id) ?? '',
  }))
}

export function getBlockBreadcrumbs(ctx: Ctx, blockId: string): BlockBreadcrumbs {
  const isTrashed =
    (pluckGet<number>(ctx, 'SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?)', blockId) ?? 0) !==
    0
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

  // Orphan block — fall back to the owner of the property field
  // referencing it. This is the case the user sees when hoisting a value
  // that was created inline in a property field (no Library placement).
  const ownerRow = rawGet(
    ctx,
    `SELECT bp.block_id
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE bpv.ref_block_id = ?
             LIMIT 1`,
    blockId,
  ) as [string] | undefined

  if (ownerRow !== undefined) {
    const ownerId = ownerRow[0]
    const ownerTrashed =
      (pluckGet<number>(ctx, 'SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?)', ownerId) ??
        0) !== 0
    if (!ownerTrashed) {
      const breadcrumbs = walkAncestors(ctx, ownerId)
      breadcrumbs.push(ownerId)
      return {
        ancestors: breadcrumbs,
        ancestorEntries: fetchAncestorEntries(ctx, breadcrumbs),
      }
    }
  }

  return { ancestors: [], ancestorEntries: [] }
}

// --- pinned (Favorites) — sidebar quick-access -----------------------------

export function pinBlock(ctx: Ctx, blockId: string): Placement {
  const now = nowMs()

  if (isAnchorId(blockId)) {
    throw AppError.invalidInput('anchor blocks cannot be pinned')
  }

  const exists =
    (pluckGet<number>(
      ctx,
      'SELECT EXISTS(SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash))',
      blockId,
    ) ?? 0) !== 0
  if (!exists) {
    throw AppError.notFound(blockId)
  }

  const existing = rawGet(
    ctx,
    'SELECT id, block_id, parent_id, position, created_at, is_reference ' +
      'FROM placements WHERE block_id = ? AND parent_id = ?',
    blockId,
    FAVORITES_BLOCK_ID,
  ) as [string, string, string | null, string, number, number] | undefined
  if (existing !== undefined) {
    return toPlacement({
      id: existing[0],
      block_id: existing[1],
      parent_id: existing[2],
      position: existing[3],
      created_at: existing[4],
      is_reference: existing[5],
    })
  }

  const childCount = countOr(
    ctx,
    0,
    'SELECT COUNT(*) FROM placements WHERE parent_id = ?',
    FAVORITES_BLOCK_ID,
  )
  const position = indexToKey(childCount)
  const placementId = randomUUID()

  ctx.db
    .prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(placementId, blockId, FAVORITES_BLOCK_ID, position, now)

  ctx.requestOrgSync()

  return {
    id: placementId,
    blockId,
    parentId: FAVORITES_BLOCK_ID,
    position,
    createdAt: now,
    // Pin is a categorization/sidebar entry, not a reference.
    isReference: false,
  }
}

export function unpinBlock(ctx: Ctx, blockId: string): void {
  ctx.db
    .prepare('DELETE FROM placements WHERE block_id = ? AND parent_id = ?')
    .run(blockId, FAVORITES_BLOCK_ID)

  ctx.requestOrgSync()
}

// b.id, b.content, b.type, b.created_at, b.updated_at,
// p.id, p.block_id, p.parent_id, p.position, p.created_at,
// placement_count, prop_value_refs, b.kind, tags_csv
type PinnedRow = [...JoinedRow, string | null]

export function getPinnedBlocks(ctx: Ctx): BlockWithPlacement[] {
  const rows = rawAll(
    ctx,
    `SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind,
                (SELECT GROUP_CONCAT(tag, char(31)) FROM block_tags WHERE block_id = b.id) AS tags_csv
         FROM placements p
         JOIN blocks b ON b.id = p.block_id
         WHERE p.parent_id = ?
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC`,
    FAVORITES_BLOCK_ID,
  ) as PinnedRow[]

  const items: BlockWithPlacement[] = rows.map((row) => {
    const placementCount = row[10]
    const propValueRefs = row[11]
    return {
      block: toBlock({
        id: row[0],
        content: row[1],
        type: row[2],
        kind: row[12],
        created_at: row[3],
        updated_at: row[4],
        template_tag: null,
      }),
      placement: toPlacement({
        id: row[5],
        block_id: row[6],
        parent_id: row[7],
        position: row[8],
        created_at: row[9],
        // Pinned-blocks listing — reify rule isn't reachable from sidebar.
        is_reference: 0,
      }),
      placementCount,
      propValueRefCount: propValueRefs,
      referenceCount: placementCount + propValueRefs,
      tags: splitTags(row[13]),
      ancestors: [],
    }
  })

  // Each pin is a row of the sidebar's outline (R4), its block whole and
  // its view with it, as a list of entries brings them.
  completeRows(ctx, items)
  // A calendar year, month or day reads its date by where it sits
  // (`getBlockRole`), so a pinned one carries its chain; the calendar's
  // blocks never move, so no landing has to follow it.
  for (const item of items) {
    if (isCalendarBlock(ctx.db, item.block.id)) item.ancestors = fetchAncestorEntries(ctx, walkAncestors(ctx, item.block.id))
  }
  return items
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
    'SELECT COUNT(*) FROM placements WHERE parent_id IN (SELECT value FROM json_each(?)) ' +
      'AND block_id NOT IN (SELECT block_id FROM trash)',
    { pluck: true },
  ).get(ids) as number
  const values = statement(
    ctx.db,
    'SELECT COUNT(*) FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id ' +
      'WHERE bp.block_id IN (SELECT value FROM json_each(?))',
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

