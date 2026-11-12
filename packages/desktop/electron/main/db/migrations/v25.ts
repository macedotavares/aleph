// The Graph's field values (docs/plans/graph-values.md): a value that lives
// only in its field draws no node, its links drawn from the rows holding it,
// and a fixed field's option is a node of its own kind, which the card's Show
// options hides. `graph_folded` keeps each such value with its holders, as
// the last settle read them. Triggers log what changes either: the block a
// value names, as its field gains or loses it, and the rows that move between
// an option's two levels under an `Options` container. Every kept graph is
// built again at its first settle.

import type { Database } from 'better-sqlite3'

/** Rows logged from a select, once each, as v24's are. */
const logAll = (select: string) => `
  INSERT INTO graph_pending (kind, id)
    SELECT DISTINCT 'b', logged.id FROM (${select}) logged
     WHERE logged.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM graph_pending g WHERE g.kind = 'b' AND g.id = logged.id);`

/** The block a value names. */
const named = (row: string) => logAll(`SELECT ${row}.ref_block_id AS id`)

const OPTIONS = "'options'"

/**
 * The home children of a row placed under an `Options` container, or taken
 * from one: whether each is an option's second level changes with it.
 */
const optionChildren = (row: string) =>
  logAll(
    `SELECT c.block_id AS id FROM placements c
      WHERE c.parent_id = ${row}.block_id AND c.is_reference = 0
        AND EXISTS (SELECT 1 FROM blocks o WHERE o.id = ${row}.parent_id AND o.kind = ${OPTIONS})`,
  )

/** The rows under a block, to two levels, as it becomes an `Options` container or stops being one. */
const underOptions = (id: string) =>
  logAll(
    `SELECT c.block_id AS id FROM placements c WHERE c.parent_id = ${id} AND c.is_reference = 0
     UNION ALL
     SELECT g.block_id AS id FROM placements c JOIN placements g ON g.parent_id = c.block_id AND g.is_reference = 0
      WHERE c.parent_id = ${id} AND c.is_reference = 0`,
  )

export function v25(db: Database): void {
  db.exec(`
    CREATE TABLE graph_folded (
      id     TEXT NOT NULL,
      holder TEXT NOT NULL,
      PRIMARY KEY (id, holder)
    ) WITHOUT ROWID;

    CREATE TRIGGER graph_pending_value_named_insert AFTER INSERT ON block_property_values
      WHEN NEW.ref_block_id IS NOT NULL BEGIN ${named('NEW')} END;
    CREATE TRIGGER graph_pending_value_named_delete AFTER DELETE ON block_property_values
      WHEN OLD.ref_block_id IS NOT NULL BEGIN ${named('OLD')} END;
    CREATE TRIGGER graph_pending_value_named_update AFTER UPDATE OF ref_block_id, property_id ON block_property_values
      WHEN OLD.ref_block_id IS NOT NEW.ref_block_id OR OLD.property_id IS NOT NEW.property_id BEGIN
      ${named('OLD')} ${named('NEW')}
    END;

    CREATE TRIGGER graph_pending_option_place_insert AFTER INSERT ON placements BEGIN ${optionChildren('NEW')} END;
    CREATE TRIGGER graph_pending_option_place_delete AFTER DELETE ON placements BEGIN ${optionChildren('OLD')} END;
    CREATE TRIGGER graph_pending_option_place_update AFTER UPDATE OF block_id, parent_id, is_reference ON placements
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.parent_id IS NOT NEW.parent_id OR OLD.is_reference IS NOT NEW.is_reference BEGIN
      ${optionChildren('OLD')} ${optionChildren('NEW')}
    END;
    CREATE TRIGGER graph_pending_option_kind AFTER UPDATE OF kind ON blocks
      WHEN (OLD.kind IS ${OPTIONS}) IS NOT (NEW.kind IS ${OPTIONS}) BEGIN ${underOptions('NEW.id')} END;

    INSERT OR IGNORE INTO graph_pending (kind, id) VALUES ('all', '');
  `)
}
