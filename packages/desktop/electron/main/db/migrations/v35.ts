// V35: the older full-text index (`blocks_fts`, V8) keeps step with `blocks`
// the way Cmd+F's does (V31), P3,
// docs/plans/p3-tag-changes-without-a-row-per-block.md.
//
// - Its triggers rest while `search_fts_paused` holds its row. A load pauses
//   both indexes and rebuilds them after; the template broadcast pauses them
//   and indexes the rows it added in one statement each
//   (`services/full-text.ts`). FTS5 pays about 25 µs for a row a trigger
//   adds and well under one for a row added in bulk, which made a Template
//   row on a tag with 7,000 blocks cost more in indexing than in copying.
// - Its update trigger fires on a change of `content` only, the one column
//   it indexes. It fired on every update, so each `updated_at` bump (a tag
//   deleted bumps every carrier) took a row out of the index and put it back.
//
// The bodies are V8's. Recreated once: an index whose insert trigger already
// names the pause is left alone.

import type { Database } from 'better-sqlite3'

export function v35(db: Database): void {
  const sql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'blocks_fts_insert'")
    .pluck()
    .get() as string | undefined
  if (sql !== undefined && sql.includes('search_fts_paused')) return
  db.exec(`
    DROP TRIGGER IF EXISTS blocks_fts_insert;
    DROP TRIGGER IF EXISTS blocks_fts_delete;
    DROP TRIGGER IF EXISTS blocks_fts_update;
    CREATE TRIGGER blocks_fts_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO blocks_fts(rowid, content) VALUES (new.rowid, new.content);
    END;
    CREATE TRIGGER blocks_fts_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO blocks_fts(blocks_fts, rowid, content) VALUES('delete', old.rowid, old.content);
    END;
    CREATE TRIGGER blocks_fts_update AFTER UPDATE OF content ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO blocks_fts(blocks_fts, rowid, content) VALUES('delete', old.rowid, old.content);
      INSERT INTO blocks_fts(rowid, content) VALUES (new.rowid, new.content);
    END;
  `)
}
