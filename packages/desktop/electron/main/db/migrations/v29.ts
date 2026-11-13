// A field's settings per tag keyed by the tag's name (docs/plans/inverse-by-tag.md),
// as the definition's drawer writes it, and as `tag_properties` and
// `block_tags` key a tag: v28 keyed them by the tag's block, which a tag
// renamed in its file outside Aleph unlinked on a reload while a load of the
// same files kept the line by its name. The table held no rows anywhere yet;
// a load fills it again.

import type { Database } from 'better-sqlite3'

export function v29(db: Database): void {
  db.exec(`
    DROP TABLE tag_field_settings;
    CREATE TABLE tag_field_settings (
      property_id  TEXT NOT NULL REFERENCES property_definitions(id) ON DELETE CASCADE,
      tag          TEXT NOT NULL,
      inverse_name TEXT,
      part_of      INTEGER,
      position     INTEGER NOT NULL,
      PRIMARY KEY (property_id, tag)
    ) WITHOUT ROWID;
    CREATE INDEX idx_tag_field_settings_tag ON tag_field_settings(tag);
  `)
}
