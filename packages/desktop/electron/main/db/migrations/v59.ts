import type { Database } from 'better-sqlite3'

// A tagged row's text built from its fields (docs/plans/built-text.md, D7).
//
// `tag_text_formulas` holds each tag whose formula builds its rows' text: a
// tag's `:TEXT_BY: formula`, its formula the tag's first formula row (D1).
//
// `built_rows` holds a row while a tag builds it, or after building stopped
// on it (an edit of its heading outside Aleph, D6): the tag that builds it
// (`tag_id`, the one the row had first, D8), its typed text with its links
// and markup (`typed`; `blocks.content` holds the built text, the heading),
// whether building stopped, where the typed text stands in the built text
// for the row's editor (`place`, `before`, `after`, D11), and the token of a
// build that failed (`error`). A load fills it from the files' keys
// (`services/built-rows.ts`).
//
// `builds_owed` is the log of rows (`b`) and tags (`t`) whose text a write
// left to build (D9), settled by the drain and by steps.
export function v59(db: Database): void {
  db.exec(`
    CREATE TABLE tag_text_formulas (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE);
    CREATE TABLE built_rows (
      block_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
      tag_id TEXT REFERENCES blocks(id) ON DELETE SET NULL,
      typed TEXT NOT NULL,
      stopped INTEGER NOT NULL DEFAULT 0,
      place TEXT NOT NULL DEFAULT 'none',
      before TEXT NOT NULL DEFAULT '',
      after TEXT NOT NULL DEFAULT '',
      error TEXT
    );
    CREATE INDEX idx_built_rows_tag ON built_rows(tag_id);
    CREATE TABLE builds_owed (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
  `)
}
