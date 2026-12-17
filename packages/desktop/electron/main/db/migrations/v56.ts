import type { Database } from 'better-sqlite3'

// A page's cover's place in its band (docs/plans/page-icons-and-covers.md,
// part 3b): how far down the picture its band shows, from 0 (its top) to 100
// (its bottom), as a Reposition left it. Kept per block and path, as an
// image's width is (`asset_widths`), never written to the org file: the
// index holds it, with a copy in `.aleph/cover-positions.json`. A cover with
// no row shows its centre.
export function v56(db: Database): void {
  db.exec(`CREATE TABLE cover_positions (
      block_id TEXT NOT NULL,
      path TEXT NOT NULL,
      y REAL NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (block_id, path)
    )`)
}
