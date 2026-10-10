// V46: the Date definition's "with time" flag is gone (docs/plans/datetime.md,
// the picker's fourth look, 2026-10-11). The picker offers a time on every
// Date field and holds its draft until Done, so the flag's one job, closing
// the picker on a day's click, went with it. V39's column goes too, and the
// `:WITH_TIME:` drawer key is no longer read or written; no file of Miguel's
// carried it.

import type { Database } from 'better-sqlite3'
import { hasColumn } from './support.js'

export function v46(db: Database): void {
  if (!hasColumn(db, 'property_definitions', 'with_time')) return
  db.exec('ALTER TABLE property_definitions DROP COLUMN with_time;')
}
