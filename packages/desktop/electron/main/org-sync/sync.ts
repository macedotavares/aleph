// SQLite -> org file, written atomically.
//
// Port of the Rust `org::sync`.

import type { Database } from 'better-sqlite3'
import { renameSync, writeFileSync } from 'node:fs'
import { serialize } from '@aleph/org'
import { loadSerializeData } from './serialize-data.js'

/** What a write put in the file: the text, and every block it carries. */
export interface WrittenOrg {
  text: string
  written: Set<string>
}

/** Render the current database state as org text. */
export function serializeWorkspace(db: Database): string {
  return renderWorkspace(db).text
}

/** The text, with the blocks it carries (`serialize`'s `written`). */
export function renderWorkspace(db: Database): WrittenOrg {
  const written = new Set<string>()
  const text = serialize(loadSerializeData(db), written)
  return { text, written }
}

/**
 * Write the current database state to `path`, and return what was written.
 *
 * Temp file then rename, so a crash mid-write cannot destroy the user's only
 * source of truth. The temp name REPLACES the final extension rather than
 * appending, matching the original: `ACME.org` becomes `ACME.org.tmp`, and
 * `my.notes.org` becomes `my.notes.org.tmp`. File watchers and recovery
 * tooling key on that name.
 */
export function syncWorkspace(db: Database, path: string): WrittenOrg {
  const out = renderWorkspace(db)
  const lastDot = path.lastIndexOf('.')
  const lastSep = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const stem = lastDot > lastSep ? path.slice(0, lastDot) : path
  const tmp = `${stem}.org.tmp`
  writeFileSync(tmp, out.text, 'utf8')
  renameSync(tmp, path)
  return out
}
