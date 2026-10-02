// V32: image attachment widths (A2, docs/plans/attachments.md). The width
// the resize thumb drags an image row to, per block — a local convenience
// like the trash list and the graph's node positions: never written to the
// org file, deliberately kept across loads (org-sync/load.ts wipes an
// allowlist this table is not on) and carried into a rebuilt index
// (open-workspace.ts, LocalState).

import type { Database } from 'better-sqlite3'

export function v32(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS asset_widths (
      block_id TEXT PRIMARY KEY,
      width INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `)
}
