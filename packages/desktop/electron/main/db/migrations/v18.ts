// The one full-text index (S5, docs/plans/s5-one-search.md, The index):
// `search_words`, each row's words as the search rule cuts them, in three
// columns (text, other names, note), its dictionary, and the triggers that
// keep it, filled here from what an index already holds. The three indexes
// it replaces stay until every reader has moved (v19).

import type { Database } from 'better-sqlite3'
import { SEARCH_COLUMNS_SQL, SEARCH_WORDS_SQL } from '../search-words.js'

export function v18(db: Database): void {
  db.exec(SEARCH_WORDS_SQL)
  db.exec(`INSERT INTO search_words (rowid, text, names, note) SELECT ${SEARCH_COLUMNS_SQL} FROM blocks b`)
}
