// A field's heading and part-of switch per tag that carries it
// (docs/plans/inverse-by-tag.md): one row per field and tag that differ
// from the field's own `inverse_name` and `part_of`, from the definition's
// `:INVERSE_FOR:` and `:PART_OF_FOR:`. The tag by its block, so a rename
// keeps its row; the files write its name. `inverse_name` null for "as the
// field", '' for none; `part_of` null for "as the field". `position` keeps
// the order the drawer writes them in.

import type { Database } from 'better-sqlite3'

export function v28(db: Database): void {
  db.exec(`
    CREATE TABLE tag_field_settings (
      property_id  TEXT NOT NULL REFERENCES property_definitions(id) ON DELETE CASCADE,
      tag_id       TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
      inverse_name TEXT,
      part_of      INTEGER,
      position     INTEGER NOT NULL,
      PRIMARY KEY (property_id, tag_id)
    ) WITHOUT ROWID;
    CREATE INDEX idx_tag_field_settings_tag ON tag_field_settings(tag_id);
  `)
}
