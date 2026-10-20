import type { Database } from 'better-sqlite3'

// A trail's question (TQ3, docs/plans/trail-queries.md): X and Y, from the
// trail's `:FROM:` and `:TO:`, each a block and the label its link reads,
// as a search node's query is `block_search_queries`. An end the file holds
// as text and no link keeps the text as its label, with no id.
export function v10(db: Database): void {
  db.exec(`
    CREATE TABLE block_trails (
      block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
      from_id     TEXT,
      from_label  TEXT NOT NULL,
      to_id       TEXT,
      to_label    TEXT NOT NULL,
      updated_at  INTEGER NOT NULL
    );
    CREATE INDEX block_trails_from ON block_trails(from_id);
    CREATE INDEX block_trails_to ON block_trails(to_id);
  `)
}
