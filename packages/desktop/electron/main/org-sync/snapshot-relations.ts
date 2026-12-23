// What the phone needs to list a page's relations as the Mac does (backlog
// #1801) that the rest of the snapshot can't give it: the heading each
// holder's field lists it under on the value's page, and the order of a
// node's places. The heading depends on the order the holder got its tags,
// and a place's age is in no file's line, so the phone could work out
// neither. And the coordinates of a place, which decide whether its page
// lists Made here.
//
// Read once a build, in the build's transaction: one `sectionsByField` call
// for every field a node holds with a value naming a node, one statement
// over the placements of the nodes placed twice or more and of the done
// tasks, and one over the places with coordinates.

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, type GraphSnapshot } from '@aleph/shared'
import { parseGeo } from '../services/place-pins.js'
import { sectionsByField } from '../services/tag-field-settings.js'

/**
 * The places outside the Library and Favorites, each as its parent, a
 * node's oldest place first, of every node placed twice or more there and of
 * the done tasks bound as `@done`, a JSON list: a list in a view that hides
 * done tasks leaves them out of its rows (`placeInView`), the one way a row
 * goes missing from them.
 */
const PLACES = `
  SELECT p.block_id, p.parent_id FROM placements p
  WHERE p.parent_id NOT IN (@library, @favorites)
    AND (p.block_id IN (
      SELECT block_id FROM placements WHERE parent_id NOT IN (@library, @favorites)
      GROUP BY block_id HAVING COUNT(*) >= 2)
      OR p.block_id IN (SELECT value FROM json_each(@done)))
  ORDER BY p.block_id, p.created_at, p.rowid`

/** The places with coordinates, out of the Trash, as the Mac's map and Made here read them (`place-pins.ts`). */
const COORDINATES = 'SELECT id, geo FROM blocks WHERE geo IS NOT NULL AND id NOT IN (SELECT block_id FROM trash)'

/**
 * `snapshot` with each field's `section`, where the holder's field lists it
 * under a heading of its own on the page of a node it names (its tag's
 * heading for the field, the field's inverse name, or "Parts"), each
 * node's `places` outside the Library and Favorites under nodes the snapshot
 * holds, when it has two or more of them or a list's rows leave one out, and
 * each place's `coordinates`.
 */
export function withRelations(db: Database, snapshot: GraphSnapshot): GraphSnapshot {
  withSections(db, snapshot)
  withPlaces(db, snapshot)
  withCoordinates(db, snapshot)
  return snapshot
}

function withSections(db: Database, snapshot: GraphSnapshot): void {
  const held: Array<{ field: { section?: string }; ref: { blockId: string; propertyId: string | null } }> = []
  for (const [id, node] of Object.entries(snapshot.nodes)) {
    for (const field of node.fields ?? []) {
      // A heading is read on the page of a node the value names: a value with no node has no page.
      if (!field.values.some((v) => Object.hasOwn(snapshot.nodes, v))) continue
      held.push({ field, ref: { blockId: id, propertyId: field.field.startsWith('key:') ? null : field.field } })
    }
  }
  const sections = sectionsByField(
    db,
    held.map((h) => h.ref),
  )
  held.forEach((h, i) => {
    const section = sections[i]
    if (section !== null && section !== undefined && section !== '') h.field.section = section
  })
}

function withPlaces(db: Database, snapshot: GraphSnapshot): void {
  const placed = new Map<string, string[]>()
  const done = Object.keys(snapshot.nodes).filter((id) => snapshot.nodes[id]?.task === 'done')
  const rows = db
    .prepare(PLACES)
    .raw()
    .all({ library: LIBRARY_BLOCK_ID, favorites: FAVORITES_BLOCK_ID, done: JSON.stringify(done) }) as Array<[string, string]>
  for (const [id, parent] of rows) {
    if (!Object.hasOwn(snapshot.nodes, id) || !Object.hasOwn(snapshot.nodes, parent)) continue
    const list = placed.get(id)
    if (list === undefined) placed.set(id, [parent])
    else list.push(parent)
  }
  for (const [id, parents] of placed) {
    const node = snapshot.nodes[id]
    if (node === undefined) continue
    // One place the rows show needs no key: a reader finds it there.
    const shown = parents.length === 1 && (snapshot.nodes[parents[0] ?? '']?.rows ?? []).some((r) => r.id === id)
    if (parents.length >= 2 || !shown) node.places = parents
  }
}

function withCoordinates(db: Database, snapshot: GraphSnapshot): void {
  for (const [id, geo] of db.prepare(COORDINATES).raw().all() as Array<[string, string]>) {
    const node = snapshot.nodes[id]
    const at = node === undefined ? null : parseGeo(geo)
    if (node !== undefined && at !== null) node.coordinates = [at.lat, at.lon]
  }
}
