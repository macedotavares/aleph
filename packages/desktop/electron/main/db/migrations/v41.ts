// A field that holds a node is one of its places (docs/plans/exact-clones.md,
// revised 2026-11-19: "fields are other placements as well, like rows"), so
// `block_places` (v17) counts each value naming a node, and a node a value
// names has a row there whether it is placed or not. A value made, taken
// away or turned to another node logs the nodes it named into
// `count_changes`, and `settleCounts` (`../../services/kept-counts.ts`)
// counts them again; so does a stand-in's change (a link alone on a row
// counts while nothing is under it). Every node a value names, and every
// stand-in's target, is logged here once, so the first settle counts them
// as the rule now reads them.

import type { Database } from 'better-sqlite3'

export function v41(db: Database): void {
  db.exec(`
    CREATE TRIGGER count_changes_value_insert AFTER INSERT ON block_property_values
      WHEN NEW.ref_block_id IS NOT NULL BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('value', NEW.ref_block_id, NULL, 1);
    END;
    CREATE TRIGGER count_changes_value_delete AFTER DELETE ON block_property_values
      WHEN OLD.ref_block_id IS NOT NULL BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('value', OLD.ref_block_id, NULL, -1);
    END;
    CREATE TRIGGER count_changes_value_update AFTER UPDATE OF ref_block_id, property_id ON block_property_values
      WHEN OLD.ref_block_id IS NOT NEW.ref_block_id OR OLD.property_id IS NOT NEW.property_id BEGIN
      INSERT INTO count_changes (kind, id, other, delta)
        SELECT 'value', OLD.ref_block_id, NULL, -1 WHERE OLD.ref_block_id IS NOT NULL
        UNION ALL SELECT 'value', NEW.ref_block_id, NULL, 1 WHERE NEW.ref_block_id IS NOT NULL;
    END;
    CREATE TRIGGER count_changes_field_holder AFTER UPDATE OF block_id ON block_properties
      WHEN OLD.block_id IS NOT NEW.block_id BEGIN
      INSERT INTO count_changes (kind, id, other, delta)
        SELECT 'value', ref_block_id, NULL, 0 FROM block_property_values WHERE property_id = NEW.id AND ref_block_id IS NOT NULL;
    END;

    INSERT INTO count_changes (kind, id, other, delta)
      SELECT DISTINCT 'value', ref_block_id, NULL, 0 FROM block_property_values WHERE ref_block_id IS NOT NULL;
    INSERT INTO count_changes (kind, id, other, delta)
      SELECT DISTINCT 'value', target, NULL, 0 FROM block_links
       WHERE sole = 1 AND source_kind = 'block' AND kind IN ('id', 'ref');
  `)
}
