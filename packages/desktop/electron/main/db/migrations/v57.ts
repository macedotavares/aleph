import type { Database } from 'better-sqlite3'

// Where a list's cards take their pictures from
// (docs/plans/page-icons-and-covers.md, part 4): `none`, `cover` or
// `field`, then `fit` when the picture shows whole, and the field's id
// beside it, as a sort's and a group's are kept; null for the default, each
// node's cover, cropped. Written to the list's drawer as `:CARD_PICTURE:`,
// the field by its drawer key.
export function v57(db: Database): void {
  db.exec('ALTER TABLE block_views ADD COLUMN card_picture TEXT')
  db.exec('ALTER TABLE block_views ADD COLUMN card_picture_property_id TEXT')
}
