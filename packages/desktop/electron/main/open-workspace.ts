// Opening a workspace at launch: the index, then the org file loaded into it.
//
// The index is derived, so one that won't open or load is deleted and built
// again from the file. A file that still won't load is left alone: the first
// sync writes the index over the org file, and after a failed load the index
// holds the previous session's state, or nothing at all after a workspace
// switch. Writing that would replace the user's notes.

import type { Database } from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { openDatabase, removeIndex } from './db/index.js'

export type OpenedWorkspace = { ok: true; db: Database } | { ok: false; error: unknown }

export function openWorkspaceIndex(
  appDataDir: string,
  orgPath: string,
  load: (db: Database, content: string) => void,
): OpenedWorkspace {
  let content: string
  try {
    content = readFileSync(orgPath, 'utf8')
  } catch (error) {
    return { ok: false, error }
  }
  for (let attempt = 0; ; attempt++) {
    let db: Database | null = null
    try {
      db = openDatabase(appDataDir)
      load(db, content)
      return { ok: true, db }
    } catch (error) {
      try {
        db?.close()
      } catch {
        // A connection that failed to open has nothing to close.
      }
      if (attempt > 0) return { ok: false, error }
      console.error('[startup] the index failed to open or load; building it again:', error)
      removeIndex(appDataDir)
    }
  }
}
