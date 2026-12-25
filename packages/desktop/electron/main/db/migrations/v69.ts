import type { Database } from 'better-sqlite3'

// The instance a node is published on (docs/plans/n4-publish.md, 4.3): its
// domain, written to the node's drawer as `:PUBLISHED:`, or the text as the
// drawer holds it when that is no domain. Null for a node that isn't
// published. No file written before it holds the key, so a load fills the
// column with nothing new and the load's version stays. The marked rows are
// few and read at every open (`publishedRoots`), so a partial index holds
// them alone, as v65's does the icons: the read never takes `blocks` whole.
export function v69(db: Database): void {
  db.exec(`
    ALTER TABLE blocks ADD COLUMN published TEXT;
    CREATE INDEX IF NOT EXISTS idx_blocks_published ON blocks(published, id) WHERE published IS NOT NULL;
  `)
}
