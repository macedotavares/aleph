// The relay's tables as a new `relay.db` gets them (docs/plans/shared-node.md, D37 and D38).
// Every time is text in the wire's form. A document is kept as the bytes it was checked as,
// and a record's sealed bytes as they arrived, which the relay can't read. Each room numbers
// its control documents, its records (a checkpoint among them) and its knocks from 1, and
// keeps the last number of each and the bytes it holds on its own row, so a write reads one
// row to know where it stands. A later change is a migration (`migrations/index.ts`), never
// an edit here.

export const BASELINE_VERSION = 1

export const BASELINE_SCHEMA = `
CREATE TABLE rooms (
  room      TEXT PRIMARY KEY,
  owner     TEXT NOT NULL,
  node      TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  controls  INTEGER NOT NULL DEFAULT 0,
  records   INTEGER NOT NULL DEFAULT 0,
  knocks    INTEGER NOT NULL DEFAULT 0,
  bytes     INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX rooms_owner ON rooms(owner);

CREATE TABLE control (
  room        TEXT NOT NULL REFERENCES rooms(room),
  n           INTEGER NOT NULL,
  records     INTEGER NOT NULL,
  document    BLOB NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (room, n)
) STRICT;

CREATE TABLE records (
  room        TEXT NOT NULL REFERENCES rooms(room),
  n           INTEGER NOT NULL,
  author      TEXT NOT NULL,
  device      TEXT NOT NULL,
  epoch       INTEGER NOT NULL,
  envelope    BLOB NOT NULL,
  sealed      BLOB NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (room, n)
) STRICT;

CREATE TABLE checkpoints (
  room        TEXT PRIMARY KEY REFERENCES rooms(room),
  n           INTEGER NOT NULL,
  covers      INTEGER NOT NULL,
  author      TEXT NOT NULL,
  device      TEXT NOT NULL,
  epoch       INTEGER NOT NULL,
  envelope    BLOB NOT NULL,
  sealed      BLOB NOT NULL,
  received_at TEXT NOT NULL
) STRICT;

CREATE TABLE wraps (
  room      TEXT NOT NULL REFERENCES rooms(room),
  epoch     INTEGER NOT NULL,
  recipient TEXT NOT NULL,
  kind      TEXT NOT NULL CHECK (kind IN ('person', 'device')),
  n         INTEGER NOT NULL,
  PRIMARY KEY (room, epoch, recipient)
) STRICT;

CREATE TABLE knocks (
  room        TEXT NOT NULL REFERENCES rooms(room),
  n           INTEGER NOT NULL,
  person      TEXT NOT NULL,
  request     BLOB NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (room, n)
) STRICT;
CREATE UNIQUE INDEX knocks_person ON knocks(room, person);
`
