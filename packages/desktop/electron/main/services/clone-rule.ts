// The clone rule, and the places it counts (docs/plans/exact-clones.md,
// revised 2026-11-19: a row is a node or mentions one). One rule, read by
// every surface that draws a row or a value: the window's lists
// (`finishRows`), a row no list brought (`isClonePlacement`), a value's cell
// (`getPlaceCount`), the Library's filing (`library-filing.ts`), the kept
// counts search reads (`kept-counts.ts`) and the phone's snapshot.
//
// Two counts. `batchPlaceCounts` takes every place, and whatever keeps or
// trashes a node by its places asks it. `shownPlaceCounts` is what a person
// sees: it leaves out the places inside a node someone else shared while
// their outline doesn't hold that node (`./shared-placed.ts`).

import type { Database } from 'better-sqlite3'
import { ANCHOR_BLOCK_IDS, FAVORITES_BLOCK_ID, FIELDS_KIND, LIBRARY_BLOCK_ID, OPTIONS_KIND, TAGS_BLOCK_ID, TEMPLATE_KIND, present } from '@aleph/shared'
import { rawAll } from './sql-rows.js'
import { notCode } from './code-blocks.js'
import { calendarBlockSql } from './calendar-blocks.js'
import { keptPlaces } from './kept-counts.js'
import { leavesOut, unplacedRows } from './shared-placed.js'

/**
 * A stand-in, as a SQL condition on the block aliased `alias` (the source of
 * a sole link in `block_links`): a row whose whole text is one link to a
 * node, live, no code, no tag of its own, which would make it a node about
 * the link, and no live row under it. It shows its node whole wherever it
 * stands, so its places are the node's. A link with rows of its own under it
 * is a row that mentions the node: no place, a plain row holding the link
 * (clones-pills-links.md, decision 2, restored 2026-11-19). Its note and its
 * task box are its own.
 */
export const linkOnlyRow = (alias: string): string =>
  `${alias}.id NOT IN (SELECT block_id FROM trash) AND ${notCode(alias)} ` +
  `AND NOT EXISTS (SELECT 1 FROM block_tags lt WHERE lt.block_id = ${alias}.id AND lt.implied = 0) ` +
  `AND NOT EXISTS (SELECT 1 FROM placements lc WHERE lc.parent_id = ${alias}.id AND lc.block_id NOT IN (SELECT block_id FROM trash))`

/**
 * The clone rule (docs/plans/exact-clones.md, revised 2026-11-19: a row is a
 * node or mentions one). A row is a clone when its node has two or more
 * places outside the Library (`batchPlaceCounts`): its rows, the stand-ins
 * naming it, and the fields that hold it. Every row of it is then a clone,
 * the row where it was written included: a pill with a diamond bullet, a
 * word typed beside it or a row nested under it making that row a link of
 * its own. A node's only place is the node, whatever made it. A node never
 * filed (a property definition, an option, a day) keeps the older rule: only
 * its placements made with @ are clones, as a definition's Fields bindings
 * are.
 */
export function cloneRule(parentId: string | null, isReference: boolean, counted: PlaceCount | undefined): boolean {
  if (counted === undefined || parentId === LIBRARY_BLOCK_ID || placesAt(counted, parentId) < 2) return false
  return !counted.apart || isReference
}

/**
 * A node's places, whether the Library files it, and whether it keeps the
 * older rule (`apart`): an anchor, a tag, a field's definition, a Fields or
 * Template container, an option of a field, a year, month or day. Their own
 * rows are where they are made and edited, so only a row made with @ of one
 * is a clone; their values follow the count like any other.
 */
export interface PlaceCount {
  places: number
  filed: boolean
  apart: boolean
  /** The places `shownPlaceCounts` left out of `places`, where it left any: how many, and the rows they stand under. */
  unseen?: { places: number; under: ReadonlySet<string> }
}

/**
 * The places the node's row under `parentId` shows. A row that is itself one
 * of the places left out is read on its own node's page, which reads as any
 * page does: it counts every place, as that page's References do.
 */
export const placesAt = (counted: PlaceCount, parentId: string | null): number =>
  parentId !== null && counted.unseen?.under.has(parentId) === true ? counted.places + counted.unseen.places : counted.places

/**
 * Each block's places outside the Library, and whether it is filed there
 * (docs/plans/exact-clones.md, revised 2026-11-19). A place is one of the
 * block's placements under a live parent, one of a stand-in's (`linkOnlyRow`:
 * a row whose whole text is a link to it, with nothing under it), or a
 * field that holds it, once per value, on a holder out of the Trash. A pin
 * is a bookmark, and the Library entry the node's home, so neither counts.
 * Read from what the index keeps (`block_places`, settled first: EA15b part
 * 9, decision 10), and, for the few placed twice, whether they keep the
 * older rule.
 */
export function batchPlaceCounts(ctx: { db: Database }, blockIds: readonly string[]): Map<string, PlaceCount> {
  return everyPlace(ctx, blockIds).counts
}

/**
 * `batchPlaceCounts` as a person sees it: less the places inside a node
 * someone else shared that their outline holds nowhere, which are in no file
 * of theirs (macedotavares/aleph-backlog#2330). For what a row draws, and
 * never for a guard: a node's last place is judged by every place. Where
 * nothing stands under the Shared node it runs no statement more.
 */
export function shownPlaceCounts(ctx: { db: Database }, blockIds: readonly string[]): Map<string, PlaceCount> {
  const { counts, underShared } = everyPlace(ctx, blockIds)
  const rows = underShared ? unplacedRows(ctx.db) : null
  if (rows === null || rows.size === 0) return counts
  const theirs = JSON.stringify([...rows.keys()])
  const asked = JSON.stringify([...counts].filter(([, c]) => c.places > 0).map(([id]) => id))
  const left = new Map<string, string[]>()
  for (const [target, row] of rawAll(ctx.db, PLACES_INSIDE_SQL, theirs, asked, theirs, asked, theirs, asked) as Array<[string, string]>) {
    if (!leavesOut(rows, row, target)) continue
    const held = left.get(target)
    if (held === undefined) left.set(target, [row])
    else held.push(row)
  }
  for (const [target, under] of left) {
    const counted = present(counts.get(target))
    counts.set(target, { ...counted, places: counted.places - under.length, unseen: { places: under.length, under: new Set(under) } })
  }
  return counts
}

/** For each node with places inside the nodes `unplaced` names, how many: what `shownPlaceCounts` leaves out, asked of every node at once. */
export function unseenPlaceCounts(db: Database, unplaced: ReadonlySet<string>): ReadonlyMap<string, number> {
  const out = new Map<string, number>()
  if (unplaced.size === 0) return out
  const rows = unplacedRows(db, unplaced)
  const theirs = JSON.stringify([...rows.keys()])
  for (const [target, row] of rawAll(db, EVERY_PLACE_INSIDE_SQL, theirs, theirs, theirs) as Array<[string | null, string]>) {
    if (target !== null && leavesOut(rows, row, target)) out.set(target, (out.get(target) ?? 0) + 1)
  }
  return out
}

/** `batchPlaceCounts`, with whether anything stands under the Shared node (`keptPlaces`). */
function everyPlace(ctx: { db: Database }, blockIds: readonly string[]): { counts: Map<string, PlaceCount>; underShared: boolean } {
  const out = new Map<string, PlaceCount>()
  if (blockIds.length === 0) return { counts: out, underShared: false }
  // A block listed twice (a mention with two placements) is counted once,
  // and each has a count, none at first.
  const ids = [...new Set(blockIds)]
  const { kept, underShared } = keptPlaces(ctx.db, ids)
  for (const id of ids) {
    const k = kept.get(id)
    out.set(id, { places: k?.places ?? 0, filed: k?.filed ?? false, apart: false })
  }
  // `block_places` holds every block placed or named by a value. One with
  // neither can still have places: the rows whose whole text is a link to
  // it, read here, by the links' index (a node whose rows were all taken
  // away while a write runs, or one a test leaves so).
  const unkept = ids.filter(id => !kept.has(id))
  if (unkept.length > 0) {
    for (const [target, places] of rawAll(ctx.db, STAND_IN_PLACES_SQL, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID, JSON.stringify(unkept))) {
      present(out.get(target as string)).places += Number(places ?? 0)
    }
  }
  // Which of those placed twice keep the older rule: the rest have none to keep.
  const twice = [...out].filter(([, c]) => c.places >= 2).map(([id]) => id)
  if (twice.length > 0) {
    for (const id of rawAll(ctx.db, APART_SQL, JSON.stringify(twice)).map((r) => r[0] as string)) present(out.get(id)).apart = true
    for (const id of twice) if (ANCHOR_BLOCK_IDS.has(id)) present(out.get(id)).apart = true
  }
  return { counts: out, underShared }
}

/** Of the ids bound as a JSON array, the blocks with homes of their own (`PlaceCount.apart`). */
const APART_SQL = `
  SELECT b.id FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND (
       b.kind IN ('${FIELDS_KIND}', '${TEMPLATE_KIND}')
    OR EXISTS (SELECT 1 FROM property_definitions d WHERE d.id = b.id)
    OR EXISTS (SELECT 1 FROM placements t WHERE t.block_id = b.id AND t.parent_id = '${TAGS_BLOCK_ID}')
    OR EXISTS (SELECT 1 FROM placements o JOIN blocks ol ON ol.id = o.parent_id
                WHERE o.block_id = b.id AND ol.kind = '${OPTIONS_KIND}')
    OR ${calendarBlockSql('b.id')})`

/**
 * Each of the ids bound as a JSON array, after the Library's id and
 * Favorites': the places of the rows whose whole text is a link to it, with
 * nothing under them (`linkOnlyRow`), one a row under a live parent.
 */
const STAND_IN_PLACES_SQL = `
  SELECT l.target,
         SUM(CASE WHEN p.parent_id IS NOT ? AND p.parent_id IS NOT ?
                   AND p.parent_id NOT IN (SELECT block_id FROM trash) THEN 1 ELSE 0 END)
    FROM block_links l
    JOIN blocks b ON b.id = l.source_id
    JOIN placements p ON p.block_id = b.id
   WHERE l.target IN (SELECT value FROM json_each(?)) AND l.kind IN ('id', 'ref')
     AND l.source_kind = 'block' AND l.sole = 1
     AND b.id != l.target
     AND ${linkOnlyRow('b')}
   GROUP BY l.target, b.id`

/**
 * Each place, as `block_places` counts them, that one of the rows bound
 * first gives one of the nodes bound second, the pair bound once for each
 * kind of place, with the row it stands under or whose field holds it: the
 * node's own rows, the stand-ins naming it, and the fields that hold it.
 * Walked from the rows, so a node many links name costs no more: each `+`
 * keeps SQLite from seeking every pair of a row and a node, a million of
 * them for a list of 1,000 rows beside a node of 1,000.
 */
const placesInsideSql = (among: (node: string) => string): string => `
  SELECT p.block_id, p.parent_id FROM placements p
   WHERE p.parent_id IN (SELECT value FROM json_each(?))${among('p.block_id')}
     AND p.parent_id NOT IN (SELECT block_id FROM trash)
  UNION ALL
  SELECT l.target, p.parent_id FROM placements p
   CROSS JOIN block_links l ON l.source_id = p.block_id
   CROSS JOIN blocks b ON b.id = l.source_id
   WHERE p.parent_id IN (SELECT value FROM json_each(?))${among('l.target')}
     AND p.parent_id NOT IN (SELECT block_id FROM trash)
     AND l.kind IN ('id', 'ref') AND l.source_kind = 'block' AND l.sole = 1
     AND b.id != l.target AND ${linkOnlyRow('b')}
  UNION ALL
  SELECT v.ref_block_id, bp.block_id FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id
   WHERE bp.block_id IN (SELECT value FROM json_each(?))${among('v.ref_block_id')}
     AND bp.block_id NOT IN (SELECT block_id FROM trash)`

const PLACES_INSIDE_SQL = placesInsideSql((node) => ` AND +${node} IN (SELECT value FROM json_each(?))`)

/** The same of every node, the rows bound once for each kind of place. */
const EVERY_PLACE_INSIDE_SQL = placesInsideSql(() => '')
