// The names a renamed node's holders may still show in the files (EA15b part
// 2d, docs/plans/ea15-the-budgets.md, decision 12). While a node is listed in
// `labels_behind` (v40), its holders' files catch up a step at a time, and a
// label read from one of them meanwhile (a row edited outside Aleph, a
// rebuild from the files after a quit mid-catch-up) may be the node's old
// name, which Aleph wrote: it follows the node, where a load alone would
// read it as a label of your own (`../../services/labels-behind.ts`,
// `followBehind`).
//
// `labels_behind_names` holds, for each listed node, every name a holder's
// file can hold. Two writers fill it:
//
// - the trigger, replaced here, records the name from before, once, when a
//   node enters the list: the name every holder's file holds then;
// - the writer records, at every render, the name a holder rendered now
//   would take (`recordWrittenNames`).
//
// The names a typing passes through are never recorded, since no holder is
// written with them: a label of your own that equals one stays yours. A
// node's names go with its row once its last holder's file lands
// (`clearBehind`). An index already mid-catch-up when this runs has no names
// for the nodes it lists until that catch-up ends.
//
// The trigger's statements stand in this order, and none takes a conflict
// clause: an outer upsert's would override it (`../../org-sync/org-writer.ts`,
// the writer's own triggers).

import type { Database } from 'better-sqlite3'

export function v42(db: Database): void {
  db.exec(`
    CREATE TABLE labels_behind_names (id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (id, name)) WITHOUT ROWID;
    DROP TRIGGER labels_behind_renamed;
    CREATE TRIGGER labels_behind_renamed AFTER UPDATE OF content, kind ON blocks
      WHEN aleph_value_label(OLD.content, OLD.kind) IS NOT aleph_value_label(NEW.content, NEW.kind)
        AND EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = NEW.id AND value = '')
    BEGIN
      INSERT INTO labels_behind_names (id, name)
        SELECT NEW.id, aleph_value_label(OLD.content, OLD.kind)
         WHERE NOT EXISTS (SELECT 1 FROM labels_behind WHERE id = NEW.id)
           AND NOT EXISTS (SELECT 1 FROM labels_behind_names WHERE id = NEW.id AND name = aleph_value_label(OLD.content, OLD.kind));
      DELETE FROM labels_behind WHERE id = NEW.id;
      INSERT INTO labels_behind (id) VALUES (NEW.id);
    END;
  `)
}
