import type { Database } from 'better-sqlite3'

// A renamed node's built holders (docs/plans/built-text.md, D9, case 2,
// stage 3). A node with a place of its own that values name (a person, a
// place, a row that is itself built) changes its text: each row being built
// that holds one of those values is left to the session's steps (`s`), on
// every computer, so typing a person's name rewrites no heading at each key
// and the rows follow a second after the typing pauses
// (`../../services/built-settle.ts`). The save that writes a row's new
// heading writes the label it shows with it, since any save that renders a
// holder writes its node's name as it stands; the rename's catch-up writes
// the labels of the holders no build changed.
//
// A value's node with no place of its own (a value typed in a cell) keeps
// v60's trigger, which logs its holders for the drain.
//
// No conflict clause, as in v60: an outer upsert's would override it.

export function v61(db: Database): void {
  db.exec(`
    CREATE TRIGGER builds_owed_renamed AFTER UPDATE OF content ON blocks
      WHEN OLD.content IS NOT NEW.content AND EXISTS (SELECT 1 FROM placements p WHERE p.block_id = NEW.id)
        AND EXISTS (SELECT 1 FROM block_property_values v WHERE v.ref_block_id = NEW.id)
    BEGIN
      INSERT INTO builds_owed (kind, id)
        SELECT DISTINCT 's', bp.block_id FROM block_property_values v
          JOIN block_properties bp ON bp.id = v.property_id
          JOIN built_rows r ON r.block_id = bp.block_id AND r.stopped = 0
         WHERE v.ref_block_id = NEW.id
           AND NOT EXISTS (SELECT 1 FROM builds_owed o WHERE o.kind = 's' AND o.id = bp.block_id);
    END;
  `)
}
