// A year's, a month's and a day's times are their date's first moment in the
// home zone (docs/plans/leaner-files.md, decision 10): the files write none,
// and a load gives them their date. The write paths set `updated_at` to the
// moment of a write, and a note, a view, a tag or a value on a day reaches
// several of them; this trigger sets a calendar block's back to its
// `created_at`, so the index between loads holds what a load builds. It reads
// the id alone: a year, month or day whose id is its date's. One with a
// random id (a hand edit, another workspace) can drift until its next load.
// `recursive_triggers` is on: the inner update meets the `WHEN` false.

import type { Database } from 'better-sqlite3'

export function v45(db: Database): void {
  db.exec(`
    CREATE TRIGGER calendar_times_hold AFTER UPDATE OF updated_at ON blocks
      WHEN NEW.id GLOB '00000000-0000-0000-0003-*' AND NEW.updated_at IS NOT NEW.created_at
    BEGIN
      UPDATE blocks SET updated_at = NEW.created_at WHERE id = NEW.id;
    END;
  `)
}
