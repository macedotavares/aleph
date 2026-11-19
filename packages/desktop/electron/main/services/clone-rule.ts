// The clone rule, and the places it counts (docs/plans/exact-clones.md,
// revised 2026-11-19: a row is a node or mentions one). One rule, read by
// every surface that draws a row or a value: the window's lists
// (`finishRows`), a row no list brought (`isClonePlacement`), a value's cell
// (`getPlaceCount`), the Library's filing (`library-filing.ts`), the kept
// counts search reads (`kept-counts.ts`) and the phone's snapshot.

import type { Database } from 'better-sqlite3'
import { ANCHOR_BLOCK_IDS, FAVORITES_BLOCK_ID, FIELDS_KIND, LIBRARY_BLOCK_ID, OPTIONS_KIND, TAGS_BLOCK_ID, TEMPLATE_KIND } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { notCode } from './code-blocks.js'
import { calendarBlockSql } from './calendar-blocks.js'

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
  `AND NOT EXISTS (SELECT 1 FROM block_tags lt WHERE lt.block_id = ${alias}.id) ` +
  `AND NOT EXISTS (SELECT 1 FROM placements lc WHERE lc.parent_id = ${alias}.id AND lc.block_id NOT IN (SELECT block_id FROM trash))`

const rawAll = (db: Database, sql: string, ...params: unknown[]): unknown[][] =>
  statement(db, sql, { raw: true }).all(...params) as unknown[][]

/**
 * The clone rule (docs/plans/exact-clones.md, revised 2026-11-19: a row is a
 * node or mentions one). A row is a clone when its node has two or more
 * places outside the Library (`batchPlaceCounts`): its rows, the stand-ins
 * naming it, and the fields that hold it. Every row of it is then a clone,
 * the row where it was written included: a pill with a diamond bullet, a
 * word typed beside it or a row nested under it making that row a link of
 * its own. A node's only place, a row you typed or a value, is the node; a
 * row made with @ that is its only place is a link to it (`isLinkRow`). A
 * node never filed (a property definition, an option, a day) keeps the
 * older rule: only its placements made with @ and placed twice are clones,
 * as a definition's Fields bindings are.
 */
export function cloneRule(parentId: string | null, isReference: boolean, counted: PlaceCount | undefined): boolean {
  if (counted === undefined || parentId === LIBRARY_BLOCK_ID || counted.places < 1) return false
  // A row made with @ is a link to its node while the node has no other
  // place: it takes a clone's gestures, and draws as a link with a round
  // bullet (your words of 2026-11-19: "it should have become a link,
  // because i clearly wanted to make it different"). `isLinkRow` says which.
  // Its node lives in the Library, as a node made with @ does: a wrapper
  // keeps the mark of the row it replaced, and is no link to itself.
  if (counted.places < 2) return isReference && !counted.apart && counted.filed
  return !counted.apart || isReference
}

/**
 * A clone by the rule above that draws as a link: a row made with @ that is
 * its node's only place. Every other clone is a pill with the diamond.
 */
export function isLinkRow(isClone: boolean, places: number): boolean {
  return isClone && places === 1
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
}

/**
 * Each block's places outside the Library, and whether it is filed there
 * (docs/plans/exact-clones.md, revised 2026-11-19). A place is one of the
 * block's placements under a live parent, one of a stand-in's (`linkOnlyRow`:
 * a row whose whole text is a link to it, with nothing under it), or a
 * field that holds it, once per value, on a holder out of the Trash
 * (`VALUE_PLACES_SQL`). A pin is a bookmark, and the Library entry the
 * node's home, so neither counts. Found through the links table and the
 * values' index, a query each, and, for the few placed twice, whether they
 * keep the older rule.
 */
export function batchPlaceCounts(ctx: { db: Database }, blockIds: readonly string[]): Map<string, PlaceCount> {
  const out = new Map<string, PlaceCount>()
  if (blockIds.length === 0) return out
  // A block listed twice (a mention with two placements) is counted once,
  // and each has a count, none at first.
  const ids = [...new Set(blockIds)]
  for (const id of ids) out.set(id, { places: 0, filed: false, apart: false })
  const rows = rawAll(
    ctx.db,
    `SELECT block_id,
            SUM(CASE WHEN parent_id IS NOT ? AND parent_id IS NOT ?
                      AND parent_id NOT IN (SELECT block_id FROM trash) THEN 1 ELSE 0 END),
            MAX(CASE WHEN parent_id = ? THEN 1 ELSE 0 END)
       FROM placements WHERE block_id IN (SELECT value FROM json_each(?)) GROUP BY block_id`,
    LIBRARY_BLOCK_ID,
    FAVORITES_BLOCK_ID,
    LIBRARY_BLOCK_ID,
    JSON.stringify(ids),
  ) as unknown[][]
  for (const [id, places, filed] of rows) {
    out.set(id as string, { places: Number(places ?? 0), filed: Number(filed ?? 0) === 1, apart: false })
  }
  const entry = (id: string) => out.get(id)!
  // A stand-in's places count as its target's (`block_links`, EA5).
  const standIns = rawAll(
    ctx.db,
    `SELECT l.target,
            SUM(CASE WHEN p.parent_id IS NOT ? AND p.parent_id IS NOT ?
                      AND p.parent_id NOT IN (SELECT block_id FROM trash) THEN 1 ELSE 0 END)
       FROM block_links l
       JOIN blocks b ON b.id = l.source_id
       JOIN placements p ON p.block_id = b.id
       WHERE l.target IN (SELECT value FROM json_each(?)) AND l.kind IN ('id', 'ref')
       AND l.source_kind = 'block' AND l.sole = 1
       AND b.id != l.target
       AND ${linkOnlyRow('b')}
       GROUP BY l.target, b.id`,
    LIBRARY_BLOCK_ID,
    FAVORITES_BLOCK_ID,
    JSON.stringify(ids),
  ) as unknown[][]
  for (const [target, places] of standIns) entry(target as string).places += Number(places ?? 0)
  // And each field that holds it (your answer of 2026-11-19: "fields are
  // other placements as well, like rows").
  for (const [id, n] of rawAll(ctx.db, VALUE_PLACES_SQL, JSON.stringify(ids)) as Array<[string, number]>) {
    entry(id).places += Number(n)
  }
  // Which of those placed keep the older rule: one with no place has none
  // to keep.
  const placed = [...out].filter(([, c]) => c.places >= 1).map(([id]) => id)
  if (placed.length > 0) {
    for (const id of rawAll(ctx.db, APART_SQL, JSON.stringify(placed)).map((r) => r[0] as string)) out.get(id)!.apart = true
    for (const id of placed) if (ANCHOR_BLOCK_IDS.has(id)) out.get(id)!.apart = true
  }
  return out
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
 * Each of the ids bound as a JSON array that a field holds: its places as
 * values, one a value, on a holder out of the Trash. A field a removed tag
 * left behind still shows its value, so it counts too.
 */
export const VALUE_PLACES_SQL = `
  SELECT v.ref_block_id, COUNT(*) FROM block_property_values v
    JOIN block_properties bp ON bp.id = v.property_id
   WHERE v.ref_block_id IN (SELECT value FROM json_each(?))
     AND bp.block_id NOT IN (SELECT block_id FROM trash)
   GROUP BY v.ref_block_id`
