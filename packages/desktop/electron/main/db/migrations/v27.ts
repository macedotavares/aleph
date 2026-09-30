// V27: tag inheritance (T7, docs/plans/t7-tag-inheritance.md).
//
// `tag_extends` holds which tags a tag extends, keyed by the tag blocks' ids
// so a rename moves nothing, in the order the tag lists them. Like
// `tag_colors`, a trashed tag keeps its rows, which is what lets undo bring
// the links back; the views below leave a trashed tag out. Rebuilt from the
// file at every load.
//
// The two views are what the services read, keyed by name because
// `block_tags` and `tag_properties` are:
//
// - `tag_lineage(tag, ancestor, depth)`: every live tag with itself at depth
//   0 and each tag above it at its shortest distance. The walk carries its
//   path, so a cycle stops it; the writers refuse one and the loader drops
//   one, so the path is a second lock.
// - `effective_tag_properties(tag, property_id, required, depth)`: a tag's
//   bindings, its own and inherited. On a field reached more than once the
//   nearest binding decides, and two at the same depth (through two
//   parents) are required if either is.
//
// A live tag is a named block placed directly under Tags and absent from
// `trash`: the anchor's id is written out here, as the migrations before
// this one write theirs.

import type { Database } from 'better-sqlite3'

export function v27(db: Database): void {
  db.exec(
    'CREATE TABLE IF NOT EXISTS tag_extends (' +
      'tag_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE, ' +
      'parent_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE, ' +
      'position INTEGER NOT NULL, ' +
      'PRIMARY KEY (tag_id, parent_id));',
  )
  db.exec(`
CREATE VIEW IF NOT EXISTS tag_lineage AS
WITH RECURSIVE
  live(id, name) AS (
    SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id
    WHERE p.parent_id = '00000000-0000-0000-0000-000000000004'
      AND b.content != ''
      AND b.id NOT IN (SELECT block_id FROM trash)
  ),
  walk(tag_id, ancestor_id, depth, path) AS (
    SELECT id, id, 0, '/' || id || '/' FROM live
    UNION ALL
    SELECT w.tag_id, e.parent_id, w.depth + 1, w.path || e.parent_id || '/'
    FROM walk w
    JOIN tag_extends e ON e.tag_id = w.ancestor_id
    JOIN live l ON l.id = e.parent_id
    WHERE instr(w.path, '/' || e.parent_id || '/') = 0
  )
SELECT t.name AS tag, a.name AS ancestor, MIN(w.depth) AS depth
FROM walk w
JOIN live t ON t.id = w.tag_id
JOIN live a ON a.id = w.ancestor_id
GROUP BY w.tag_id, w.ancestor_id;
`)
  db.exec(`
CREATE VIEW IF NOT EXISTS effective_tag_properties AS
SELECT tag, property_id, MAX(required) AS required, depth
FROM (
  SELECT l.tag AS tag, tp.property_id AS property_id, tp.required AS required, l.depth AS depth,
         MIN(l.depth) OVER (PARTITION BY l.tag, tp.property_id) AS nearest
  FROM tag_lineage l
  JOIN tag_properties tp ON tp.tag = l.ancestor
)
WHERE depth = nearest
GROUP BY tag, property_id;
`)
}
