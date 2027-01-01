// The copy of a shared node joined to the copies of nodes that ended before it (backlog #2398, docs/plans/kept-copy.md).
// When Notes ended while Trip plan was still shared, Trip plan's rows went on naming Notes by its old id: its place is a
// private place (`private_places`), its links read "private node", and a field that held it holds the line that names it
// (`keepNamed`). Here those names are read as Trip plan ends, and its rows are made naming the person's copies.
//
// Nothing is kept of which copy came from which node: a copy's id is a hash of the room, the stay and the old id
// (`copyIdOf`), and the workspace's document brings every ended stay to each of the person's computers
// (`shared_stays_ended`), so each finds the same copies.

import type { Database } from 'better-sqlite3'
import { formatOrgLink, now as clockNow, type PublicKeyHex } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { copyIdOf, copyIdRange } from '../sharing/kept-copy-id.js'
import { blockLabel } from './code-blocks.js'
import { hasHome } from './private-places.js'
import type { Row, TakenRows } from './taken-rows.js'

const IN = 'IN (SELECT value FROM json_each(@rows))'

/** Every id the rows `@rows` name beside their own places: by a link, a query, `made_at`, a trail's end or a private place. */
const NAMED = `
  SELECT l.target AS id FROM json_each(@rows) j CROSS JOIN block_links l ON l.source_id = j.value AND l.source_kind IN ('block', 'query')
   WHERE l.kind IN ('id', 'ref', 'query')
  UNION SELECT l.target FROM json_each(@rows) j CROSS JOIN block_properties bp ON bp.block_id = j.value
    CROSS JOIN block_property_values v ON v.property_id = bp.id
    CROSS JOIN block_links l ON l.source_id = v.id AND l.source_kind = 'value' WHERE l.kind IN ('id', 'ref')
  UNION SELECT made_at FROM blocks WHERE id ${IN} AND made_at IS NOT NULL
  UNION SELECT from_id FROM block_trails WHERE block_id ${IN} AND from_id IS NOT NULL
  UNION SELECT to_id FROM block_trails WHERE block_id ${IN} AND to_id IS NOT NULL
  UNION SELECT block_id FROM private_places WHERE parent_id ${IN}`

/** The ids `rows` name that the index lacks and the person holds a copy of, each with the copy of the latest stay. */
function copiesNamed(db: Database, rows: string): Map<string, string> {
  const out = new Map<string, string>()
  const stays = statement(
    db,
    `SELECT e.room, e.stay FROM shared_stays_ended e LEFT JOIN shared_stays s ON s.node_id = e.node_id AND s.room = e.room AND s.stay = e.stay
      ORDER BY s.opened_at DESC, e.stay DESC, e.room`,
  ).all() as Array<{ room: PublicKeyHex; stay: number }>
  if (stays.length === 0) return out
  const held = statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
  const near = statement(db, 'SELECT 1 FROM blocks WHERE id >= ? AND id < ? LIMIT 1', { pluck: true })
  const lacked = statement(db, `SELECT n.id FROM (${NAMED}) n WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE b.id = n.id)`, { pluck: true })
  for (const id of lacked.all({ rows }) as string[]) {
    const range = copyIdRange(id)
    if (range !== null && near.get(...range) === undefined) continue
    const copy = stays.map(({ room, stay }) => copyIdOf(room, stay, id)).find((one) => held.get(one) !== undefined)
    if (copy !== undefined) out.set(id, copy)
  }
  return out
}

/** What the rows of a node that ends name of nodes the person holds otherwise now, all under the old ids. */
interface Joins {
  /** Each id named, with the person's copy of it. */
  copies: ReadonlyMap<string, string>
  /** The places of those nodes in the rows' lists, as rows of `placements`. */
  places: Row[]
  /** The blocks that hold a field's line `[[id:…]]` (`keepNamed`), each with the id it names: the field holds the node again, and the block isn't made. */
  lines: ReadonlyMap<string, string>
}

/** The joins of `rows`, read before the rows go. A copy in the Trash is linked to and given no place: the person threw it away. */
export function joinsOf(db: Database, rows: readonly string[]): Joins {
  const ids = JSON.stringify(rows)
  const copies = copiesNamed(db, ids)
  const inTrash = statement(db, 'SELECT 1 FROM trash WHERE block_id = ?', { pluck: true })
  const now = clockNow()
  const privates = statement(db, `SELECT parent_id, block_id, position FROM private_places WHERE parent_id ${IN} ORDER BY parent_id, position, block_id`)
  const places = (privates.all({ rows: ids }) as Array<Record<'parent_id' | 'block_id' | 'position', string>>)
    .filter(({ block_id: id }) => {
      const node = copies.get(id) ?? (hasHome(db, id) ? id : null)
      return node !== null && inTrash.get(node) === undefined
    })
    .map((place): Row => ({ id: `private:${place.parent_id}:${place.block_id}`, ...place, created_at: now, is_reference: 0 }))
  const lines = new Map<string, string>()
  const held = statement(
    db,
    `SELECT b.id, b.content FROM json_each(@rows) j CROSS JOIN block_properties bp ON bp.block_id = j.value
       CROSS JOIN block_property_values v ON v.property_id = bp.id CROSS JOIN blocks b ON b.id = v.ref_block_id
      WHERE NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id)`,
  )
  for (const { id, content } of held.all({ rows: ids }) as Array<{ id: string; content: string }>) {
    const named = /^\[\[id:([^\][]+)\]\]$/u.exec(content)?.[1]
    if (named !== undefined && copies.has(named)) lines.set(id, named)
  }
  return { copies, places, lines }
}

const LINK = /\[\[id:([^\][]+)\]\[(?:[^\]]|\](?!\]))*\]\]/gu

/**
 * The rows `taken` of the node that ends, as they are made, still under the old ids: the places of `joins` among the
 * lists made, its fields holding their node again, and each link to a copy labelled with the copy's name. A shared
 * row's link has no label of its own, since the node's document keeps its node's id alone.
 */
export function joined(db: Database, taken: TakenRows, { copies, places, lines }: Joins): TakenRows {
  if (copies.size === 0 && places.length === 0) return taken
  const read = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?')
  const nameOf = (copy: string): string => {
    const node = read.get(copy) as { content: string; kind: string | null }
    return blockLabel(node.content, node.kind)
  }
  const names = new Map([...copies].map(([id, copy]) => [id, nameOf(copy)]))
  const labelled = (row: Row, column: string): Row => {
    const text = row[column]
    if (typeof text !== 'string' || !text.includes('[[id:')) return row
    return { ...row, [column]: text.replace(LINK, (link, id: string) => (names.has(id) ? formatOrgLink(id, names.get(id) ?? '') : link)) }
  }
  const made = new Set(taken.tables.find(([table]) => table === 'blocks')?.[1].map((row) => row['id']))
  const change: Record<string, (rows: Row[]) => Row[]> = {
    blocks: (rows) => rows.map((row) => labelled(row, 'content')),
    built_rows: (rows) => rows.map((row) => labelled(row, 'typed')),
    placements: (rows) => [...rows, ...places.filter((place) => made.has(place['parent_id'] ?? null))],
    block_property_values: (rows) =>
      rows.map((row) => {
        const node = lines.get(String(row['ref_block_id']))
        return node === undefined ? row : { ...row, value: '', ref_block_id: node }
      }),
  }
  return { root: taken.root, tables: taken.tables.map(([table, rows]) => [table, change[table]?.(rows) ?? rows]) }
}
