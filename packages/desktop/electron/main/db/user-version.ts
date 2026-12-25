// The schema version of a database beside the index (activity.db, published.db):
// SQLite's `user_version`, one migration a version (rule §6).

import type { Database } from 'better-sqlite3'
import { present } from '@aleph/shared'

/** Runs each migration past the stored version, in order, each with its version in one transaction. */
export function migrateByUserVersion(db: Database, migrations: ReadonlyArray<(db: Database) => void>): void {
  const version = db.pragma('user_version', { simple: true }) as number
  for (let v = version; v < migrations.length; v++) {
    db.transaction(() => {
      present(migrations[v])(db)
      db.pragma(`user_version = ${v + 1}`)
    })()
  }
}
