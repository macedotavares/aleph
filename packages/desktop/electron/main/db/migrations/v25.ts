// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'

export function v25(db: Database): void {
  // V25: the lines before the file's first heading (`#+title:`), which
  // belong to no block. One row at most (change 1).
  db.exec('CREATE TABLE IF NOT EXISTS org_preamble (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT NOT NULL);')
}
