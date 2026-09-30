// Database open + migrate + seed.
//
// Port of src-tauri/src/db/mod.rs `init_db` / `open_readonly_connection`.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { runMigrations } from './migrations/index.js'
import { seedIfNeeded } from './seed.js'

export const DB_FILENAME = 'aleph.db'

/** Every file SQLite creates for the index. */
export const DB_FILES = [DB_FILENAME, `${DB_FILENAME}-wal`, `${DB_FILENAME}-shm`] as const

/**
 * Delete the index, so the next open builds it from the org file: on a
 * workspace switch, and when the index is corrupt.
 */
export function removeIndex(appDataDir: string): void {
  for (const name of DB_FILES) {
    const p = join(appDataDir, name)
    if (!existsSync(p)) continue
    try {
      rmSync(p)
    } catch (err) {
      console.error(`[db] failed to remove ${p}:`, err)
    }
  }
}

/**
 * Open (creating if needed) the derived SQLite index, run every migration, and
 * seed the anchors.
 *
 * WAL is enabled so the background org flusher can read on a second
 * connection without blocking writes from IPC handlers.
 */
export function openDatabase(appDataDir: string): Db {
  mkdirSync(appDataDir, { recursive: true })
  const db = new Database(join(appDataDir, DB_FILENAME))

  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  runMigrations(db)
  seedIfNeeded(db)

  return db
}

/**
 * A second, read-only connection to the same database. WAL lets this read
 * concurrently while the main connection writes, so the background org sync
 * never blocks an IPC call.
 */
export function openReadonlyConnection(appDataDir: string): Db {
  const db = new Database(join(appDataDir, DB_FILENAME), { readonly: true })
  db.pragma('journal_mode = WAL')
  return db
}

export { runMigrations } from './migrations/index.js'
export {
  seedIfNeeded,
  ROOT_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  SCHEMA_BLOCK_ID,
} from './seed.js'
export { SCHEMA_VERSION } from './schema.js'
