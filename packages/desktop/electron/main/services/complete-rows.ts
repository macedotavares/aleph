// A row's facts in a batch: its mentions, its unlisted places, its tags'
// carriers, whether it is a clone, and the rows a list gets back whole
// (docs/plans/split-placements.md, seam 5). No count here takes a row of a
// node someone else shared that the person hasn't placed
// (`./shared-placed.ts`).

import {
  LIBRARY_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  type ReferenceParts,
  type RowFacts,
  type BlockWithPlacement,
  type Block,
} from '@aleph/shared'
import { FIELDS_KIND, OPTIONS_KIND, SHARED_BLOCK_ID, TEMPLATE_KIND } from '@aleph/org'
import { builtSql, toBlock, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { countOr, rawAll, rawGet } from './sql-rows.js'
import { UNDER_SHARED_SQL, leavesOut, leftOutOfReferences, unplacedRows } from './shared-placed.js'
import { notCode } from './code-blocks.js'
import { batchPlaceCounts, cloneRule, linkOnlyRow, placesAt, shownPlaceCounts, type PlaceCount } from './clone-rule.js'
import { tagCarrierCounts } from './kept-counts.js'
import { isFileable } from './library-filing.js'
import { attachViews } from './views.js'
import { attachRowFacts } from './row-facts.js'
import { VALUE_BLOCKS_MENTIONING_SQL, fieldCount, fieldCountSql } from './node-places.js'

// GROUP_CONCAT(tag, char(31)) — unit separator, chosen because it can't
// occur inside a tag name.
const TAG_SEPARATOR = '\u001f'

/**
 * The tags the block `id` carries, as one string for `splitTags`, in name order, as `getBlockTags` reads them. A
 * bare GROUP_CONCAT leaves the order to the plan, and with the `implied` filter the plan walks the table in the
 * order the tags were added: a row showed its tags in that order until its next read put them by name (#1719).
 */
export const tagsCsvSql = (id: string): string => `(SELECT GROUP_CONCAT(tag, char(31) ORDER BY tag) FROM block_tags WHERE block_id = ${id} AND implied = 0)`

export function splitTags(csv: string | null): string[] {
  return csv === null ? [] : csv.split(TAG_SEPARATOR)
}

// --- mention counting ------------------------------------------------------

/**
 * Count placements of other (non-trashed) blocks whose content links to
 * `blockId` via `[[id:…]]`. Each placement contributes one — a clone of
 * a mentioning block counts as a separate occurrence, matching what the
 * "Mentioned in" panel displays. A Library entry doesn't count, since
 * filing makes it (docs/plans/library-home-clones.md, D3), unless the
 * mentioning block lives nowhere else. A value holding a pill of `blockId` beside
 * text counts one for its (non-trashed) holder, matching "Appears as".
 */
export function countBlockMentions(ctx: Ctx, blockId: string, every = false): number {
  const binds = [LIBRARY_BLOCK_ID, blockId, blockId, blockId, blockId]
  const [all, underShared] = rawGet(ctx.db, `SELECT ${mentionCountSql(false)}, ${UNDER_SHARED_SQL}`, ...binds) as [number, number]
  const leftOut = leftOutOfReferences(ctx.db, !every && underShared, blockId)
  if (leftOut.size === 0) return all
  const without = JSON.stringify([...leftOut])
  return countOr(ctx.db, 0, `SELECT ${mentionCountSql(true)}`, LIBRARY_BLOCK_ID, blockId, blockId, without, blockId, blockId, without)
}

/**
 * `countBlockMentions`' two counts as one expression: of the linking blocks'
 * places, and of the values holding a pill. `without` adds to each the
 * condition that the row is none of those bound as a JSON list, the rows
 * References leave out.
 */
function mentionCountSql(without: boolean): string {
  const none = (row: string): string => (without ? ` AND ${row} NOT IN (SELECT value FROM json_each(?))` : '')
  return `(SELECT COALESCE(SUM(MAX(1, n)), 0) FROM (
         SELECT SUM(CASE WHEN p.parent_id = ? THEN 0 ELSE 1 END) AS n
         FROM block_links l
         JOIN blocks b ON b.id = l.source_id
         JOIN placements p ON p.block_id = b.id
         WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block'
         AND b.id != ?
         AND b.id NOT IN (SELECT block_id FROM trash)
         AND ${notCode('b')}${none('b.id')}
         GROUP BY b.id))
       + (SELECT COUNT(*) FROM (${VALUE_BLOCKS_MENTIONING_SQL}) vm
         CROSS JOIN block_property_values bpv ON bpv.ref_block_id = vm.source_id
         JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bp.block_id NOT IN (SELECT block_id FROM trash)${none('bp.block_id')})`
}

/**
 * A placement of a property definition that is no place the user made it:
 * under the Properties anchor, where every definition sits, or under a
 * tag's Fields, Options or Template container. "Cloned in" leaves these
 * out ("Used by tags" lists the tag containers). The row's count keeps the
 * Fields places, since References lists them there (the user's decision of
 * 2026-09-30, kept 2026-11-25). Written for `placements` with no alias.
 */
export const PROPERTY_HOMES_SQL = `(block_id IN (SELECT id FROM property_definitions)
  AND (parent_id = '${PROPERTIES_BLOCK_ID}'
    OR parent_id IN (SELECT id FROM blocks WHERE kind IN ('${FIELDS_KIND}', '${OPTIONS_KIND}', '${TEMPLATE_KIND}'))))`

/**
 * How many of each block's places References never lists: its Library entry,
 * which filing makes and the user never placed
 * (docs/plans/library-home-clones.md, D3), its pin under Favorites, a
 * bookmark the sidebar draws, a shared node's home under Shared, which
 * sharing or joining makes (docs/plans/shared-node.md, D8), and a row or a
 * field of an unplaced node someone else shared. A reference count takes
 * them out, so it counts what the list shows (`cloneParentIds`,
 * ./references.ts): a pinned search node on Home read "1" over an empty
 * References panel, and so did every shared node (backlog #2194).
 */
export function batchUnlistedPlacements(ctx: Ctx, blockIds: string[], every = false): Map<string, number> {
  return new Map([...unlistedPlaces(ctx, blockIds, every)].map(([id, { places, fields }]) => [id, places + fields]))
}

/** `batchUnlistedPlacements`, its rows apart from its fields. */
function unlistedPlaces(ctx: Ctx, blockIds: string[], every = false): Map<string, { places: number; fields: number }> {
  const out = new Map<string, { places: number; fields: number }>()
  if (blockIds.length === 0) return out
  const of = (id: string): { places: number; fields: number } => {
    const held = out.get(id) ?? { places: 0, fields: 0 }
    out.set(id, held)
    return held
  }
  // The ids as one parameter: SQLite takes 32,766, and a list can hold
  // more rows (E18, docs/efficiency-audit.md). A last row with no block says
  // something stands under the Shared node.
  let underShared = false
  for (const [id, n] of rawAll(
    ctx.db,
    `SELECT block_id, COUNT(DISTINCT parent_id) FROM placements
       WHERE parent_id IN (?, ?, ?) AND block_id IN (SELECT value FROM json_each(?)) GROUP BY block_id
     UNION ALL SELECT NULL, 0 WHERE ${UNDER_SHARED_SQL}`,
    LIBRARY_BLOCK_ID,
    FAVORITES_BLOCK_ID,
    SHARED_BLOCK_ID,
    JSON.stringify(blockIds),
  )) {
    if (id === null) underShared = true
    else of(id as string).places += Number(n)
  }
  if (!underShared || every) return out
  const rows = unplacedRows(ctx.db)
  if (rows.size === 0) return out
  const theirs = JSON.stringify([...rows.keys()])
  const asked = JSON.stringify([...new Set(blockIds)])
  // Each `+` has SQLite walk the node's rows, where it would seek every pair of a row and an asked id: 2 ms against 115 for 1,000 of each.
  for (const [target, row, field] of rawAll(
    ctx.db,
    `SELECT block_id, parent_id, 0 FROM placements
       WHERE parent_id IN (SELECT value FROM json_each(?)) AND +block_id IN (SELECT value FROM json_each(?))
     UNION ALL SELECT v.ref_block_id, bp.block_id, 1 FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id
       WHERE bp.block_id IN (SELECT value FROM json_each(?)) AND +v.ref_block_id IN (SELECT value FROM json_each(?))`,
    theirs,
    asked,
    theirs,
    asked,
  ) as Array<[string, string, number]>) {
    if (!leavesOut(rows, row, target)) continue
    of(target)[field === 1 ? 'fields' : 'places'] += 1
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
    ctx.db,
    `SELECT DISTINCT b.id, b.content FROM placements p CROSS JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = ? AND p.block_id IN (SELECT value FROM json_each(?))
        AND b.id NOT IN (SELECT block_id FROM trash)`,
    TAGS_BLOCK_ID,
    JSON.stringify(blockIds),
  ) as Array<[string, string]>
  if (tags.length === 0) return out
  const counts = tagCarrierCounts(
    ctx.db,
    tags.map(([, name]) => name),
  )
  for (const [id, name] of tags) {
    const n = counts.get(name)
    if (n !== undefined && n > 0) out.set(id, n)
  }
  return out
}

/** One placement's block, its parent and whether it is a reference; `undefined` when there is none. */
function placementFacts(ctx: Ctx, placementId: string): { block_id: string; parent_id: string | null; is_reference: number } | undefined {
  return ctx.db.prepare('SELECT block_id, parent_id, is_reference FROM placements WHERE id = ?').get(placementId) as
    | { block_id: string; parent_id: string | null; is_reference: number }
    | undefined
}

/** Whether one placement renders as a clone, by the rule above. */
export function isClonePlacement(ctx: Ctx, placementId: string): boolean {
  const p = placementFacts(ctx, placementId)
  if (p === undefined) return false
  const counts = shownPlaceCounts(ctx, [p.block_id]).get(p.block_id)
  return cloneRule(p.parent_id, p.is_reference === 1, counts)
}

/** Each link-only row among `blockIds` (`linkOnlyRow`), with the node it names. */
export function batchLinkOnlyTargets(ctx: Ctx, blockIds: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  if (blockIds.length === 0) return out
  const rows = rawAll(
    ctx.db,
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
 * (`batchPlaceCounts`), less what this row's saved text gave it. `shown`
 * counts them as a person sees them (`shownPlaceCounts`), for the row's look;
 * what refuses a write asks for every one.
 */
export function otherPlaces(ctx: Ctx, blockId: string, target: string, shown = false): number {
  const counted = (shown ? shownPlaceCounts : batchPlaceCounts)(ctx, [target]).get(target)
  const own = rawAll(
    ctx.db,
    `SELECT p.parent_id FROM placements p JOIN block_links l ON l.source_id = p.block_id
    JOIN blocks b ON b.id = p.block_id
    WHERE p.block_id = ? AND l.target = ? AND l.kind IN ('id', 'ref') AND l.source_kind = 'block' AND l.sole = 1
      AND p.parent_id IS NOT ? AND p.parent_id IS NOT ? AND p.parent_id NOT IN (SELECT block_id FROM trash)
      AND ${linkOnlyRow('b')}`,
    blockId,
    target,
    LIBRARY_BLOCK_ID,
    FAVORITES_BLOCK_ID,
  ).map(([parent]) => parent as string | null)
  if (counted === undefined) return -own.length
  // Where the row itself stands in a node left out, it counts as that page's rows do.
  return Math.max(...[null, ...own].map((parent) => placesAt(counted, parent))) - own.length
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
  return otherPlaces(ctx, blockId, target, true) + 1 >= 2 ? target : null
}

/**
 * Finish a batch of rows. Reference counts start as placements plus values:
 * add the links mentioning each block and, for a tag, the blocks carrying it
 * (`batchTaggedCounts`), and take out the placements References never
 * lists, its Library entry, its pin and its home under Shared
 * (`batchUnlistedPlacements`). Mark each row a clone or not, by the rule
 * above. The raw placement count is left alone: structure and cleanup still
 * see every placement. Gives each row its facts too, unless `facts` is
 * `later`: a list a view orders gives them in its order (`getChildren`),
 * with the Library entries and pins this returns.
 */
export function finishRows(
  ctx: Ctx,
  rows: Array<{
    block: { id: string }
    placement: { parentId: string | null; isReference?: boolean }
    placementCount: number
    propValueRefCount?: number
    referenceCount: number
    linkedUnseen?: true
    placedUnseen?: true
    isClone?: boolean
    facts?: RowFacts
  }>,
  facts: 'now' | 'later' = 'now',
): ReadonlyMap<string, PlaceCount> {
  const ids = rows.map((r) => r.block.id)
  const unseen = new Set<string>()
  const mentions = batchCountBlockMentions(ctx, ids, unseen)
  const unlisted = batchUnlistedPlacements(ctx, ids)
  const tagged = batchTaggedCounts(ctx, ids)
  const places = shownPlaceCounts(ctx, ids)
  for (const row of rows) {
    row.referenceCount += mentions.get(row.block.id) ?? 0
    row.referenceCount += tagged.get(row.block.id) ?? 0
    row.referenceCount -= unlisted.get(row.block.id) ?? 0
    if (unseen.has(row.block.id)) row.linkedUnseen = true
    const c = places.get(row.block.id)
    if (c?.unseen !== undefined) row.placedUnseen = true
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
// prop_value_refs, built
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
  string | null,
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
            ${tagsCsvSql('b.id')},
            (SELECT COUNT(*) FROM placements WHERE block_id = b.id),
            ${fieldCountSql('b.id')},
            ${builtSql('b.id')}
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
      built: r[17],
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
  attachViews(
    ctx.db,
    rows.map((row) => row.block),
  )
  return rows
}

/** A listing's row, by the clone rule: through the Library entry, as the node's rows read. */
function listedIsClone(placement: { parentId: string | null; isReference?: boolean }, counted: PlaceCount | undefined): boolean {
  return cloneRule(placement.parentId === LIBRARY_BLOCK_ID ? null : placement.parentId, placement.isReference === true, counted)
}

/** Whether a listing's row at `placementId` draws as a clone (`completeRows`). */
export function isListedClonePlacement(ctx: Ctx, placementId: string): boolean {
  const p = placementFacts(ctx, placementId)
  if (p === undefined) return false
  return listedIsClone({ parentId: p.parent_id, isReference: p.is_reference === 1 }, shownPlaceCounts(ctx, [p.block_id]).get(p.block_id))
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
 * `countBlockMentions` counts it. `unseen` takes each target that had a link
 * left out of its count.
 */
export function batchCountBlockMentions(ctx: Ctx, blockIds: string[], unseen?: Set<string>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const id of blockIds) counts.set(id, 0)
  if (blockIds.length === 0) {
    return counts
  }
  const targets = JSON.stringify(blockIds)
  // Each block that links to a target, by its places outside the Library
  // (one at least), and a value's block by the values that hold it.
  // Each row names the row of the outline that links, a block or the holder
  // of a value, and a last one with no target says something stands under
  // the Shared node.
  const rows = rawAll(
    ctx.db,
    `SELECT l.target, MAX(1, SUM(CASE WHEN p.parent_id = ? THEN 0 ELSE 1 END)) AS placement_count, b.id
       FROM block_links l
       JOIN blocks b ON b.id = l.source_id
       JOIN placements p ON p.block_id = b.id
       WHERE l.target IN (SELECT value FROM json_each(?)) AND l.kind = 'id' AND l.source_kind = 'block'
       AND b.id != l.target
       AND b.id NOT IN (SELECT block_id FROM trash)
       AND ${notCode('b')}
       GROUP BY l.target, b.id
     UNION ALL
     SELECT l.target, COUNT(bpv.id), bp.block_id
       FROM block_links l
       JOIN blocks b ON b.id = l.source_id
       JOIN block_property_values bpv ON bpv.ref_block_id = b.id
       JOIN block_properties bp ON bp.id = bpv.property_id
       WHERE l.target IN (SELECT value FROM json_each(?)) AND l.kind = 'id' AND l.source_kind = 'block'
       AND b.id != l.target
       AND b.id NOT IN (SELECT block_id FROM trash)
       AND bp.block_id NOT IN (SELECT block_id FROM trash)
       AND NOT EXISTS (SELECT 1 FROM placements pw WHERE pw.block_id = b.id)
       GROUP BY l.target, b.id, bp.block_id
     UNION ALL SELECT NULL, 0, NULL WHERE ${UNDER_SHARED_SQL}`,
    LIBRARY_BLOCK_ID,
    targets,
    targets,
  ) as Array<[string | null, number, string]>
  const theirs = rows.some(([target]) => target === null) ? unplacedRows(ctx.db) : null
  for (const [target, placementCount, row] of rows) {
    if (target === null) continue
    if (theirs !== null && leavesOut(theirs, row, target)) unseen?.add(target)
    else counts.set(target, (counts.get(target) ?? 0) + placementCount)
  }
  return counts
}

/**
 * What a node's reference count is made of, read on demand for the badge's
 * tooltip: the rows' counts stay one number, and the parts are asked for
 * when a person points at it. They add up to what `finishRows` gives the
 * row as its `referenceCount`.
 */
export function referenceParts(ctx: Ctx, blockId: string): ReferenceParts {
  const placements = countOr(ctx.db, 0, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', blockId)
  const unlisted = unlistedPlaces(ctx, [blockId]).get(blockId)
  return {
    places: placements - (unlisted?.places ?? 0),
    links: batchCountBlockMentions(ctx, [blockId]).get(blockId) ?? 0,
    fields: fieldCount(ctx.db, blockId) - (unlisted?.fields ?? 0),
    tagged: batchTaggedCounts(ctx, [blockId]).get(blockId) ?? 0,
  }
}
