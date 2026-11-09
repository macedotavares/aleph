// The Graph kept in the index (EA14b, docs/plans/ea14-the-graph-at-a-million.md,
// §1): its nodes and edges by slot, with chunks of their records for the open,
// and, for the edges a Date value makes, the values and the calendar's days by
// date. Triggers log
// each block whose edges a write can change into `graph_pending`, and each
// node whose saved place changed, and each block whose text changed in its
// words alone, for its label (`../graph-text.ts`), and `settleGraph`
// (`../../services/graph-kept.ts`) brings the graph up to the log before
// anything reads it. An index made before this one is built whole at its
// first settle.

import type { Database } from 'better-sqlite3'

/**
 * Rows logged from a select, once each. The insert never meets a row it
 * would duplicate: a trigger's own conflict clause gives way to the outer
 * statement's, and an upsert's would abort it.
 */
const logAll = (kind: string, select: string) => `
  INSERT INTO graph_pending (kind, id)
    SELECT DISTINCT ${kind}, logged.id FROM (${select}) logged
     WHERE logged.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM graph_pending g WHERE g.kind = ${kind} AND g.id = logged.id);`

/** A block for the graph's rule to read again. */
const block = (id: string) => logAll("'b'", `SELECT ${id} AS id`)

/**
 * The holder of a field's row, for a value's write: the node it names, or
 * its text where the field is a Date, which a rename's labels leave alone.
 */
const holder = (row: string) => logAll("'b'", `SELECT block_id AS id FROM block_properties WHERE id = ${row}.property_id`)

/** The parent of a reference placement: the edge from it is its own. */
const referrer = (row: string) =>
  logAll("'b'", `SELECT ${row}.parent_id AS id WHERE ${row}.is_reference = 1`)

const DAYS = '00000000-0000-0000-0000-000000000003'

/**
 * The days under a year or a month whose placement changed: whether each is
 * a calendar day, which its edges and its node read, changes with it.
 */
const daysUnder = (row: string) =>
  logAll(
    "'b'",
    `SELECT d.block_id AS id FROM placements m JOIN placements d ON d.parent_id = m.block_id
      WHERE ${row}.parent_id = '${DAYS}' AND m.parent_id = ${row}.block_id
     UNION ALL
     SELECT d.block_id AS id FROM placements d
      WHERE d.parent_id = ${row}.block_id AND EXISTS (SELECT 1 FROM placements y WHERE y.block_id = ${row}.parent_id AND y.parent_id = '${DAYS}')`,
  )

/** Every holder of a definition's fields, whose date values it reads. */
const holders = (definition: string) => logAll("'b'", `SELECT block_id AS id FROM block_properties WHERE property_id = ${definition}`)

/**
 * A changed text: for its edges, where what the graph reads of it changed
 * (`../graph-text.ts`), else for its label.
 */
const text = () => `
  INSERT INTO graph_pending (kind, id)
    SELECT logged.kind, NEW.id FROM (
      SELECT CASE WHEN OLD.kind IS NOT NEW.kind OR aleph_graph_text(OLD.content) IS NOT aleph_graph_text(NEW.content) THEN 'b' ELSE 'l' END AS kind
    ) logged
     WHERE NOT EXISTS (SELECT 1 FROM graph_pending g WHERE g.kind = logged.kind AND g.id = NEW.id);`

/** A node whose place was saved, moved or cleared. */
const place = (id: string) => logAll("'p'", `SELECT ${id} AS id`)

export function v24(db: Database): void {
  db.exec(`
    CREATE TABLE graph_nodes (
      slot INTEGER PRIMARY KEY,
      id   TEXT NOT NULL UNIQUE,
      kind INTEGER NOT NULL,
      tag  INTEGER NOT NULL
    );
    CREATE TABLE graph_edges (
      slot   INTEGER PRIMARY KEY,
      source INTEGER NOT NULL,
      target INTEGER NOT NULL,
      kind   INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX idx_graph_edges_ends ON graph_edges(source, target, kind);
    CREATE INDEX idx_graph_edges_target ON graph_edges(target);
    CREATE TABLE graph_tags (idx INTEGER PRIMARY KEY, tag TEXT NOT NULL UNIQUE);
    CREATE TABLE graph_free (part INTEGER NOT NULL, slot INTEGER NOT NULL, PRIMARY KEY (part, slot)) WITHOUT ROWID;
    CREATE TABLE graph_chunks (part INTEGER NOT NULL, chunk INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (part, chunk)) WITHOUT ROWID;
    CREATE TABLE graph_dates (day TEXT NOT NULL, owner TEXT NOT NULL, PRIMARY KEY (day, owner)) WITHOUT ROWID;
    CREATE INDEX idx_graph_dates_owner ON graph_dates(owner);
    CREATE TABLE graph_days (day TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (day, id)) WITHOUT ROWID;
    CREATE INDEX idx_graph_days_id ON graph_days(id);
    CREATE TABLE graph_pending (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
    INSERT INTO graph_pending (kind, id) VALUES ('all', '');

    CREATE TRIGGER graph_pending_block_insert AFTER INSERT ON blocks BEGIN ${block('NEW.id')} END;
    CREATE TRIGGER graph_pending_block_update AFTER UPDATE OF content, kind ON blocks
      WHEN OLD.content IS NOT NEW.content OR OLD.kind IS NOT NEW.kind BEGIN ${text()} END;
    CREATE TRIGGER graph_pending_block_delete AFTER DELETE ON blocks BEGIN ${block('OLD.id')} END;

    CREATE TRIGGER graph_pending_tag_insert AFTER INSERT ON block_tags BEGIN ${block('NEW.block_id')} END;
    CREATE TRIGGER graph_pending_tag_delete AFTER DELETE ON block_tags BEGIN ${block('OLD.block_id')} END;
    CREATE TRIGGER graph_pending_tag_update AFTER UPDATE ON block_tags BEGIN ${block('OLD.block_id')} ${block('NEW.block_id')} END;

    CREATE TRIGGER graph_pending_place_insert AFTER INSERT ON placements BEGIN ${block('NEW.block_id')} ${referrer('NEW')} ${daysUnder('NEW')} END;
    CREATE TRIGGER graph_pending_place_delete AFTER DELETE ON placements BEGIN ${block('OLD.block_id')} ${referrer('OLD')} ${daysUnder('OLD')} END;
    CREATE TRIGGER graph_pending_place_update AFTER UPDATE OF block_id, parent_id, is_reference ON placements
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.parent_id IS NOT NEW.parent_id OR OLD.is_reference IS NOT NEW.is_reference BEGIN
      ${block('OLD.block_id')} ${block('NEW.block_id')} ${referrer('OLD')} ${referrer('NEW')} ${daysUnder('OLD')} ${daysUnder('NEW')}
    END;

    CREATE TRIGGER graph_pending_trash_insert AFTER INSERT ON trash BEGIN ${block('NEW.block_id')} END;
    CREATE TRIGGER graph_pending_trash_delete AFTER DELETE ON trash BEGIN ${block('OLD.block_id')} END;

    CREATE TRIGGER graph_pending_field_insert AFTER INSERT ON block_properties BEGIN ${block('NEW.block_id')} END;
    CREATE TRIGGER graph_pending_field_delete AFTER DELETE ON block_properties BEGIN ${block('OLD.block_id')} END;
    CREATE TRIGGER graph_pending_field_update AFTER UPDATE OF block_id, property_id ON block_properties
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.property_id IS NOT NEW.property_id BEGIN
      ${block('OLD.block_id')} ${block('NEW.block_id')}
    END;

    CREATE TRIGGER graph_pending_value_insert AFTER INSERT ON block_property_values BEGIN ${holder('NEW')} END;
    CREATE TRIGGER graph_pending_value_delete AFTER DELETE ON block_property_values BEGIN ${holder('OLD')} END;
    CREATE TRIGGER graph_pending_value_update AFTER UPDATE OF property_id, value, ref_block_id ON block_property_values
      WHEN OLD.property_id IS NOT NEW.property_id OR OLD.ref_block_id IS NOT NEW.ref_block_id
        OR (OLD.value IS NOT NEW.value AND EXISTS (
          SELECT 1 FROM block_properties bp JOIN property_definitions d ON d.id = bp.property_id
           WHERE bp.id = NEW.property_id AND d.type = 'date')) BEGIN
      ${holder('OLD')} ${holder('NEW')}
    END;

    CREATE TRIGGER graph_pending_definition_update AFTER UPDATE OF type ON property_definitions
      WHEN OLD.type IS NOT NEW.type BEGIN ${holders('NEW.id')} END;
    CREATE TRIGGER graph_pending_definition_delete AFTER DELETE ON property_definitions BEGIN ${holders('OLD.id')} END;

    CREATE TRIGGER graph_pending_place_saved AFTER INSERT ON graph_node_positions BEGIN ${place('NEW.node_id')} END;
    CREATE TRIGGER graph_pending_place_moved AFTER UPDATE ON graph_node_positions BEGIN ${place('NEW.node_id')} END;
    CREATE TRIGGER graph_pending_place_cleared AFTER DELETE ON graph_node_positions BEGIN ${place('OLD.node_id')} END;
  `)
}
