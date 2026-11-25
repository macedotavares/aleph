// A definition's holders write its name as the title of their property
// heading, in their Properties outline (docs/plans/fields-as-rows.md,
// decision 7). A rename writes the definition at once and lists it in
// `labels_behind`, as a node a value names is listed (v40, v42): its
// holders' headings catch up a step at a time (`../../org-sync/org-writer.ts`,
// `gatherHolders`). The heading's `:PROPERTY:` names the definition by its
// id throughout, so a read of a holder still behind takes no old name.

import type { Database } from 'better-sqlite3'

export function v44(db: Database): void {
  db.exec(`
    CREATE TRIGGER labels_behind_definition_renamed AFTER UPDATE OF content ON blocks
      WHEN OLD.content IS NOT NEW.content
        AND EXISTS (SELECT 1 FROM property_definitions WHERE id = NEW.id)
        AND EXISTS (
          SELECT 1 FROM block_properties bp
           WHERE bp.property_id = NEW.id AND EXISTS (SELECT 1 FROM block_property_values v WHERE v.property_id = bp.id)
        )
    BEGIN
      DELETE FROM labels_behind WHERE id = NEW.id;
      INSERT INTO labels_behind (id) VALUES (NEW.id);
    END;
  `)
}
