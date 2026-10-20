import type { Database } from 'better-sqlite3'

// The workspace's own copies of the trash list, graph positions and image
// widths (V2, docs/plans/v2-self-contained-workspace.md): each file in
// `.aleph/`, with its hash and time as this Mac last wrote or read it, as
// `org_file_state` records the org file's. It tells an index that moved
// ahead of a file (Aleph stopped before writing it) from a file changed
// outside (`../../workspace-files.ts`).
export function v11(db: Database): void {
  db.exec(`
    CREATE TABLE aleph_file_state (
      name        TEXT PRIMARY KEY,
      sha256      TEXT NOT NULL,
      written_at  INTEGER NOT NULL
    )
  `)
}
