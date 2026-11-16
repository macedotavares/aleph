import type { Database } from 'better-sqlite3'

// A list's filter (docs/plans/view-filter.md): the rows under it a search
// node's criteria match, each under its parents. The query's JSON, as a
// search node's is kept; written to the list's drawer as `:WHERE:`.
export function v31(db: Database): void {
  db.exec('ALTER TABLE block_views ADD COLUMN where_query TEXT')
}
