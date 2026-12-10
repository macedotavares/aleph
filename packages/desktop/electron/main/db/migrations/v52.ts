// The tags' lineage, kept (backlog #1526). `tag_lineage` and
// `effective_tag_properties` were views (T7, `../schema.ts`): each read of
// one walked every live tag's Extends links again, and the walk joined the
// live tags to themselves with no index, so a statement that named either
// cost the square of the live tags whatever it asked: 2.8 ms with 100 tags,
// 26 ms with 300, 109 ms with 600 (2026-12-10). Every tag-aware read names
// one: a formula's slots, the kept counts, search, a tag's fields, a tagged
// list.
//
// Both are tables now, under the names the views had, so every reader's
// statement stands as written and seeks its rows by index: a tag's
// ancestors, an ancestor's tags, a tag's properties, a property's tags.
// `tag_lineage` gains the two tag blocks' ids beside their names.
//
// What the tables hold is still said once, by two views. `tag_lineage_walk`
// is the old view's walk with the ids, its live tags read once
// (`MATERIALIZED`); `effective_tag_properties_nearest` is the old rule over
// the kept lineage: of the bindings up a tag's lineage, the nearest of each
// property, Required if any binding at that depth is.
//
// Triggers keep the tables as each write runs, on every connection, so a
// statement reads them current in the middle of a transaction, as it read
// the views, and no reader settles anything first. Each one leaves the
// tables as the two views read after its write:
// - a tag block made live or taken from the live ones (placed under Tags or
//   taken from it, named or left with no name, trashed or restored, made or
//   deleted) that no Extends link names: its one row, and its name's
//   properties (`alone`);
// - the same for a tag block a link names, and a link deleted or given
//   other ends: both tables made again from the views (`WHOLE`), which
//   costs the live tags and their bindings once;
// - a live tag renamed: its name in its rows, and the properties of the
//   tags at or below it;
// - a link made between two live tags: the routes through it, each a tag at
//   or below the one that extends joined to an ancestor of the one extended,
//   shorter ones lowered and new ones added, with no walk;
// - a binding made, taken or changed: that property, for the tags at or
//   below the binding's tag.
// A block's delete also settles a name whose properties are still kept:
// with foreign keys on, the cascade takes the block's placement first, and
// that trigger reads the name from a block already gone.
// A statement in a trigger takes no conflict clause of its own here: an
// outer statement's would replace it (v24).
//
// Named `tag_lineage_*`, the triggers rest through a load, which fills both
// tables once its tree is in (`restLineageTriggers` in
// `../../services/tag-lineage.ts`). The fill below costs the live tags and
// their bindings, once, at the first open after this migration.
//
// `tag_extends` and `tag_properties` gain an index each, by the tag
// extended and by the property bound: the triggers ask which links name a
// tag, and the readers which tags bind a property.

import type { Database } from 'better-sqlite3'

const TAGS = '00000000-0000-0000-0000-000000000004'

/** A block placed under Tags. */
const underTags = (id: string) => `EXISTS (SELECT 1 FROM placements p WHERE p.block_id = ${id} AND p.parent_id = '${TAGS}')`

/** A live tag: a named block placed under Tags and out of the Trash, the rule the walk's `live` follows. */
const isLive = (id: string) =>
  `EXISTS (SELECT 1 FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.block_id = ${id} AND p.parent_id = '${TAGS}' AND b.content != '') ` +
  `AND NOT EXISTS (SELECT 1 FROM trash t WHERE t.block_id = ${id})`

/** A tag block an Extends link names, at either end. */
const linked = (id: string) => `(EXISTS (SELECT 1 FROM tag_extends e WHERE e.tag_id = ${id}) OR EXISTS (SELECT 1 FROM tag_extends e WHERE e.parent_id = ${id}))`

/** A tag block the kept lineage holds, which is a live one. */
const kept = (id: string) => `EXISTS (SELECT 1 FROM tag_lineage k WHERE k.tag_id = ${id} AND k.ancestor_id = ${id})`

/** A block's name as the index holds it. */
const nameOf = (id: string) => `SELECT b.content FROM blocks b WHERE b.id = ${id}`

/** The names of the tags at or below a tag block, as the kept lineage holds them. */
const atOrBelow = (id: string) => `SELECT k.tag FROM tag_lineage k WHERE k.ancestor_id = ${id}`

/**
 * The nearest binding of each property up each tag's lineage, of the
 * lineage's rows `l` and the bindings `tp` that `only` keeps: the tag, the
 * property, whether a binding at that depth is Required, and the depth.
 */
const nearest = (only: string) => `
  SELECT l.tag AS tag, tp.property_id AS property_id, MAX(tp.required) AS required, l.depth AS depth
    FROM tag_lineage l CROSS JOIN tag_properties tp ON tp.tag = l.ancestor
   WHERE ${only}l.depth = (SELECT MIN(l2.depth) FROM tag_lineage l2 CROSS JOIN tag_properties tp2 ON tp2.tag = l2.ancestor
                            WHERE l2.tag = l.tag AND tp2.property_id = tp.property_id)
   GROUP BY l.tag, tp.property_id`

/** The properties of the tags named by `tags`, read again from the kept lineage. */
const settle = (tags: string) => `
  DELETE FROM effective_tag_properties WHERE tag IN (${tags});
  INSERT INTO effective_tag_properties (tag, property_id, required, depth) ${nearest(`l.tag IN (${tags}) AND `)};`

/** One property of the tags at or below the tag named `tag`, read again from the kept lineage. */
const settleProperty = (tag: string, property: string) => `
  DELETE FROM effective_tag_properties
   WHERE property_id = ${property} AND tag IN (SELECT k.tag FROM tag_lineage k WHERE k.ancestor = ${tag});
  INSERT INTO effective_tag_properties (tag, property_id, required, depth) ${nearest(
    `tp.property_id = ${property} AND l.tag IN (SELECT k.tag FROM tag_lineage k WHERE k.ancestor = ${tag}) AND `,
  )};`

/** Both tables made again from the views. */
const WHOLE = `
  DELETE FROM tag_lineage;
  INSERT INTO tag_lineage (tag_id, ancestor_id, tag, ancestor, depth)
    SELECT tag_id, ancestor_id, tag, ancestor, depth FROM tag_lineage_walk;
  DELETE FROM effective_tag_properties;
  INSERT INTO effective_tag_properties (tag, property_id, required, depth)
    SELECT tag, property_id, required, depth FROM effective_tag_properties_nearest;`

/** A tag block no link names: its one row as the index stands, and the properties of `names`, the names it has or had. */
const alone = (id: string, names: string) => `
  DELETE FROM tag_lineage WHERE tag_id = ${id};
  INSERT INTO tag_lineage (tag_id, ancestor_id, tag, ancestor, depth)
    SELECT b.id, b.id, b.content, b.content, 0 FROM blocks b WHERE b.id = ${id} AND ${isLive(id)};
  ${settle(names)}`

/**
 * The two triggers of a write that can make the tag block `id` live or take
 * it from the live ones: its row alone when no link names it, both tables
 * made again when one does.
 */
const liveness = (name: string, on: string, when: string, id: string, names: string) => `
  CREATE TRIGGER tag_lineage_${name}_alone ${on} WHEN ${when} AND NOT ${linked(id)} BEGIN ${alone(id, names)} END;
  CREATE TRIGGER tag_lineage_${name}_whole ${on} WHEN ${when} AND ${linked(id)} BEGIN ${WHOLE} END;`

/** The route a new link gives from a tag at or below its tag to an ancestor of its parent, as SQL over the kept row `k`. */
const THROUGH = `(SELECT d.depth + 1 + a.depth FROM tag_lineage d, tag_lineage a
                   WHERE d.tag_id = k.tag_id AND d.ancestor_id = NEW.tag_id AND a.tag_id = NEW.parent_id AND a.ancestor_id = k.ancestor_id)`

const NEW_BLOCK = 'NEW.block_id'
const OLD_BLOCK = 'OLD.block_id'

/** The two tables under the views' names, and the indexes the triggers and the readers seek by. */
const TABLES = `
  DROP VIEW effective_tag_properties;
  DROP VIEW tag_lineage;

  CREATE TABLE tag_lineage (
    tag_id      TEXT NOT NULL,
    ancestor_id TEXT NOT NULL,
    tag         TEXT NOT NULL,
    ancestor    TEXT NOT NULL,
    depth       INTEGER NOT NULL,
    PRIMARY KEY (tag_id, ancestor_id)
  ) WITHOUT ROWID;
  CREATE INDEX idx_tag_lineage_tag ON tag_lineage(tag, depth, ancestor);
  CREATE INDEX idx_tag_lineage_ancestor ON tag_lineage(ancestor, tag);
  CREATE INDEX idx_tag_lineage_ancestor_id ON tag_lineage(ancestor_id);

  CREATE TABLE effective_tag_properties (
    tag         TEXT NOT NULL,
    property_id TEXT NOT NULL,
    required    INTEGER NOT NULL,
    depth       INTEGER NOT NULL,
    PRIMARY KEY (tag, property_id)
  ) WITHOUT ROWID;
  CREATE INDEX idx_effective_tag_properties_property ON effective_tag_properties(property_id, tag);

  CREATE INDEX idx_tag_extends_parent ON tag_extends(parent_id);
  CREATE INDEX idx_tag_properties_property ON tag_properties(property_id, tag);`

/** What the two tables hold, said once. */
const VIEWS = `
  CREATE VIEW tag_lineage_walk AS
  WITH RECURSIVE
    live(id, name) AS MATERIALIZED (
      SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = '${TAGS}'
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
  SELECT w.tag_id AS tag_id, w.ancestor_id AS ancestor_id, t.name AS tag, a.name AS ancestor, MIN(w.depth) AS depth
  FROM walk w
  JOIN live t ON t.id = w.tag_id
  JOIN live a ON a.id = w.ancestor_id
  GROUP BY w.tag_id, w.ancestor_id;

  CREATE VIEW effective_tag_properties_nearest AS ${nearest('')};`

/** The triggers that keep the two tables, by the table they hear. */
const TRIGGERS = `
  ${liveness('place_insert', 'AFTER INSERT ON placements', `NEW.parent_id IS '${TAGS}'`, NEW_BLOCK, nameOf(NEW_BLOCK))}
  ${liveness('place_delete', 'AFTER DELETE ON placements', `OLD.parent_id IS '${TAGS}'`, OLD_BLOCK, nameOf(OLD_BLOCK))}
  CREATE TRIGGER tag_lineage_place_update_alone AFTER UPDATE OF block_id, parent_id ON placements
    WHEN (OLD.block_id IS NOT NEW.block_id OR OLD.parent_id IS NOT NEW.parent_id)
     AND (OLD.parent_id IS '${TAGS}' OR NEW.parent_id IS '${TAGS}')
     AND NOT ${linked(OLD_BLOCK)} AND NOT ${linked(NEW_BLOCK)}
    BEGIN ${alone(OLD_BLOCK, nameOf(OLD_BLOCK))} ${alone(NEW_BLOCK, nameOf(NEW_BLOCK))} END;
  CREATE TRIGGER tag_lineage_place_update_whole AFTER UPDATE OF block_id, parent_id ON placements
    WHEN (OLD.block_id IS NOT NEW.block_id OR OLD.parent_id IS NOT NEW.parent_id)
     AND (OLD.parent_id IS '${TAGS}' OR NEW.parent_id IS '${TAGS}')
     AND (${linked(OLD_BLOCK)} OR ${linked(NEW_BLOCK)})
    BEGIN ${WHOLE} END;

  ${liveness('block_insert', 'AFTER INSERT ON blocks', underTags('NEW.id'), 'NEW.id', 'SELECT NEW.content')}
  ${liveness(
    'block_delete',
    'AFTER DELETE ON blocks',
    '(EXISTS (SELECT 1 FROM tag_lineage k WHERE k.tag_id = OLD.id) OR EXISTS (SELECT 1 FROM effective_tag_properties e WHERE e.tag = OLD.content))',
    'OLD.id',
    'SELECT OLD.content',
  )}
  ${liveness(
    'block_named',
    'AFTER UPDATE OF content ON blocks',
    `(OLD.content = '') IS NOT (NEW.content = '') AND ${underTags('NEW.id')}`,
    'NEW.id',
    'SELECT OLD.content UNION SELECT NEW.content',
  )}
  CREATE TRIGGER tag_lineage_block_renamed AFTER UPDATE OF content ON blocks
    WHEN OLD.content != '' AND NEW.content != '' AND OLD.content IS NOT NEW.content AND ${kept('NEW.id')} BEGIN
    UPDATE tag_lineage SET tag = NEW.content WHERE tag_id = NEW.id;
    UPDATE tag_lineage SET ancestor = NEW.content WHERE ancestor_id = NEW.id;
    ${settle(`${atOrBelow('NEW.id')} UNION SELECT OLD.content`)}
  END;

  ${liveness('trash_insert', 'AFTER INSERT ON trash', underTags(NEW_BLOCK), NEW_BLOCK, nameOf(NEW_BLOCK))}
  ${liveness('trash_delete', 'AFTER DELETE ON trash', underTags(OLD_BLOCK), OLD_BLOCK, nameOf(OLD_BLOCK))}

  CREATE TRIGGER tag_lineage_extends_insert AFTER INSERT ON tag_extends
    WHEN NEW.tag_id IS NOT NEW.parent_id AND ${kept('NEW.tag_id')} AND ${kept('NEW.parent_id')} BEGIN
    UPDATE tag_lineage AS k SET depth = ${THROUGH}
     WHERE k.tag_id IN (SELECT d.tag_id FROM tag_lineage d WHERE d.ancestor_id = NEW.tag_id)
       AND k.ancestor_id IN (SELECT a.ancestor_id FROM tag_lineage a WHERE a.tag_id = NEW.parent_id)
       AND k.depth > ${THROUGH};
    INSERT INTO tag_lineage (tag_id, ancestor_id, tag, ancestor, depth)
      SELECT d.tag_id, a.ancestor_id, d.tag, a.ancestor, d.depth + 1 + a.depth
        FROM tag_lineage d JOIN tag_lineage a ON a.tag_id = NEW.parent_id
       WHERE d.ancestor_id = NEW.tag_id
         AND NOT EXISTS (SELECT 1 FROM tag_lineage k WHERE k.tag_id = d.tag_id AND k.ancestor_id = a.ancestor_id);
    ${settle(atOrBelow('NEW.tag_id'))}
  END;
  CREATE TRIGGER tag_lineage_extends_delete AFTER DELETE ON tag_extends
    WHEN OLD.tag_id IS NOT OLD.parent_id AND ${kept('OLD.tag_id')} AND ${kept('OLD.parent_id')} BEGIN ${WHOLE} END;
  CREATE TRIGGER tag_lineage_extends_update AFTER UPDATE OF tag_id, parent_id ON tag_extends
    WHEN OLD.tag_id IS NOT NEW.tag_id OR OLD.parent_id IS NOT NEW.parent_id BEGIN ${WHOLE} END;

  CREATE TRIGGER tag_lineage_binding_insert AFTER INSERT ON tag_properties BEGIN ${settleProperty('NEW.tag', 'NEW.property_id')} END;
  CREATE TRIGGER tag_lineage_binding_delete AFTER DELETE ON tag_properties BEGIN ${settleProperty('OLD.tag', 'OLD.property_id')} END;
  CREATE TRIGGER tag_lineage_binding_update AFTER UPDATE OF tag, property_id, required ON tag_properties
    WHEN OLD.tag IS NOT NEW.tag OR OLD.property_id IS NOT NEW.property_id OR OLD.required IS NOT NEW.required
    BEGIN ${settleProperty('OLD.tag', 'OLD.property_id')} ${settleProperty('NEW.tag', 'NEW.property_id')} END;`

export function v52(db: Database): void {
  db.exec(`${TABLES}${VIEWS}${TRIGGERS}${WHOLE}`)
}
