import type { Database } from 'better-sqlite3'

// What Aleph uses a tag or a field for (CLAUDE.md, rule 12,
// docs/plans/own-tags-and-fields.md): `:ALEPH_ROLE:` in its drawer, so Aleph
// finds #place, the places' part-of field, #page and a kept page's fields
// by what they are, whatever you name them. Null for a block with none.
export function v34(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN role TEXT')
  db.exec('CREATE INDEX idx_blocks_role ON blocks(role) WHERE role IS NOT NULL')
}
