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

/**
 * Version 3, the waits for a change in an inbox (docs/formats/instance-api.md, Waiting for a
 * change). `inbox_marks` holds each person's mark, which a trigger raises by one with every row
 * of theirs that `inbox` gains, changes or loses, inside the transaction that makes the change,
 * so no path that changes an inbox leaves its mark behind. `inbox_waits` holds a row for each
 * wait while it is held, by its request's fingerprint, until the time it ends at: the count of a
 * person's waits is read from it, so no count is kept in memory between two requests.
 */
function addInboxWaits(db: DatabaseSync): void {
  const raise = (person: string) => `INSERT INTO inbox_marks (person, mark) VALUES (${person}, 1) ON CONFLICT (person) DO UPDATE SET mark = mark + 1;`
  db.exec(`
CREATE TABLE inbox_marks (
  person TEXT PRIMARY KEY,
  mark   INTEGER NOT NULL
) STRICT;

CREATE TRIGGER inbox_marked_on_insert AFTER INSERT ON inbox BEGIN ${raise('NEW.person')} END;
CREATE TRIGGER inbox_marked_on_update AFTER UPDATE ON inbox BEGIN ${raise('NEW.person')} END;
CREATE TRIGGER inbox_marked_on_delete AFTER DELETE ON inbox BEGIN ${raise('OLD.person')} END;

CREATE TABLE inbox_waits (
  fingerprint TEXT PRIMARY KEY,
  person      TEXT NOT NULL,
  until       TEXT NOT NULL
) STRICT;
CREATE INDEX inbox_waits_person ON inbox_waits(person, until);
CREATE INDEX inbox_waits_until ON inbox_waits(until);
`)
}

export const MIGRATIONS: ReadonlyArray<(db: DatabaseSync) => void> = [addInbox, addInboxWaits, addNodeReleases, addTakedowns, addOperator, addNodeLinks]

/** The version a database has once every migration has run. */
export const DATABASE_VERSION = BASELINE_VERSION + MIGRATIONS.length

const versionOf = (db: DatabaseSync): number => Number(db.prepare('PRAGMA user_version').get()?.['user_version'])

/**
 * Version 4, the release records (docs/plans/network-2-links.md, 2a, step 1): the latest of each
 * published node, with its number, its time and the time of the latest one announced. One that is unpublished loses its record.
 */
function addNodeReleases(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE node_releases (
  author       TEXT NOT NULL REFERENCES authors(author),
  id           TEXT NOT NULL,
  number       INTEGER NOT NULL,
  signed_at    TEXT NOT NULL,
  announced_at TEXT,
  fingerprint  TEXT NOT NULL,
  signer       TEXT NOT NULL,
  device       TEXT NOT NULL,
  document     BLOB NOT NULL,
  received_at  TEXT NOT NULL,
  PRIMARY KEY (author, id)
) STRICT;
`)
}

/**
 * Version 5, the operator's takedowns (docs/plans/takedown.md): each node taken down, with the reason
 * its author is told and the operator's own note, and every address it covers, so that the nodes under
 * it go with it. An author who leaves and comes back finds them still held.
 */
function addTakedowns(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE takedowns (
  author        TEXT NOT NULL REFERENCES authors(author),
  node          TEXT NOT NULL,
  taken_down_at TEXT NOT NULL,
  reason        TEXT NOT NULL,
  note          TEXT,
  PRIMARY KEY (author, node)
) STRICT;

CREATE TABLE taken_down (
  author TEXT NOT NULL,
  id     TEXT NOT NULL,
  node   TEXT NOT NULL,
  PRIMARY KEY (author, id, node),
  FOREIGN KEY (author, node) REFERENCES takedowns(author, node) ON DELETE CASCADE
) STRICT;
CREATE INDEX taken_down_node ON taken_down(author, node);
`)
}

/**
 * Version 6, the instance's operator (docs/plans/operator.md): the person whose signed orders the
 * instance takes, the SHA-256 of the code that makes someone the operator while one waits to be used,
 * each rule the operator set, by its name, and the keys the operator listed: those who may take a
 * handle, those who may open rooms on the relay, and those barred. `operator` and `operator_code` hold one row at most.
 */
function addOperator(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE operator (
  one        INTEGER PRIMARY KEY CHECK (one = 1),
  person     TEXT NOT NULL,
  claimed_at TEXT NOT NULL
) STRICT;

CREATE TABLE operator_code (
  one     INTEGER PRIMARY KEY CHECK (one = 1),
  digest  TEXT NOT NULL,
  made_at TEXT NOT NULL
) STRICT;

CREATE TABLE rules (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE listed_keys (
  list     TEXT NOT NULL CHECK (list IN ('handles', 'rooms', 'barred')),
  key      TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (list, key)
) STRICT;
`)
}

/**
 * Version 7, the private links (docs/formats/instance-api.md, The links): for each room, the last answer of its link
 * the instance took, and for one that opens something the room's open, the answer and a release's sealed bytes. A link
 * that closed keeps its row with none of the three, so that no older answer of the room's is taken again.
 */
function addNodeLinks(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE node_links (
  room        TEXT PRIMARY KEY,
  person      TEXT NOT NULL REFERENCES authors(author),
  node        TEXT NOT NULL,
  turn        INTEGER NOT NULL,
  seq         INTEGER NOT NULL,
  audience    TEXT NOT NULL,
  opens       TEXT NOT NULL,
  sig         TEXT NOT NULL,
  open        BLOB,
  answer      BLOB,
  digest      TEXT,
  sealed      BLOB,
  received_at TEXT NOT NULL,
  CHECK ((open IS NULL) = (answer IS NULL)),
  CHECK ((digest IS NULL) = (sealed IS NULL))
) STRICT;
CREATE INDEX node_links_person ON node_links(person, node);
CREATE UNIQUE INDEX node_links_open ON node_links(person, node) WHERE answer IS NOT NULL;
`)
}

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
