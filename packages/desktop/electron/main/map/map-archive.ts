// The map's two archives (docs/plans/map-section.md, The drawing), one shape:
// the built-in world in the app's resources (`map/world.db`, written by
// `pnpm map:world`), and the pieces kept from the web in app data
// (`map-pieces.db`, never in the workspace folder, which syncs). A tile is
// kept by its zoom and place, gzipped as the web serves it; a font or the
// style's icons by their path. A tile with no data (open sea at some zooms)
// is kept empty, so the map knows it and never asks for it again.

import type { Database } from 'better-sqlite3'

export const ARCHIVE_SCHEMA = `
CREATE TABLE IF NOT EXISTS tiles (
  z INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  data BLOB NOT NULL,
  fetched_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (z, x, y)
);
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  data BLOB NOT NULL,
  gzipped INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS tiles_used ON tiles (used_at);
CREATE INDEX IF NOT EXISTS files_used ON files (used_at);
`

export function prepareArchive(db: Database): void {
  db.exec(ARCHIVE_SCHEMA)
}

/** A piece as an archive holds it. */
export interface ArchivedPiece {
  data: Buffer
  gzipped: boolean
  fetchedAt: number
}
