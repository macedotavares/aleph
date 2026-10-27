// The one full-text index (S5, docs/plans/s5-one-search.md, The index).
//
// `search_words` holds each row's words as the search rule cuts them
// (`searchWords`, @aleph/shared), in three columns: its text as it shows (a
// link by its label, its address left out; a code block's whole code), its
// other names, and its note, each a list of folded words joined by spaces.
// FTS5 splits them only at the spaces, so the index and the rule agree. The
// table keeps no copy of the text. The index's triggers call these
// functions to keep it as rows change (migration v18); every connection
// that writes the index registers them (`registerIndexFunctions`).
// `search_dictionary` lists the table's words, with the rows holding each.

import type { Database } from 'better-sqlite3'
import { flattenOrgLabel } from '@aleph/org'
import { CODE_KIND, searchWords } from '@aleph/shared'
import { readNames } from '../services/names.js'

/** A text's words, joined: a link read as its label first, which a text without one skips. */
function wordsOfText(text: string): string {
  return searchWords(text.includes('[[') ? flattenOrgLabel(text) : text).join(' ')
}

/** What the text column holds for a row: its words as it shows, a code block's whole code. */
export function searchText(content: string, kind: string | null): string {
  return kind === CODE_KIND ? searchWords(content).join(' ') : wordsOfText(content)
}

/** What the names column holds for a row: the words of its other names. */
export function searchNames(aliases: string | null): string {
  return readNames(aliases).map(wordsOfText).filter((w) => w !== '').join(' ')
}

/** What the note column holds for a row. */
export function searchNote(note: string): string {
  return note === '' ? '' : wordsOfText(note)
}

export function registerSearchFunctions(db: Database): void {
  db.function('aleph_search_text', { deterministic: true }, (content: unknown, kind: unknown) =>
    searchText(typeof content === 'string' ? content : '', typeof kind === 'string' ? kind : null),
  )
  db.function('aleph_search_names', { deterministic: true }, (aliases: unknown) =>
    searchNames(typeof aliases === 'string' ? aliases : null),
  )
  db.function('aleph_search_note', { deterministic: true }, (note: unknown) => searchNote(typeof note === 'string' ? note : ''))
}

/** A row's three columns, from `blocks` aliased `b`, for an INSERT … SELECT into the table. */
export const SEARCH_COLUMNS_SQL =
  'b.rowid, aleph_search_text(b.content, b.kind), aleph_search_names(b.aliases), aleph_search_note(b.note)'

/** The table, its dictionary and the triggers that keep it: migration v18's. */
export const SEARCH_WORDS_SQL = `
  CREATE VIRTUAL TABLE search_words USING fts5(
    text, names, note,
    content = '', contentless_delete = 1,
    tokenize = 'unicode61 remove_diacritics 0',
    prefix = '1 2'
  );
  CREATE VIRTUAL TABLE search_dictionary USING fts5vocab(search_words, col);

  CREATE TRIGGER search_words_insert AFTER INSERT ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      INSERT INTO search_words (rowid, text, names, note)
        VALUES (new.rowid, aleph_search_text(new.content, new.kind), aleph_search_names(new.aliases), aleph_search_note(new.note));
    END;
  CREATE TRIGGER search_words_delete AFTER DELETE ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      DELETE FROM search_words WHERE rowid = old.rowid;
    END;
  CREATE TRIGGER search_words_update AFTER UPDATE OF content, kind, aliases, note ON blocks
    WHEN NOT EXISTS (SELECT 1 FROM search_fts_paused) BEGIN
      DELETE FROM search_words WHERE rowid = old.rowid;
      INSERT INTO search_words (rowid, text, names, note)
        VALUES (new.rowid, aleph_search_text(new.content, new.kind), aleph_search_names(new.aliases), aleph_search_note(new.note));
    END;
`

/** The table filled again from every row, as a load ends: its triggers rest through the load. */
export function fillSearchWords(db: Database): void {
  db.exec(`
    INSERT INTO search_words (search_words) VALUES ('delete-all');
    INSERT INTO search_words (rowid, text, names, note) SELECT ${SEARCH_COLUMNS_SQL} FROM blocks b;
  `)
}
