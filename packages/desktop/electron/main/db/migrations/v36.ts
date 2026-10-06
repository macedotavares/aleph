// V36: a code block's header (C3, docs/plans/code-and-type.md), what follows
// `#+begin_src` in the file: the language first, then any switches and
// header arguments Emacs added, as written. NULL on every block but a code
// block that names a language.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v36(db: Database): void {
  addColumnIfMissing(db, 'blocks', 'code_header', 'ALTER TABLE blocks ADD COLUMN code_header TEXT;')
}
