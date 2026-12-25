// Opening the instance's database file: where it may sit, and how SQLite is set for it.

import { existsSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from './migrations/index.js'

/**
 * Opens the database at `file`, making it when it isn't there, and brings it up to date.
 * A folder that holds a `home.org` is a workspace, which a sync may copy while SQLite
 * writes, so no database is opened in one.
 */
export function openDatabase(file: string): DatabaseSync {
  const folder = path.dirname(path.resolve(file))
  if (existsSync(path.join(folder, 'home.org'))) {
    throw new Error(`The database can't be in ${folder}, which holds a home.org and is therefore a workspace.`)
  }
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  runMigrations(db)
  return db
}
