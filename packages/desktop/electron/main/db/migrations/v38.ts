// A day's page finds the Date values that cover it without reading the
// others (TASKS.md, Performance, 2026-10-28; docs/efficiency-audit.md, To
// check): a value of one day, or a moment on it, by its first ten
// characters; a range by its last day, so a day reads the ranges that end on
// it or after, and today's page only the ranges still running. Both indexes
// hold only values written as dates, so a field's text or a web link takes
// no room in them.
// `DATE_VALUES_COVERING_DAY_SQL` (`../../services/date-values.ts`) reads them.

import type { Database } from 'better-sqlite3'

export function v38(db: Database): void {
  db.exec(`
    CREATE INDEX idx_bpv_date_day ON block_property_values(substr(value, 1, 10))
      WHERE value GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' AND instr(value, '/') = 0;
    CREATE INDEX idx_bpv_date_range ON block_property_values(substr(value, instr(value, '/') + 1, 10))
      WHERE value GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*/*';
  `)
}
