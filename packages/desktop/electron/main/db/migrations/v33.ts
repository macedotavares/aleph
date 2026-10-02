// V33: asset widths keyed by block AND path (A2 follow-up, 2026-10-02,
// docs/plans/attachments.md). V32 keyed the resized width by block alone,
// which was right for the sole-image row and wrong the same night: an
// expanded chip preview resizes too, and one row can hold several images.
// The table is hours old and holds no user data worth carrying, so it is
// recreated under the composite key.

import type { Database } from 'better-sqlite3'

export function v33(db: Database): void {
  const cols = db.prepare("PRAGMA table_info('asset_widths')").all() as Array<{ name: string }>
  if (cols.some(c => c.name === 'path')) return
  db.exec(`
    DROP TABLE IF EXISTS asset_widths;
    CREATE TABLE asset_widths (
      block_id TEXT NOT NULL,
      path TEXT NOT NULL,
      width INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (block_id, path)
    );
  `)
}
