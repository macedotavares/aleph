// A search's rows read newest first by walking the rows in the order they
// changed, each tested in code by the search rule (S5,
// docs/plans/s5-one-search.md, A short search stops at 40). For a match the
// index lists in more rows than the walk reads (EA5's `lookupCap`): one
// letter matches half the workspace, which a list reads, then sorts or
// ranks, at each keystroke.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { searchNames, searchNote, searchText } from '../db/search-words.js'
import { countUpTo } from './candidates.js'
import { present } from '@aleph/shared'

/** A row as the walk reads it, its columns' words as the index holds them. */
export interface WalkedRow {
  readonly id: string
  readonly content: string
  readonly kind: string | null
  readonly text: readonly string[]
  readonly names: readonly string[]
  readonly note: readonly string[]
}

/** Whether the index lists more rows for `match` than `cap`: past it, the walk reads fewer. The rows of `left` aren't counted. */
export function denser(db: Database, match: string, cap: number, left: ReadonlySet<string> = new Set()): boolean {
  if (left.size === 0) return countUpTo(db, 'SELECT rowid FROM search_words WHERE search_words MATCH ?', [match], cap) > cap
  const others =
    'SELECT rowid FROM search_words WHERE search_words MATCH ? AND rowid NOT IN (SELECT rowid FROM blocks WHERE id IN (SELECT value FROM json_each(?)))'
  return countUpTo(db, others, [match, JSON.stringify([...left])], cap) > cap
}

/** How many rows a page of the walk reads. */
const PAGE = 200

const words = (column: string): string[] => (column === '' ? [] : column.split(' '))

/** A row's columns as the index holds its words: what the walk and the pickers' rarer side test. */
export function walkedRow(r: { id: string; content: string; kind: string | null; aliases: string | null; note: string }): WalkedRow {
  return {
    id: r.id,
    content: r.content,
    kind: r.kind,
    text: words(searchText(r.content, r.kind)),
    names: words(searchNames(r.aliases)),
    note: words(searchNote(r.note)),
  }
}

/**
 * Up to `want` rows `test` takes, newest first, none in the trash or in
 * `skip`, read in the order the rows changed. `listable` leaves out, of the
 * rows a page's test took, those a place never lists (a picker's calendar
 * days and Date values), asked of those rows alone. Null when the walk
 * reads past four times `cap` rows (four pages at least) and finds fewer:
 * what a walk meets that rarely, the index's list holds in few enough rows.
 */
export function walkNewest(
  db: Database,
  test: (row: WalkedRow) => boolean,
  want: number,
  cap: number,
  { skip = new Set<string>(), listable }: { skip?: ReadonlySet<string>; listable?: (ids: string[]) => ReadonlySet<string> } = {},
): WalkedRow[] | null {
  const page = statement(
    db,
    `SELECT b.id, b.rowid, b.updated_at AS at, b.content, b.kind, b.aliases, b.note FROM blocks b
      WHERE (b.updated_at < ? OR (b.updated_at = ? AND b.rowid < ?)) AND b.id NOT IN (SELECT block_id FROM trash)
      ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${PAGE}`,
  )
  const out: WalkedRow[] = []
  let at = Number.MAX_SAFE_INTEGER
  let rowid = Number.MAX_SAFE_INTEGER
  for (let read = 0; read <= 4 * Math.max(cap, PAGE); ) {
    const rows = page.all(at, at, rowid) as Array<{ id: string; rowid: number; at: number; content: string; kind: string | null; aliases: string | null; note: string }>
    const taken: WalkedRow[] = []
    for (const r of rows) {
      if (skip.has(r.id)) continue
      const row = walkedRow(r)
      if (test(row)) taken.push(row)
    }
    const kept = listable === undefined || taken.length === 0 ? null : listable(taken.map((r) => r.id))
    for (const r of taken) {
      if (kept !== null && !kept.has(r.id)) continue
      out.push(r)
      if (out.length === want) return out
    }
    if (rows.length < PAGE) return out
    read += rows.length
    at = present(rows.at(-1)).at
    rowid = present(rows.at(-1)).rowid
  }
  return null
}
