// What the migrations share. Moved out of `db/migrations.ts` on 2026-09-30.

import type { Database } from 'better-sqlite3'
import * as schema from '../schema.js'

export const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005'
export const LIBRARY_BLOCK_ID = '00000000-0000-0000-0000-000000000002'

export function nowMs(): number {
  return Date.now()
}

/** Does `table` have a column called `column`? */
export function hasColumn(db: Database, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  return rows.some(r => r.name === column)
}

/** Add a column only when it is missing. SQLite has no ALTER … IF NOT EXISTS. */
export function addColumnIfMissing(db: Database, table: string, column: string, ddl: string): void {
  if (!hasColumn(db, table, column)) db.exec(ddl)
}

export function blockPropertiesSql(db: Database): string {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='block_properties'")
    .get() as { sql?: string } | undefined
  return row?.sql ?? ''
}

/** Rebuild block_properties so its CHECK constraint admits 'trashed'. */
export function rebuildBlockProperties(db: Database): void {
  db.exec('PRAGMA foreign_keys=OFF;')
  db.exec(schema.REBUILD_BLOCK_PROPERTIES)
  db.exec('PRAGMA foreign_keys=ON;')
}
