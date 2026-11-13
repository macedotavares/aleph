// How full each calendar day is (TASKS.md, Calendar & dates, your answers
// of 2026-11-13): the rows under each day, every level down, kept as writes
// change them, so the busiest day is a seek at any size and the calendar
// picker scales its bars to it. Triggers log the parents a write's
// placements and trash entries touch into `day_rows_pending`, and
// `settleDayRows` (`../../services/day-rows.ts`) counts again the days
// above them before anything reads the counts. `*` asks for every day,
// which a load and this migration leave.

import type { Database } from 'better-sqlite3'

/** A parent logged once, by a select; never an upsert, which a trigger's own conflict clause would give way to. */
const log = (select: string) => `
  INSERT INTO day_rows_pending (id)
    SELECT DISTINCT logged.id FROM (${select}) logged
     WHERE logged.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM day_rows_pending d WHERE d.id = logged.id);`

export function v27(db: Database): void {
  db.exec(`
    CREATE TABLE day_rows (day_id TEXT PRIMARY KEY, rows INTEGER NOT NULL) WITHOUT ROWID;
    CREATE INDEX idx_day_rows_rows ON day_rows(rows);
    CREATE TABLE day_rows_pending (id TEXT PRIMARY KEY) WITHOUT ROWID;
    INSERT INTO day_rows_pending (id) VALUES ('*');

    CREATE TRIGGER day_rows_place_insert AFTER INSERT ON placements BEGIN
      ${log('SELECT NEW.parent_id AS id')}
    END;
    CREATE TRIGGER day_rows_place_delete AFTER DELETE ON placements BEGIN
      ${log('SELECT OLD.parent_id AS id')}
    END;
    CREATE TRIGGER day_rows_place_move AFTER UPDATE OF parent_id ON placements WHEN OLD.parent_id IS NOT NEW.parent_id BEGIN
      ${log('SELECT OLD.parent_id AS id UNION SELECT NEW.parent_id')}
    END;
    CREATE TRIGGER day_rows_trash_insert AFTER INSERT ON trash BEGIN
      ${log('SELECT parent_id AS id FROM placements WHERE block_id = NEW.block_id')}
    END;
    CREATE TRIGGER day_rows_trash_delete AFTER DELETE ON trash BEGIN
      ${log('SELECT parent_id AS id FROM placements WHERE block_id = OLD.block_id')}
    END;
  `)
}
