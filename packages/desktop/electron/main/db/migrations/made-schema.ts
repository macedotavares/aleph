// The schema the migrations leave in an empty index, kept so the next empty
// index this process makes takes it in one step.
//
// An empty index runs every migration since the baseline, which costs more
// with each one added: a new column, or one dropped, has SQLite read every
// trigger and view again. One process makes many: an index for each version
// History shows, a rebuild's, and one a test, where it was over half the time
// of some files (backlog #2467). The first still runs them all, so what they
// leave stays the one definition, and `made-schema.test.ts` compares the two.

import type { Database } from 'better-sqlite3'
import { present } from '@aleph/shared'
import { placeholders, quoteIdent } from '../sql.js'
import { statement } from '../statements.js'

/** One table, index, view or trigger as it was written, and the rows a migration put in it. */
interface Made {
  sql: string
  insert: string | null
  rows: unknown[][]
}

/** What the index `db` holds, in the order it was made. Read from one just migrated, with nothing else in it. */
export function readMadeSchema(db: Database): Made[] {
  // A virtual table makes its own shadow tables, and SQLite an index a UNIQUE or a primary key asks for (its `sql` is null).
  const objects = db
    .prepare(
      `SELECT m.type, m.name, m.sql, t.type AS kind FROM sqlite_master m LEFT JOIN pragma_table_list t ON t.schema = 'main' AND t.name = m.name AND m.type = 'table'
        WHERE m.sql IS NOT NULL AND m.name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND t.type IS NOT 'shadow' ORDER BY m.rowid`,
    )
    .all() as Array<{ type: string; name: string; sql: string; kind: string | null }>
  return objects.map(({ name, sql, kind }) => {
    const rows = kind === 'table' ? (statement(db, `SELECT * FROM ${quoteIdent(name)}`, { raw: true }).all() as unknown[][]) : []
    const insert = rows.length === 0 ? null : `INSERT INTO ${quoteIdent(name)} VALUES (${placeholders(present(rows[0]).length)})`
    return { sql, insert, rows }
  })
}

/** Makes `schema` in the empty index `db`. A table's rows go in as it is made, before any trigger on it. */
export function makeSchema(db: Database, schema: readonly Made[]): void {
  for (const { sql, insert, rows } of schema) {
    db.exec(sql)
    if (insert === null) continue
    const put = statement(db, insert)
    for (const row of rows) put.run(...row)
  }
}
