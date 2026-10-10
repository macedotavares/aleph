// V45: a search node's Text clause reads notes (Miguel's answer of
// 2026-10-08, TASKS.md, Search; spec §6.7). The word index the pickers and
// unlinked mentions read, `blocks_fts` (V8), holds the text alone, and a
// match inside a note must never reach them, so notes take an index of
// their own with the same tokenizer: `notes_fts`, over `blocks.note`, kept
// in step by triggers that rest while `search_fts_paused` holds its row
// (V31, V35), indexed in bulk with the other two (`services/full-text.ts`)
// and rebuilt after a load. The clause asks both, every word a prefix in
// either.

import type { Database } from 'better-sqlite3'

export function v45(db: Database): void {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notes_fts'").get()
  if (exists !== undefined) return
  db.exec(`
    CREATE VIRTUAL TABLE notes_fts USING fts5(
      note,
      content = 'blocks', content_rowid = 'rowid'
    );
    CREATE TRIGGER notes_fts_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO notes_fts(rowid, note) VALUES (new.rowid, new.note);
    END;
    CREATE TRIGGER notes_fts_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, note) VALUES ('delete', old.rowid, old.note);
    END;
    CREATE TRIGGER notes_fts_update AFTER UPDATE OF note ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO notes_fts(notes_fts, rowid, note) VALUES ('delete', old.rowid, old.note);
      INSERT INTO notes_fts(rowid, note) VALUES (new.rowid, new.note);
    END;
    INSERT INTO notes_fts(notes_fts) VALUES ('rebuild');
  `)
}
