// The links table against the texts it is kept from, in tests (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md): its rows, and a
// fresh parse of every text, a value's and a search node's query included.

import type { Database } from 'better-sqlite3'
import { queryTargets, textLinks } from '../electron/main/db/links.js'

export function linkRows(db: Database): { table: string[]; texts: string[] } {
  const table = (db.prepare('SELECT source_kind, source_id, kind, target, sole FROM block_links').all() as Array<Record<string, unknown>>).map(
    (r) => `${String(r['source_kind'])} ${String(r['source_id'])} ${String(r['kind'])} ${String(r['target'])} ${String(r['sole'])}`,
  )
  const texts: string[] = []
  for (const { id, content } of db.prepare('SELECT id, content FROM blocks').all() as Array<{ id: string; content: string }>) {
    for (const [kind, target, sole] of textLinks(content)) texts.push(`block ${id} ${kind} ${target} ${sole}`)
  }
  for (const { id, value } of db.prepare('SELECT id, value FROM block_property_values').all() as Array<{ id: string; value: string }>) {
    for (const [kind, target, sole] of textLinks(value)) texts.push(`value ${id} ${kind} ${target} ${sole}`)
  }
  for (const { block_id, query_json } of db.prepare('SELECT block_id, query_json FROM block_search_queries').all() as Array<{
    block_id: string
    query_json: string
  }>) {
    for (const target of queryTargets(query_json)) texts.push(`query ${block_id} query ${target} 0`)
  }
  return { table: table.sort(), texts: texts.sort() }
}
