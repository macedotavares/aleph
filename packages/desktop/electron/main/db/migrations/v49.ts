// The Map's pins hear a field's source only as it turns to or from `trashed`
// (E104, docs/plans/e104-relaunch-fields-owed.md). Migration v37's trigger
// logged a field row's node twice into `pin_changes` on every change of its
// source. The pins read a source only as `bp.source != 'trashed'`
// (`../../services/place-pins.ts`), so a change between `tag` and `adhoc`
// cannot move a pin. The open's settle of the fields the last session owed
// turns such rows in bulk: after a tag deleted from 45,901 rows at a million
// blocks, 144,722 field rows logged 289,444 rows naming 45,901 notes, and the
// first page settled them for 706 ms to find nothing changed. The log now
// names what can move a pin: a source turned to or from `trashed`, or the
// row moved to another node.

import type { Database } from 'better-sqlite3'

export function v49(db: Database): void {
  db.exec(`
    DROP TRIGGER IF EXISTS pin_changes_field_row;
    CREATE TRIGGER pin_changes_field_row AFTER UPDATE OF source, block_id ON block_properties
      WHEN OLD.block_id IS NOT NEW.block_id OR (OLD.source = 'trashed') IS NOT (NEW.source = 'trashed') BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (OLD.block_id, 0), (NEW.block_id, 0);
    END;
  `)
}
