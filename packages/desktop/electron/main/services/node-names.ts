// Every name a node goes by (docs/plans/other-names.md), for the readers
// that match a node in text: unlinked mentions and their link.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { blockLabel } from './code-blocks.js'
import { readNames } from './names.js'

/** Its text as a label reads it, then its other names. An empty text left out. */
export function nodeNames(db: Database, id: string): string[] {
  const row = statement(db, 'SELECT content, kind, aliases FROM blocks WHERE id = ?').get(id) as
    | { content: string; kind: string | null; aliases: string | null }
    | undefined
  if (row === undefined) return []
  const main = blockLabel(row.content, row.kind).trim()
  return [...(main === '' ? [] : [main]), ...readNames(row.aliases)]
}

/** Lower case, accents off: how a name is compared with what is typed. */
export function foldName(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ')
}

/** Whether a word in `foldedName` starts with `foldedQuery`, as the pickers' index matches text. */
export function nameWordStarts(foldedName: string, foldedQuery: string): boolean {
  let at = foldedName.indexOf(foldedQuery)
  while (at !== -1) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(foldedName[at - 1]!)) return true
    at = foldedName.indexOf(foldedQuery, at + 1)
  }
  return false
}

/**
 * The live nodes with an other name `matches` takes, folded: id -> those
 * names, as written. Reads only the blocks that have some.
 */
export function nodesNamed(db: Database, matches: (foldedName: string) => boolean): Map<string, string[]> {
  const rows = statement(
    db,
    'SELECT id, aliases FROM blocks WHERE aliases IS NOT NULL AND id NOT IN (SELECT block_id FROM trash)',
  ).all() as Array<{ id: string; aliases: string }>
  const out = new Map<string, string[]>()
  for (const row of rows) {
    const hit = readNames(row.aliases).filter((name) => matches(foldName(name)))
    if (hit.length > 0) out.set(row.id, hit)
  }
  return out
}
