// The relay's schema changes after the baseline (`../schema.ts`), in order. The change at
// position i takes `relay.db` from version BASELINE_VERSION + i to the next. Forward-only
// (CLAUDE.md rule 6): a change is a new function at the end of the list, never an edit to one
// in it. The version is SQLite's `user_version`, written in the transaction of its change.

import type { DatabaseSync } from 'node:sqlite'
import { BASELINE_SCHEMA, BASELINE_VERSION } from '../schema.js'

const MIGRATIONS: ReadonlyArray<(db: DatabaseSync) => void> = [
  // 2: the owner's answer to a request its invitation can't take, kept in the knock's place for the person who asked.
  (db) => {
    db.exec(`
CREATE TABLE answers (
  room        TEXT NOT NULL REFERENCES rooms(room),
  person      TEXT NOT NULL,
  invite      TEXT NOT NULL,
  answer      BLOB NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (room, person)
) STRICT;
`)
  },
  // 3: the node's key wrapped for its owner's person key and computers (D23), one for each key it is for, kept beside the control log.
  (db) => {
    db.exec(`
CREATE TABLE owner_wraps (
  room        TEXT NOT NULL REFERENCES rooms(room),
  recipient   TEXT NOT NULL,
  kind        TEXT NOT NULL,
  document    BLOB NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (room, recipient)
) STRICT;
`)
  },
  // 4: the rooms a person was named in, found by their key at each welcome ("granted"), with no read of every room's wraps.
  (db) => {
    db.exec("CREATE INDEX wraps_person ON wraps(recipient, room) WHERE kind = 'person';")
  },
  // 5: a random mark beside each number, by which a device knows this store from an older copy of it (backlog #2417). Rows that stand get one each.
  (db) => {
    db.exec(`
ALTER TABLE control ADD COLUMN mark TEXT NOT NULL DEFAULT '';
ALTER TABLE records ADD COLUMN mark TEXT NOT NULL DEFAULT '';
ALTER TABLE checkpoints ADD COLUMN mark TEXT NOT NULL DEFAULT '';
ALTER TABLE checkpoints ADD COLUMN covers_mark TEXT;
UPDATE control SET mark = lower(hex(randomblob(16)));
UPDATE records SET mark = lower(hex(randomblob(16)));
UPDATE checkpoints SET mark = lower(hex(randomblob(16)));
`)
  },
  // 6: the copy of a room's node that a page reads through a link that lets people edit (backlog #2463), one for each room.
  (db) => {
    db.exec(`
CREATE TABLE readings (
  room        TEXT PRIMARY KEY REFERENCES rooms(room),
  envelope    BLOB NOT NULL,
  sealed      BLOB NOT NULL,
  received_at TEXT NOT NULL
) STRICT;
`)
  },
]

/** The version `relay.db` has once every change has run. */
export const RELAY_DB_VERSION = BASELINE_VERSION + MIGRATIONS.length

const versionOf = (db: DatabaseSync): number => Number(db.prepare('PRAGMA user_version').get()?.['user_version'])

/** Runs `change` and sets the version to `next`, both in one transaction or neither. */
function step(db: DatabaseSync, next: number, change: (db: DatabaseSync) => void): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    change(db)
    db.exec(`PRAGMA user_version = ${next}`)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/**
 * Brings `db` to `RELAY_DB_VERSION`: an empty file gets the baseline, and a lower version the
 * changes it misses. Throws for a file another program made, which holds tables at version 0,
 * and for a version a newer relay wrote. `to` stops at an earlier version, for a test of a file from then.
 */
export function migrateRelay(db: DatabaseSync, to = RELAY_DB_VERSION): void {
  if (versionOf(db) === 0) {
    if (db.prepare('SELECT 1 FROM sqlite_master LIMIT 1').get() !== undefined) throw new Error("The file holds a database that is not a relay's.")
    step(db, BASELINE_VERSION, () => {
      db.exec(BASELINE_SCHEMA)
    })
  }
  const version = versionOf(db)
  if (version > RELAY_DB_VERSION) throw new Error(`relay.db is at version ${version}, which a newer relay wrote. This one reads up to ${RELAY_DB_VERSION}.`)
  MIGRATIONS.slice(version - BASELINE_VERSION, to - BASELINE_VERSION).forEach((change, i) => {
    step(db, version + i + 1, change)
  })
}
