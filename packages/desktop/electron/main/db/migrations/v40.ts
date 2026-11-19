// A value's label that follows its node is stored empty (EA15b part 2, E22,
// docs/plans/ea15-the-budgets.md): a value naming a node keeps its own text
// only when it isn't the node's name, and every read takes the name from the
// node (`../../services/value-labels.ts`), so a rename writes one row.
//
// The triggers store it so wherever a value is written (a pick, a load, a
// reload, another device's take, a paste, a restore), and when a node is
// made after the values that name it, as a load reads files in order and a
// stub takes its name from them. A rename's own labels equal to the new name
// follow at the edit's end (`relabelRename`): a trigger on the text would
// catch the names a typing passes through.
//
// `labels_behind` lists each node whose name changed while values follow it,
// whatever wrote it: once no typing defers the name, the next change set
// names their holders, `told` (`../../change-sets.ts`), and the writer
// renders their headings at its next save (`../../org-sync/org-writer.ts`);
// a crash leaves the list for the next. `aleph_label_follows` and
// `aleph_value_label` are the connection's (`../query-functions.ts`).

import type { Database } from 'better-sqlite3'

/** Not a Date field's value: its text is the date, which the calendar and the Graph read. */
const notDate = (row: string) =>
  `NOT EXISTS (SELECT 1 FROM block_properties bp JOIN property_definitions pd ON pd.id = bp.property_id ` +
  `WHERE bp.id = ${row}.property_id AND pd.type = 'date')`

/** The value `row`'s label follows its node, read from the index. */
const follows = (row: string) =>
  `${row}.ref_block_id IS NOT NULL AND ${row}.value != '' AND aleph_label_follows(${row}.value, ` +
  `(SELECT content FROM blocks WHERE id = ${row}.ref_block_id), (SELECT kind FROM blocks WHERE id = ${row}.ref_block_id)) ` +
  `AND ${notDate(row)}`

export function v40(db: Database): void {
  db.exec(`
    CREATE TRIGGER value_label_follows_insert AFTER INSERT ON block_property_values
      WHEN ${follows('NEW')}
    BEGIN
      UPDATE block_property_values SET value = '' WHERE id = NEW.id;
    END;
    CREATE TRIGGER value_label_follows_update AFTER UPDATE OF value, ref_block_id ON block_property_values
      WHEN ${follows('NEW')}
    BEGIN
      UPDATE block_property_values SET value = '' WHERE id = NEW.id;
    END;
    CREATE TRIGGER value_label_follows_node AFTER INSERT ON blocks
      WHEN EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = NEW.id AND value != '')
    BEGIN
      UPDATE block_property_values SET value = ''
        WHERE ref_block_id = NEW.id AND value != '' AND aleph_label_follows(value, NEW.content, NEW.kind)
          AND ${notDate('block_property_values')};
    END;
    UPDATE block_property_values SET value = '' WHERE id IN (SELECT v.id FROM block_property_values v WHERE ${follows('v')});

    CREATE TABLE labels_behind (id TEXT PRIMARY KEY, told INTEGER NOT NULL DEFAULT 0);
    CREATE TRIGGER labels_behind_renamed AFTER UPDATE OF content, kind ON blocks
      WHEN aleph_value_label(OLD.content, OLD.kind) IS NOT aleph_value_label(NEW.content, NEW.kind)
        AND EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = NEW.id AND value = '')
    BEGIN
      DELETE FROM labels_behind WHERE id = NEW.id;
      INSERT INTO labels_behind (id) VALUES (NEW.id);
    END;
  `)
}
