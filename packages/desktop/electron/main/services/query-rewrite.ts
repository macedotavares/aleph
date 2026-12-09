// A rename's rewrite of saved searches: a tag or a field renamed is renamed
// in every search node's query that names it, and a tag about to be deleted
// counts the queries that name it (docs/plans/split-blocks.md, seam 2).

import type { Database } from 'better-sqlite3'
import { rawAll } from './sql-rows.js'
import { statement } from '../db/statements.js'

/**
 * Recursively walk a saved filter's JSON, rewriting any node of the given
 * `kind` whose `field` equals `old` so that it becomes `next`. Returns true
 * if at least one node was rewritten.
 *
 * Used for both identities a query can name by string:
 *   - `{"kind":"tag","tags":["<name>",…]}` — tag rename; a list field is
 *     rewritten entry by entry
 *   - `{"kind":"property","key":"<name>"}` — property rename, since stored
 *     queries name properties by key rather than UUID (decision [130])
 *
 * Walks the JSON generically rather than round-tripping through the typed
 * filter shape, so a field this code doesn't know about can't be dropped on
 * the way through.
 */
export function rewriteFilterField(value: unknown, kind: string, field: string, old: string, next: string): boolean {
  return visitFilterNodes(value, kind, field, (map) => {
    const current = map[field]
    // A list field (a tag clause's `tags`) is rewritten entry by entry.
    if (Array.isArray(current)) {
      if (!current.includes(old)) return false
      map[field] = current.map((entry: unknown) => (entry === old ? next : entry))
      return true
    }
    if (current !== old) return false
    map[field] = next
    return true
  })
}

/**
 * Does a saved filter name `old` via `kind`/`field`?
 *
 * The read-only half of the same question `rewriteFilterField` asks. Deleting
 * a tag has nothing to rewrite it TO, so the delete path counts instead and
 * reports the number in its confirmation — see `getTagUsage`.
 */
export function filterNamesField(value: unknown, kind: string, field: string, old: string): boolean {
  return visitFilterNodes(value, kind, field, (map) => {
    const current = map[field]
    return Array.isArray(current) ? current.includes(old) : current === old
  })
}

/**
 * Walk a saved filter's JSON, calling `visit` on every node of the given
 * `kind` that carries `field`. Returns true if any visit did.
 *
 * Generic rather than round-tripped through the typed filter shape, so a
 * field this code doesn't know about can't be dropped on the way through.
 * `visit` may mutate the node it is handed; the rename path does, the count
 * path does not.
 *
 * Deliberately not short-circuiting: the rewrite needs every match, and
 * paying for a full walk on the count keeps one traversal instead of two
 * that could drift.
 */
function visitFilterNodes(value: unknown, kind: string, field: string, visit: (node: Record<string, unknown>) => boolean): boolean {
  if (Array.isArray(value)) {
    let hit = false
    for (const entry of value) {
      if (visitFilterNodes(entry, kind, field, visit)) hit = true
    }
    return hit
  }
  if (typeof value === 'object' && value !== null) return visitFilterMap(value as Record<string, unknown>, kind, field, visit)
  return false
}

function visitFilterMap(map: Record<string, unknown>, kind: string, field: string, visit: (node: Record<string, unknown>) => boolean): boolean {
  let hit = false
  const isTargetNode = typeof map['kind'] === 'string' && map['kind'] === kind
  if (isTargetNode && Object.prototype.hasOwnProperty.call(map, field) && visit(map)) hit = true
  for (const key of Object.keys(map)) {
    if (visitFilterNodes(map[key], kind, field, visit)) hit = true
  }
  return hit
}

/**
 * Serialize a parsed JSON value the way `serde_json::to_string` does: keys
 * sorted (serde_json's default `Value` map is a BTreeMap) and no whitespace.
 * The saved query text is re-parsed on read, so ordering is not semantically
 * load-bearing — but the org file carries this string verbatim on its
 * `:QUERY:` line, and matching the Rust byte-for-byte keeps the differential
 * harness comparing like with like.
 */
function stringifyStable(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(stringifyStable).join(',')}]`
  }
  if (typeof value === 'object') {
    const map = value as Record<string, unknown>
    const keys = Object.keys(map).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stringifyStable(map[k])}`).join(',')}}`
  }
  return 'null'
}

/**
 * Rewrite every saved search query that names `old` via `kind`/`field`.
 * Shared by the tag and property rename paths — both have to keep saved
 * searches pointing at the thing the user renamed, or the search silently
 * stops matching.
 */
export function rewriteSavedQueries(db: Database, rename: { kind: string; field: string; old: string; next: string }, now: number): void {
  const { kind, field, old, next } = rename
  const rows = rawAll(db, 'SELECT block_id, query_json FROM block_search_queries')
  for (const row of rows) {
    const blockId = row[0] as string
    const jsonText = row[1] as string
    let value: unknown
    try {
      value = JSON.parse(jsonText)
    } catch {
      // why: malformed JSON: leave it. setBlockKind clears such rows itself.
      continue
    }
    if (rewriteFilterField(value, kind, field, old, next)) {
      const updated = stringifyStable(value)
      statement(db, 'UPDATE block_search_queries SET query_json = ?, updated_at = ? WHERE block_id = ?').run(updated, now, blockId)
      // Bump the search-node block so org-sync picks up the JSON.
      statement(db, 'UPDATE blocks SET updated_at = ? WHERE id = ?').run(now, blockId)
    }
  }
}
