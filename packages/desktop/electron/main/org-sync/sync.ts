// SQLite -> org file, written atomically.
//
// Port of the Rust `org::sync`.

import type { Database } from 'better-sqlite3'
import { renameSync, writeFileSync } from 'node:fs'
import { serialize } from '@aleph/org'
import { loadSerializeData } from './serialize-data.js'

/** Render the current database state as org text. */
export function serializeWorkspace(db: Database): string {
  return serialize(loadSerializeData(db))
}

/**
 * Write the current database state to `path`.
 *
 * Temp file then rename, so a crash mid-write cannot destroy the user's only
 * source of truth. The temp name REPLACES the final extension rather than
 * appending, matching the original: `ACME.org` becomes `ACME.org.tmp`, and
 * `my.notes.org` becomes `my.notes.org.tmp`. File watchers and recovery
 * tooling key on that name.
 */
export function syncWorkspace(db: Database, path: string): void {
  const content = serializeWorkspace(db)
  const lastDot = path.lastIndexOf('.')
  const lastSep = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const stem = lastDot > lastSep ? path.slice(0, lastDot) : path
  const tmp = `${stem}.org.tmp`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, path)
}
