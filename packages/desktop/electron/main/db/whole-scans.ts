// Which of a statement's scans read one of the large tables whole (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md): a scan of the
// table, or of an index over all of it. A partial index holds only its
// rows, so a scan of one reads what it needs. `statement-scans.test.ts`
// holds the services to it, and the audit counts it per gesture for EA15's
// budgets (docs/plans/ea15-the-budgets.md).

import type { Database } from 'better-sqlite3'
import { present } from '@aleph/shared'

/** The tables no gesture may read whole. */
const LARGE_TABLES: ReadonlySet<string> = new Set(['blocks', 'placements', 'block_properties', 'block_property_values'])

/**
 * A walk of blocks in the order they changed, by `idx_blocks_updated_at`:
 * the one whole read the rule passes, since the walk stops when its page
 * fills (the pickers' `recent_blocks` read 48 rows). `statement-scans.test.ts`
 * and the budgets (`audit/budget-check.ts`, EA15c) pass it alike.
 */
export const WALK_BY_CHANGE = /^blocks: SCAN \w+ USING INDEX idx_blocks_updated_at$/

/** The database's partial indexes, by name. */
export function partialIndexes(db: Database): Set<string> {
  return new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql LIKE '%WHERE%'").pluck().all() as string[])
}

/** `sql`'s plan, a line a step; none for a statement whose tables are gone (a temporary table made and dropped since). */
export function planOf(db: Database, sql: string, args: readonly unknown[]): string[] {
  try {
    return (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) as Array<{ detail: string }>).map(r => r.detail)
  } catch {
    // why: a statement whose tables are gone has no plan to read.
    return []
  }
}

const NOT_AN_ALIAS = /^(WHERE|JOIN|ON|LEFT|INNER|CROSS|GROUP|ORDER|LIMIT|USING|WITH|SELECT|UNION|AND|OR|NOT|SET|VALUES)$/i

/** The large tables `plan` reads whole, each as `<table>: <the plan's line>`, `sql`'s aliases resolved. */
export function wholeScans(sql: string, plan: readonly string[], partial: ReadonlySet<string>): string[] {
  const aliases = new Map<string, string>()
  for (const m of sql.matchAll(/\b(?:FROM|JOIN)\s+(?:main\.)?(\w+)(?:\s+(?:AS\s+)?(\w+))?/gi)) {
    const table = present(m[1])
    if (!LARGE_TABLES.has(table)) continue
    aliases.set(table, table)
    const alias = m[2]
    if (alias !== undefined && !NOT_AN_ALIAS.test(alias)) aliases.set(alias, table)
  }
  const out: string[] = []
  for (const detail of plan) {
    const m = /^SCAN (\w+)(?: USING (?:COVERING )?INDEX (\w+))?/.exec(detail)
    if (m === null) continue
    const table = aliases.get(present(m[1]))
    if (table === undefined) continue
    if (m[2] !== undefined && partial.has(m[2])) continue
    out.push(`${table}: ${detail}`)
  }
  return out
}
