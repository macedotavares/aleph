// The three full-text indexes the one replaced (S5, docs/plans/s5-one-search.md):
// the pickers' `blocks_fts` (V8), Cmd+F's trigrams `search_fts` (V31) and the
// notes' `notes_fts` (V45), with their triggers. Every reader reads
// `search_words` (v18) by the search rule. The triggers' pause,
// `search_fts_paused`, stays under its name: `search_words`' triggers read it.

import type { Database } from 'better-sqlite3'

export function v19(db: Database): void {
  db.exec(`
    DROP TRIGGER IF EXISTS blocks_fts_insert;
    DROP TRIGGER IF EXISTS blocks_fts_delete;
    DROP TRIGGER IF EXISTS blocks_fts_update;
    DROP TRIGGER IF EXISTS search_fts_insert;
    DROP TRIGGER IF EXISTS search_fts_delete;
    DROP TRIGGER IF EXISTS search_fts_update;
    DROP TRIGGER IF EXISTS notes_fts_insert;
    DROP TRIGGER IF EXISTS notes_fts_delete;
    DROP TRIGGER IF EXISTS notes_fts_update;
    DROP TABLE IF EXISTS blocks_fts;
    DROP TABLE IF EXISTS search_fts;
    DROP TABLE IF EXISTS notes_fts;
  `)
}
