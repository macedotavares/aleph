// The instance's schema changes after the baseline (`../schema.ts`), in order. The migration
// at position i takes a database from version BASELINE_VERSION + i to the next. Forward-only
// (CLAUDE.md rule 6): a change is a new function at the end of the list, never an edit to one
// already in it. The version is SQLite's `user_version`.

import type { DatabaseSync } from 'node:sqlite'
import { BASELINE_SCHEMA, BASELINE_VERSION } from '../schema.js'
import { inTransaction } from '../transaction.js'

/**
 * Version 2, the inbox (docs/formats/instance-api.md, The inbox): the invitations left for each
 * person, one for each sender and room, with the handle and the domain the sender stated for the
 * operator to read, and the requests about an inbox the instance has answered, each kept until
 * its time has passed. An invitation its person deleted keeps its row with no `document`, so that
 * its sender is answered as before (The inbox, What a delete leaves).
 */
function addInbox(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE inbox (
  person      TEXT NOT NULL REFERENCES authors(author),
  sender      TEXT NOT NULL,
  room        TEXT NOT NULL,
  sent_at     TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  handle      TEXT NOT NULL,
  domain      TEXT NOT NULL,
  document    BLOB,
  received_at TEXT NOT NULL,
  PRIMARY KEY (person, sender, room)
) STRICT;
CREATE INDEX inbox_sender ON inbox(sender);

CREATE TABLE requests_seen (
  fingerprint TEXT PRIMARY KEY,
  until       TEXT NOT NULL
) STRICT;
CREATE INDEX requests_seen_until ON requests_seen(until);
`)
}

export const MIGRATIONS: ReadonlyArray<(db: DatabaseSync) => void> = [addInbox]

/** The version a database has once every migration has run. */
export const DATABASE_VERSION = BASELINE_VERSION + MIGRATIONS.length

const versionOf = (db: DatabaseSync): number => Number(db.prepare('PRAGMA user_version').get()?.['user_version'])

/** Makes one change and records the version it reaches, both or neither. */
function reach(db: DatabaseSync, version: number, change: (db: DatabaseSync) => void): void {
  inTransaction(
    db,
    () => {
      change(db)
      db.exec(`PRAGMA user_version = ${version}`)
    },
    () => true,
  )
}

function createBaseline(db: DatabaseSync): void {
  // A file at version 0 that holds a table is some other program's.
  if (db.prepare('SELECT 1 FROM sqlite_master LIMIT 1').get() !== undefined) throw new Error("The file holds a database that is not an instance's.")
  reach(db, BASELINE_VERSION, () => {
    db.exec(BASELINE_SCHEMA)
  })
}

/** Gives an empty database the baseline and runs what a lower version still misses. Throws for a higher version. */
export function runMigrations(db: DatabaseSync): void {
  if (versionOf(db) === 0) createBaseline(db)
  const version = versionOf(db)
  if (version > DATABASE_VERSION) {
    throw new Error(`The database is at version ${version}, written by a newer instance. This one reads up to ${DATABASE_VERSION}.`)
  }
  for (const [i, migrate] of MIGRATIONS.slice(version - BASELINE_VERSION).entries()) reach(db, version + i + 1, migrate)
}
