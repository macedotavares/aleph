// The Map's pins (docs/plans/map-section.md, part 2): every place, with its
// notes counted, kept as they change.
//
// A place is a live block with coordinates (`geo`). Its notes are the live
// notes made there and the notes that name it: a link in their text, or the
// place as a field's value. `place_notes` holds one row a note and a place
// (`how`: 1 made there, 2 naming it, 3 both), so a note made at Casa that
// names Casa is one of Casa's notes; `place_pins` holds each place's counts.
// A place is no note of another, so Aleixo, within Porto, is none of Porto's.
//
// Migration v37's triggers log each write that can move them into
// `pin_changes`; `settlePins` applies it, before a pin is read and before each
// change set goes out (`../change-sets.ts`), and answers the places whose pin
// changed, which the change set names (`pins`). A load rests the triggers and
// fills both after its rows (`fillPins`). `place-pins.test.ts` holds them to
// a count from scratch after each write of a walk.

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, type EntriesList, type ListWindow, type MapPin, type ReferenceEntry } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { ownFieldId } from './own-roles.js'

/** Bits of `how`. */
const MADE = 1
const NAMED = 2

type Scope = 'all' | 'block' | 'place'

/**
 * Every (place, note, how) pair the index holds, or one note's (`block`, the
 * id bound as `@id`), or one place's (`place`).
 */
function pairsSql(scope: Scope): string {
  const note = scope === 'block' ? ' AND b.id = @id' : ''
  const place = scope === 'place' ? ' AND p.id = @id' : ''
  return `
    SELECT b.made_at AS place_id, b.id AS block_id, ${MADE} AS how
      FROM blocks b JOIN blocks p ON p.id = b.made_at AND p.geo IS NOT NULL
     WHERE b.made_at IS NOT NULL AND b.geo IS NULL AND b.id NOT IN (SELECT block_id FROM trash)${note}${place}
    UNION ALL
    SELECT l.target, b.id, ${NAMED}
      FROM block_links l JOIN blocks p ON p.id = l.target AND p.geo IS NOT NULL JOIN blocks b ON b.id = l.source_id AND b.geo IS NULL
     WHERE l.source_kind = 'block' AND l.kind IN ('id', 'ref') AND b.id NOT IN (SELECT block_id FROM trash)${note}${place}
    UNION ALL
    SELECT v.ref_block_id, b.id, ${NAMED}
      FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id AND bp.source != 'trashed'
      JOIN blocks p ON p.id = v.ref_block_id AND p.geo IS NOT NULL JOIN blocks b ON b.id = bp.block_id AND b.geo IS NULL
     WHERE b.id NOT IN (SELECT block_id FROM trash)${note}${place}
    UNION ALL
    SELECT l.target, b.id, ${NAMED}
      FROM block_links l JOIN block_property_values v ON v.id = l.source_id
      JOIN block_properties bp ON bp.id = v.property_id AND bp.source != 'trashed'
      JOIN blocks p ON p.id = l.target AND p.geo IS NOT NULL JOIN blocks b ON b.id = bp.block_id AND b.geo IS NULL
     WHERE l.source_kind = 'value' AND l.kind IN ('id', 'ref') AND b.id NOT IN (SELECT block_id FROM trash)${note}${place}`
}

/** The pairs grouped, one row a note and a place, with its bits. */
const grouped = (scope: Scope): string =>
  `SELECT place_id, block_id, MAX(how = ${MADE}) * ${MADE} + MAX(how = ${NAMED}) * ${NAMED} AS how FROM (${pairsSql(scope)}) GROUP BY place_id, block_id`

/** Both tables made again from the index, the log emptied: after a load. */
export function fillPins(db: Database): void {
  statement(db, 'DELETE FROM pin_changes').run()
  statement(db, 'DELETE FROM place_notes').run()
  statement(db, 'DELETE FROM place_pins').run()
  statement(db, `INSERT INTO place_notes (place_id, block_id, how) ${grouped('all')}`).run()
  statement(db, `INSERT INTO place_pins (place_id, made, named, notes) SELECT place_id, SUM(how & ${MADE}), SUM((how & ${NAMED}) >> 1), COUNT(*) FROM place_notes GROUP BY place_id`).run()
}

/** The log's triggers taken off for a load; the function puts them back. */
export function restPinTriggers(db: Database): () => void {
  const triggers = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'pin_changes_*'")
    .all() as Array<{ name: string; sql: string }>
  for (const t of triggers) db.exec(`DROP TRIGGER ${t.name}`)
  return () => {
    for (const t of triggers) db.exec(t.sql)
  }
}

/**
 * The pins brought up to the writes logged since they were last settled;
 * answers the places whose pin changed: a count, the place's own row (its
 * name, point, reach, place above), its trash. A read-only connection reads
 * them as the writing one last settled them.
 */
export function settlePins(db: Database): Set<string> {
  const changed = new Set<string>()
  if (db.readonly) return changed
  if (statement(db, 'SELECT EXISTS (SELECT 1 FROM pin_changes)', { pluck: true }).get() !== 1) return changed
  db.transaction(() => {
    const logged = statement(db, 'SELECT block_id, MAX(place) FROM pin_changes GROUP BY block_id', { raw: true }).all() as Array<[string, number]>
    statement(db, 'DELETE FROM pin_changes').run()
    const isPlace = statement(db, 'SELECT EXISTS (SELECT 1 FROM blocks WHERE id = ? AND geo IS NOT NULL)', { pluck: true })
    // A block that became a place, or stopped being one, has its notes counted again whole.
    for (const [id, place] of logged) if (place === 1) settlePlace(db, id, changed)
    for (const [id, place] of logged) {
      settleNote(db, id, changed)
      if (place === 1 || isPlace.get(id) === 1) changed.add(id)
    }
  })()
  return changed
}

/** A note's rows made again, the counts moved by the difference. */
function settleNote(db: Database, id: string, changed: Set<string>): void {
  const before = new Map(statement(db, 'SELECT place_id, how FROM place_notes WHERE block_id = ?', { raw: true }).all(id) as Array<[string, number]>)
  const after = new Map(statement(db, `SELECT place_id, how FROM (${grouped('block')})`, { raw: true }).all({ id }) as Array<[string, number]>)
  const put = statement(db, 'INSERT INTO place_notes (place_id, block_id, how) VALUES (?, ?, ?) ON CONFLICT (place_id, block_id) DO UPDATE SET how = excluded.how')
  const drop = statement(db, 'DELETE FROM place_notes WHERE place_id = ? AND block_id = ?')
  for (const [place, how] of before) {
    const now = after.get(place) ?? 0
    if (now === how) continue
    if (now === 0) drop.run(place, id)
    else put.run(place, id, now)
    move(db, place, how, now)
    changed.add(place)
  }
  for (const [place, how] of after) {
    if (before.has(place)) continue
    put.run(place, id, how)
    move(db, place, 0, how)
    changed.add(place)
  }
}

/** A place's rows made again whole: it became a place, or stopped being one. */
function settlePlace(db: Database, id: string, changed: Set<string>): void {
  statement(db, 'DELETE FROM place_notes WHERE place_id = ?').run(id)
  statement(db, 'DELETE FROM place_pins WHERE place_id = ?').run(id)
  statement(db, `INSERT INTO place_notes (place_id, block_id, how) ${grouped('place')}`).run({ id })
  statement(db, `INSERT INTO place_pins (place_id, made, named, notes) SELECT place_id, SUM(how & ${MADE}), SUM((how & ${NAMED}) >> 1), COUNT(*) FROM place_notes WHERE place_id = ? GROUP BY place_id`).run(id)
  changed.add(id)
}

/** A place's counts moved from a note's bits `was` to `now`; a place with no notes keeps no row. */
function move(db: Database, place: string, was: number, now: number): void {
  const made = (now & MADE) - (was & MADE)
  const named = ((now & NAMED) >> 1) - ((was & NAMED) >> 1)
  const notes = (now !== 0 ? 1 : 0) - (was !== 0 ? 1 : 0)
  if (made === 0 && named === 0 && notes === 0) return
  statement(
    db,
    'INSERT INTO place_pins (place_id, made, named, notes) VALUES (?, ?, ?, ?) ON CONFLICT (place_id) DO UPDATE SET made = made + excluded.made, named = named + excluded.named, notes = notes + excluded.notes',
  ).run(place, made, named, notes)
  if (notes < 0) statement(db, 'DELETE FROM place_pins WHERE place_id = ? AND notes <= 0').run(place)
}

/** "lat,lon" as degrees, or null. */
function parseGeo(geo: string): { lat: number; lon: number } | null {
  const [lat, lon] = geo.split(',').map((n) => Number(n.trim()))
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat: lat!, lon: lon! } : null
}

/**
 * Every live place as the map draws it, or those of `ids` (a change set's
 * `pins`): a few thousand rows at most, at any size of workspace, read by the
 * places' own index.
 */
export function readPins(ctx: Ctx, ids?: readonly string[]): MapPin[] {
  settlePins(ctx.db)
  const within = ownFieldId(ctx, 'place-within')
  const among = ids === undefined ? '' : ' AND b.id IN (SELECT value FROM json_each(@ids))'
  const rows = statement(
    ctx.db,
    `SELECT b.id, b.content, b.geo, b.radius, COALESCE(pp.made, 0) AS made, COALESCE(pp.named, 0) AS named, COALESCE(pp.notes, 0) AS notes,
            (SELECT v.ref_block_id FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id
              WHERE bp.block_id = b.id AND bp.property_id = @within AND v.ref_block_id IS NOT NULL ORDER BY v.position LIMIT 1) AS within
       FROM blocks b LEFT JOIN place_pins pp ON pp.place_id = b.id
      WHERE b.geo IS NOT NULL AND b.id NOT IN (SELECT block_id FROM trash)${among}`,
  ).all({ within: within ?? '', ...(ids === undefined ? {} : { ids: JSON.stringify(ids) }) }) as Array<{
    id: string
    content: string
    geo: string
    radius: number | null
    made: number
    named: number
    notes: number
    within: string | null
  }>
  return rows.flatMap((r) => {
    const at = parseGeo(r.geo)
    if (at === null) return []
    return [{ id: r.id, name: r.content, lat: at.lat, lon: at.lon, radius: r.radius ?? 0, made: r.made, named: r.named, notes: r.notes, within: r.within }]
  })
}

/** How many notes were made at a place: its Made here's length. */
export function madeHereCount(ctx: Ctx, placeId: string): number {
  settlePins(ctx.db)
  return (statement(ctx.db, 'SELECT made FROM place_pins WHERE place_id = ?', { pluck: true }).get(placeId) as number | undefined) ?? 0
}

/**
 * The places (placements) of the notes made at a place from `start`, newest
 * first, `count` of them: each note once, at its first place outside the
 * Library, or in the Library when it has none. Read in SQL by the made-at
 * index, so a place with many notes reads a window's alone.
 */
export function madeHerePlacements(ctx: Ctx, placeId: string, start: number, count: number): string[] {
  return statement(
    ctx.db,
    `SELECT (SELECT p.id FROM placements p WHERE p.block_id = b.id ORDER BY (p.parent_id = '${LIBRARY_BLOCK_ID}') ASC, p.created_at ASC, p.id LIMIT 1)
       FROM blocks b
      WHERE b.made_at = ? AND b.geo IS NULL AND b.id NOT IN (SELECT block_id FROM trash)
      ORDER BY b.created_at DESC, b.id LIMIT ? OFFSET ?`,
    { pluck: true },
  )
    .all(placeId, Math.max(0, Math.floor(count)), Math.max(0, Math.floor(start)))
    .filter((id): id is string => id !== null)
}

/** Windows of a place's Made here, as `readEntriesWindows` asks them. */
export function madeHereWindows(
  ctx: Ctx,
  list: Extract<EntriesList, { kind: 'made' }>,
  windows: ReadonlyArray<readonly [number, number]>,
  entries: (placements: string[]) => ReferenceEntry[],
): Array<ListWindow<ReferenceEntry>> {
  const length = madeHereCount(ctx, list.blockId)
  return windows.map(([start, count]) => {
    const from = Math.max(0, Math.min(Math.floor(start), length))
    return { length, start: from, rows: entries(madeHerePlacements(ctx, list.blockId, from, count)) }
  })
}
