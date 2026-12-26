// Two indexes read from one document, held to each other table by table
// (document-options.test.ts, the phone's devices-phone.test.ts). No two reads
// of a document draw the same ids at random: a place's, a typed field's, a
// value's, a value's line's, a year's or a month's a read makes for a day.
// Each is named here by what it belongs to, so the rows compare.

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { everyTable } from './twin-writes.js'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

/**
 * The name of each id `db`'s read drew at random, by what it belongs to: a
 * typed field's row, a value, a value's line, a block the read made (a year
 * or a month, by its text), and a place. `both` holds the blocks the two
 * indexes compared share, whose ids no read drew.
 */
export function drawn(db: Database, both: ReadonlySet<string>): Map<string, string> {
  const ids = new Map<string, string>()
  const fields = db.prepare('SELECT id, block_id, key FROM block_properties WHERE property_id IS NULL').all() as Array<{
    id: string
    block_id: string
    key: string
  }>
  for (const f of fields) ids.set(f.id, `field(${f.block_id}/${f.key})`)
  const values = db.prepare('SELECT id, property_id, ref_block_id, position FROM block_property_values').all() as Array<{
    id: string
    property_id: string
    ref_block_id: string | null
    position: number
  }>
  for (const v of values) {
    const field = ids.get(v.property_id) ?? v.property_id
    ids.set(v.id, `value(${field}/${String(v.position)})`)
    if (v.ref_block_id !== null && !both.has(v.ref_block_id)) ids.set(v.ref_block_id, `line(${field}/${String(v.position)})`)
  }
  for (const b of db.prepare('SELECT id, content FROM blocks').all() as Array<{ id: string; content: string }>) {
    if (!both.has(b.id) && !ids.has(b.id)) ids.set(b.id, `made(${b.content})`)
  }
  const name = (id: string | null): string => (id === null ? '' : (ids.get(id) ?? id))
  const places = db.prepare('SELECT id, block_id, parent_id FROM placements').all() as Array<{ id: string; block_id: string; parent_id: string | null }>
  for (const p of places) ids.set(p.id, `place(${name(p.parent_id)}/${name(p.block_id)})`)
  return ids
}

/** `text` with each id a read drew named by what it belongs to. */
export const named = (text: string, ids: ReadonlyMap<string, string>): string => text.replace(UUID, (id) => ids.get(id) ?? id)

/** A row before it is compared: what a comparison leaves out of it is deleted from it. */
export type Shape = (table: string, row: Record<string, unknown>) => void

/**
 * Every table of `db`, each row as text, its drawn ids named, and the Library's keys left out, which follow the order
 * its pages were written in; `leaveOut` as `everyTable` takes it, and `shape` changes a row first.
 */
export function tables(db: Database, ids: ReadonlyMap<string, string>, leaveOut: readonly string[], shape: Shape = () => {}): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [table, rows] of Object.entries(everyTable(db, leaveOut))) {
    out[table] = rows
      .map((text) => {
        const row = JSON.parse(text) as Record<string, unknown>
        if (table === 'placements' && row['parent_id'] === LIBRARY_BLOCK_ID) delete row['position']
        shape(table, row)
        return named(JSON.stringify(row), ids)
      })
      .sort()
  }
  return out
}

/** What a table holds in one index and not in the other, a few rows of each; `names` says which index is which in a line. */
export function tablesApart(a: Record<string, string[]>, b: Record<string, string[]>, names: readonly [string, string] = ['in parts', 'whole']): string[] {
  const out: string[] = []
  for (const table of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const mine = new Set(a[table] ?? [])
    const theirs = new Set(b[table] ?? [])
    const onlyMine = [...mine].filter((row) => !theirs.has(row))
    const onlyTheirs = [...theirs].filter((row) => !mine.has(row))
    if (onlyMine.length + onlyTheirs.length === 0 && (a[table]?.length ?? 0) === (b[table]?.length ?? 0)) continue
    out.push(`${table}: ${names[0]} only ${onlyMine.slice(0, 3).join(' ')} | ${names[1]} only ${onlyTheirs.slice(0, 3).join(' ')}`)
  }
  return out
}
