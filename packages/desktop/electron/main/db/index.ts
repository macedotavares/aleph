// Database open + migrate + seed.
//
// Port of src-tauri/src/db/mod.rs `init_db` / `open_readonly_connection`.
//
// Each workspace keeps its index in a folder of its own
// (`../workspace-index.ts`); every function here takes that folder.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { runMigrations } from './migrations/index.js'
import { seedIfNeeded } from './seed.js'

export const DB_FILENAME = 'index.db'

/** The one index every workspace shared until P1, in the app data folder. */
export const LEGACY_DB_FILENAME = 'aleph.db'

/** Every file SQLite creates for an index named `name`. */
export function indexFiles(name: string = DB_FILENAME): string[] {
  return [name, `${name}-wal`, `${name}-shm`]
}

/**
 * Delete the index in `dir`, so the next open builds it from the org file:
 * when it is corrupt, and for Rebuild Index.
 */
export function removeIndex(dir: string, name: string = DB_FILENAME): void {
  for (const file of indexFiles(name)) {
    const p = join(dir, file)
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
export function openDatabase(dir: string, name: string = DB_FILENAME): Db {
  mkdirSync(dir, { recursive: true })
  const db = new Database(join(dir, name))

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
export function openReadonlyConnection(dir: string): Db {
  const db = new Database(join(dir, DB_FILENAME), { readonly: true })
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
