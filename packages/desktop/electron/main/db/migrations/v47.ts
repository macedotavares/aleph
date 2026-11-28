// Which fields name each node, counted (EA15b part 9, E39,
// docs/plans/ea15-the-budgets.md). `value_fields` holds, for each node a
// value names and each definition of the fields holding those values, how
// many values: a write to a node 56,484 values name asked which fields name
// it by reading every one of them (`fieldsNaming` in
// `../../services/search-kept.ts`, 49.6 ms at 500k blocks), where this
// table answers in 0.01. `''` stands for a field with no definition, a key
// typed by hand.
//
// Five triggers keep it: a value made, deleted, or moved to another node or
// field row; a field row bound to another definition; a field row deleted.
// The last runs before the row goes and counts off its values, so the
// values its foreign key deletes after it find no field row and change
// nothing (and so for a field row an `INSERT OR REPLACE` writes again,
// whose values the foreign key deletes too). Named `count_changes_*`, they
// rest with the kept counts' triggers through a load, which fills the table
// after its rows (`fillCounts`, `../../services/kept-counts.ts`).
//
// The partial index on own labels serves every read of a node's values that
// keeps those with a label of their own (`value != ''`): the document's
// `ownLabelled` (`../../document/translator.ts`), 13.1 ms at 500k without
// it, 0.01 with it.
//
// The fill below costs 436 ms at 500k blocks, once, at the first open after
// this migration.

import type { Database } from 'better-sqlite3'

export function v47(db: Database): void {
  db.exec(`
    CREATE TABLE value_fields (
      node       TEXT NOT NULL,
      definition TEXT NOT NULL,
      count      INTEGER NOT NULL,
      PRIMARY KEY (node, definition)
    ) WITHOUT ROWID;

    CREATE INDEX idx_bpv_own_label ON block_property_values(ref_block_id) WHERE value != '';

    CREATE TRIGGER count_changes_value_fields_insert AFTER INSERT ON block_property_values
      WHEN NEW.ref_block_id IS NOT NULL BEGIN
      INSERT INTO value_fields (node, definition, count)
        SELECT NEW.ref_block_id, coalesce(bp.property_id, ''), 1 FROM block_properties bp WHERE bp.id = NEW.property_id
        ON CONFLICT (node, definition) DO UPDATE SET count = count + 1;
    END;

    CREATE TRIGGER count_changes_value_fields_delete AFTER DELETE ON block_property_values
      WHEN OLD.ref_block_id IS NOT NULL BEGIN
      UPDATE value_fields SET count = count - 1
       WHERE node = OLD.ref_block_id
         AND definition = (SELECT coalesce(property_id, '') FROM block_properties WHERE id = OLD.property_id);
      DELETE FROM value_fields WHERE node = OLD.ref_block_id AND count <= 0;
    END;

    CREATE TRIGGER count_changes_value_fields_update AFTER UPDATE OF ref_block_id, property_id ON block_property_values
      WHEN OLD.ref_block_id IS NOT NEW.ref_block_id OR OLD.property_id IS NOT NEW.property_id BEGIN
      UPDATE value_fields SET count = count - 1
       WHERE OLD.ref_block_id IS NOT NULL AND node = OLD.ref_block_id
         AND definition = (SELECT coalesce(property_id, '') FROM block_properties WHERE id = OLD.property_id);
      DELETE FROM value_fields WHERE node = OLD.ref_block_id AND count <= 0;
      INSERT INTO value_fields (node, definition, count)
        SELECT NEW.ref_block_id, coalesce(bp.property_id, ''), 1 FROM block_properties bp
         WHERE bp.id = NEW.property_id AND NEW.ref_block_id IS NOT NULL
        ON CONFLICT (node, definition) DO UPDATE SET count = count + 1;
    END;

    CREATE TRIGGER count_changes_value_fields_rebind AFTER UPDATE OF property_id ON block_properties
      WHEN OLD.property_id IS NOT NEW.property_id BEGIN
      UPDATE value_fields
         SET count = count - (SELECT COUNT(*) FROM block_property_values v WHERE v.property_id = NEW.id AND v.ref_block_id = value_fields.node)
       WHERE definition = coalesce(OLD.property_id, '')
         AND node IN (SELECT ref_block_id FROM block_property_values WHERE property_id = NEW.id AND ref_block_id IS NOT NULL);
      DELETE FROM value_fields
       WHERE definition = coalesce(OLD.property_id, '') AND count <= 0
         AND node IN (SELECT ref_block_id FROM block_property_values WHERE property_id = NEW.id AND ref_block_id IS NOT NULL);
      INSERT INTO value_fields (node, definition, count)
        SELECT ref_block_id, coalesce(NEW.property_id, ''), COUNT(*) FROM block_property_values
         WHERE property_id = NEW.id AND ref_block_id IS NOT NULL GROUP BY ref_block_id
        ON CONFLICT (node, definition) DO UPDATE SET count = count + excluded.count;
    END;

    CREATE TRIGGER count_changes_value_fields_field_delete BEFORE DELETE ON block_properties BEGIN
      UPDATE value_fields
         SET count = count - (SELECT COUNT(*) FROM block_property_values v WHERE v.property_id = OLD.id AND v.ref_block_id = value_fields.node)
       WHERE definition = coalesce(OLD.property_id, '')
         AND node IN (SELECT ref_block_id FROM block_property_values WHERE property_id = OLD.id AND ref_block_id IS NOT NULL);
      DELETE FROM value_fields
       WHERE definition = coalesce(OLD.property_id, '') AND count <= 0
         AND node IN (SELECT ref_block_id FROM block_property_values WHERE property_id = OLD.id AND ref_block_id IS NOT NULL);
    END;

    INSERT INTO value_fields (node, definition, count)
      SELECT v.ref_block_id, coalesce(bp.property_id, ''), COUNT(*) FROM block_property_values v
        JOIN block_properties bp ON bp.id = v.property_id
       WHERE v.ref_block_id IS NOT NULL GROUP BY 1, 2;
  `)
}
