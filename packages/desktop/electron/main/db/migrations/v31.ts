// V31: Cmd+F's own index (S3, docs/plans/s3-search-box.md). FTS5 with the
// trigram tokenizer, accents folded, over each block's text and its note,
// reading them from `blocks` (external content), so a typo still matches
// ("lusomra" shares most of its trigrams with "Lusomar") and so does a word
// in a note. `blocks_fts` stays as the pickers and unlinked mentions use it:
// a match inside a note never reaches "Link this".
//
// A load pauses the triggers (a row in `search_fts_paused`, inside its
// transaction) and rebuilds the index once after it: keeping it row by row
// doubled a 100,000-block load.

import type { Database } from 'better-sqlite3'

export function v31(db: Database): void {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'search_fts'").get()
  if (exists !== undefined) return
  db.exec(`
    CREATE TABLE search_fts_paused (id INTEGER PRIMARY KEY CHECK (id = 1));
    CREATE VIRTUAL TABLE search_fts USING fts5(
      content, note,
      content = 'blocks', content_rowid = 'rowid',
      tokenize = 'trigram remove_diacritics 1'
    );
    CREATE TRIGGER search_fts_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_fts(rowid, content, note) VALUES (new.rowid, new.content, new.note);
    END;
    CREATE TRIGGER search_fts_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_fts(search_fts, rowid, content, note) VALUES ('delete', old.rowid, old.content, old.note);
    END;
    CREATE TRIGGER search_fts_update AFTER UPDATE OF content, note ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_fts(search_fts, rowid, content, note) VALUES ('delete', old.rowid, old.content, old.note);
      INSERT INTO search_fts(rowid, content, note) VALUES (new.rowid, new.content, new.note);
    END;
    INSERT INTO search_fts(search_fts) VALUES ('rebuild');
  `)
}
