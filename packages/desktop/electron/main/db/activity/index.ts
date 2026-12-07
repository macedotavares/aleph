// activity.db: the activity log, beside the workspace's index. A file of its
// own, as vectors.db is, so no rebuild of the index touches it and its writes
// leave the index's connection alone.
//
// Its schema version is SQLite's `user_version`. One file per migration
// (rule §6), each run once, in order, past the stored version.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { v01 } from './v01.js'
import { v02 } from './v02.js'
import { v03 } from './v03.js'
import { v04 } from './v04.js'
import { present } from '@aleph/shared'

export const ACTIVITY_DB_FILENAME = 'activity.db'

const MIGRATIONS: Array<(db: Db) => void> = [v01, v02, v03, v04]

export function migrateActivityDb(db: Db): void {
  const version = db.pragma('user_version', { simple: true }) as number
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      present(MIGRATIONS[v])(db)
      db.pragma(`user_version = ${v + 1}`)
    })()
  }
}

/** Open (creating if needed) the activity log in the index folder `dir`. */
export function openActivityDb(dir: string): Db {
  mkdirSync(dir, { recursive: true })
  const db = new Database(join(dir, ACTIVITY_DB_FILENAME))
  db.pragma('journal_mode = WAL')
  // A log: an event lost to a power cut costs nothing, and a commit that
  // waits on the disk would sit on every keystroke's write.
  db.pragma('synchronous = NORMAL')
  migrateActivityDb(db)
  return db
}
