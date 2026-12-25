// Opening the instance's database file: where it may sit, and how SQLite is set for it.

import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from './migrations/index.js'

/** The nearest of `folder` and the folders above it that holds a `home.org`, or undefined when none does. */
function workspaceAround(folder: string): string | undefined {
  for (let at = folder; ; at = path.dirname(at)) {
    if (existsSync(path.join(at, 'home.org'))) return at
    if (path.dirname(at) === at) return undefined
  }
}

/**
 * Opens the database at `file`, making it when it isn't there, and brings it up to date.
 * A folder that holds a `home.org` is a workspace, which a sync may copy with all it holds
 * while SQLite writes, so no database is opened in one, at any depth. A folder reached
 * through a link is judged where it really sits.
 */
export function openDatabase(file: string): DatabaseSync {
  const folder = path.dirname(path.resolve(file))
  // A folder that isn't there has no real path, and SQLite refuses it below.
  const workspace = workspaceAround(existsSync(folder) ? realpathSync(folder) : folder)
  if (workspace !== undefined) {
    throw new Error(`The database can't be in ${folder}, because ${workspace} holds a home.org and is therefore a workspace.`)
  }
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  runMigrations(db)
  return db
}
