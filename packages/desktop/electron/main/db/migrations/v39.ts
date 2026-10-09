// V39: a Date definition's "with time" flag (docs/plans/datetime.md, DT1),
// its `:TIME: true` line. Absent in the file means a day.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v39(db: Database): void {
  addColumnIfMissing(
    db,
    'property_definitions',
    'with_time',
    'ALTER TABLE property_definitions ADD COLUMN with_time INTEGER NOT NULL DEFAULT 0;',
  )
}
