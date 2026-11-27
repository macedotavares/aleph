// The field rows an open settles, logged as they are written (EA15b part 6,
// docs/plans/ea15-the-budgets.md, E32). A session keeps three states of a
// field's row that a load of the files would not build: a row whose last
// value went, a row a tag stopped binding, and a row typed by hand that a
// tag now binds (`../../org-sync/compact.ts`). Until this migration the open
// on a kept index found them by reading `block_properties` whole, three
// times, at every launch. These triggers log into `fields_owed` what a
// write can leave with such a row, and `settleOwedFields`
// (`../../services/tag-fields.ts`) settles those rows alone.
//
// What decides a row's state, and what each write logs:
// - the row itself, made, or its block, definition or source changed: its
//   block (`b`);
// - its values, one deleted or moved to another row: its block;
// - its block's tags, one given, taken or renamed: its block;
// - what a tag binds, a binding made, taken or given another tag or field:
//   the tag's name (`t`);
// - which tags inherit from which (`tag_lineage` reads each): a tag's
//   Extends changed, the tag's block (`x`); a tag's block placed under Tags
//   or taken from it, renamed, trashed, restored or deleted, its block and
//   its name.
// The settle reads a logged name or tag block as the blocks carrying that
// tag or a tag that extends it, however far down. An index made before this
// one settles every row at its next open (`all`).

import type { Database } from 'better-sqlite3'

const TAGS = '00000000-0000-0000-0000-000000000004'

/** Nothing more is logged once every row is to settle. */
const NOT_ALL = "NOT EXISTS (SELECT 1 FROM fields_owed a WHERE a.kind = 'all')"

/**
 * One row of the log, of `kind`, unless it is there. The insert never meets
 * a row it would duplicate: a trigger's own conflict clause gives way to
 * the outer statement's (v24).
 */
const one = (kind: string, id: string) => `
  INSERT INTO fields_owed (kind, id)
    SELECT '${kind}', logged.id FROM (SELECT ${id} AS id) logged
     WHERE logged.id IS NOT NULL AND ${NOT_ALL}
       AND NOT EXISTS (SELECT 1 FROM fields_owed f WHERE f.kind = '${kind}' AND f.id = logged.id);`

/** One block. */
const block = (id: string) => one('b', id)

/** One tag, by name: the blocks carrying it, or a tag that extends it. */
const tag = (name: string) => one('t', name)

/** The block holding the field row a value is in. */
const holder = (row: string) => one('b', `(SELECT bp.block_id FROM block_properties bp WHERE bp.id = ${row}.property_id)`)

/** A tag's block, for the tags that extend it, and its name as the index holds it now. */
const tagBlock = (id: string) => one('x', id) + tag(`(SELECT b.content FROM blocks b WHERE b.id = ${id})`)

/** A block placed under Tags. */
const underTags = (id: string) => `EXISTS (SELECT 1 FROM placements p WHERE p.block_id = ${id} AND p.parent_id = '${TAGS}')`

export function v46(db: Database): void {
  db.exec(`
    CREATE TABLE fields_owed (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;

    CREATE TRIGGER fields_owed_row_insert AFTER INSERT ON block_properties BEGIN ${block('NEW.block_id')} END;
    CREATE TRIGGER fields_owed_row_update AFTER UPDATE OF block_id, property_id, source ON block_properties
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.property_id IS NOT NEW.property_id OR OLD.source IS NOT NEW.source
      BEGIN ${block('OLD.block_id')} ${block('NEW.block_id')} END;

    CREATE TRIGGER fields_owed_value_delete AFTER DELETE ON block_property_values BEGIN ${holder('OLD')} END;
    CREATE TRIGGER fields_owed_value_update AFTER UPDATE OF property_id ON block_property_values
      WHEN OLD.property_id IS NOT NEW.property_id BEGIN ${holder('OLD')} END;

    CREATE TRIGGER fields_owed_tag_insert AFTER INSERT ON block_tags BEGIN ${block('NEW.block_id')} END;
    CREATE TRIGGER fields_owed_tag_delete AFTER DELETE ON block_tags BEGIN ${block('OLD.block_id')} END;
    CREATE TRIGGER fields_owed_tag_update AFTER UPDATE ON block_tags
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.tag IS NOT NEW.tag
      BEGIN ${block('OLD.block_id')} ${block('NEW.block_id')} END;

    CREATE TRIGGER fields_owed_binding_insert AFTER INSERT ON tag_properties BEGIN ${tag('NEW.tag')} END;
    CREATE TRIGGER fields_owed_binding_delete AFTER DELETE ON tag_properties BEGIN ${tag('OLD.tag')} END;
    CREATE TRIGGER fields_owed_binding_update AFTER UPDATE OF tag, property_id ON tag_properties
      WHEN OLD.tag IS NOT NEW.tag OR OLD.property_id IS NOT NEW.property_id
      BEGIN ${tag('OLD.tag')} ${tag('NEW.tag')} END;

    CREATE TRIGGER fields_owed_extends_insert AFTER INSERT ON tag_extends BEGIN ${one('x', 'NEW.tag_id')} END;
    CREATE TRIGGER fields_owed_extends_delete AFTER DELETE ON tag_extends BEGIN ${one('x', 'OLD.tag_id')} END;
    CREATE TRIGGER fields_owed_extends_update AFTER UPDATE OF tag_id, parent_id ON tag_extends
      WHEN OLD.tag_id IS NOT NEW.tag_id OR OLD.parent_id IS NOT NEW.parent_id
      BEGIN ${one('x', 'OLD.tag_id')} ${one('x', 'NEW.tag_id')} END;

    CREATE TRIGGER fields_owed_tag_place_insert AFTER INSERT ON placements
      WHEN NEW.parent_id = '${TAGS}' BEGIN ${tagBlock('NEW.block_id')} END;
    CREATE TRIGGER fields_owed_tag_place_delete AFTER DELETE ON placements
      WHEN OLD.parent_id = '${TAGS}' BEGIN ${tagBlock('OLD.block_id')} END;
    CREATE TRIGGER fields_owed_tag_place_update AFTER UPDATE OF block_id, parent_id ON placements
      WHEN (OLD.block_id IS NOT NEW.block_id OR OLD.parent_id IS NOT NEW.parent_id) AND (OLD.parent_id = '${TAGS}' OR NEW.parent_id = '${TAGS}')
      BEGIN ${tagBlock('OLD.block_id')} ${tagBlock('NEW.block_id')} END;
    CREATE TRIGGER fields_owed_tag_name AFTER UPDATE OF content ON blocks
      WHEN OLD.content IS NOT NEW.content AND ${underTags('NEW.id')}
      BEGIN ${one('x', 'NEW.id')} ${tag('OLD.content')} ${tag('NEW.content')} END;
    CREATE TRIGGER fields_owed_tag_gone BEFORE DELETE ON blocks
      WHEN ${underTags('OLD.id')} BEGIN ${one('x', 'OLD.id')} ${tag('OLD.content')} END;
    CREATE TRIGGER fields_owed_tag_trash_insert AFTER INSERT ON trash
      WHEN ${underTags('NEW.block_id')} BEGIN ${tagBlock('NEW.block_id')} END;
    CREATE TRIGGER fields_owed_tag_trash_delete AFTER DELETE ON trash
      WHEN ${underTags('OLD.block_id')} BEGIN ${tagBlock('OLD.block_id')} END;

    INSERT INTO fields_owed (kind, id) VALUES ('all', '');
  `)
}
