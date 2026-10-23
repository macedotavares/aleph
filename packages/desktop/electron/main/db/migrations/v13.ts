// The links every text holds, by target (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md): a block's text, a
// value's, and the blocks a search node's query names. Kept by triggers that
// call the connection's `aleph_links` and `aleph_query_targets`
// (`../links.ts`), so who links to a block is a lookup where it was a scan of
// every text. Filled here from the texts an index already holds.

import type { Database } from 'better-sqlite3'

/** The rows a text's links make, for `json_each` over `aleph_links(<text>)`. */
const LINK_ROWS = "value ->> 0, value ->> 1, value ->> 2"

export function v13(db: Database): void {
  db.exec(`
    CREATE TABLE block_links (
      source_id   TEXT NOT NULL,
      source_kind TEXT NOT NULL,
      kind        TEXT NOT NULL,
      target      TEXT NOT NULL,
      sole        INTEGER NOT NULL,
      PRIMARY KEY (target, kind, source_kind, source_id)
    ) WITHOUT ROWID;
    CREATE INDEX idx_block_links_source ON block_links(source_kind, source_id);

    CREATE TRIGGER block_links_block_insert AFTER INSERT ON blocks WHEN instr(NEW.content, '[[') > 0 BEGIN
      INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
        SELECT NEW.id, 'block', ${LINK_ROWS} FROM json_each(aleph_links(NEW.content));
    END;
    CREATE TRIGGER block_links_block_update AFTER UPDATE OF content ON blocks WHEN OLD.content IS NOT NEW.content BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = OLD.id;
      INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
        SELECT NEW.id, 'block', ${LINK_ROWS} FROM json_each(aleph_links(NEW.content));
    END;
    CREATE TRIGGER block_links_block_delete AFTER DELETE ON blocks BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = OLD.id;
    END;

    CREATE TRIGGER block_links_value_insert AFTER INSERT ON block_property_values WHEN instr(NEW.value, '[[') > 0 BEGIN
      INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
        SELECT NEW.id, 'value', ${LINK_ROWS} FROM json_each(aleph_links(NEW.value));
    END;
    CREATE TRIGGER block_links_value_update AFTER UPDATE OF value ON block_property_values WHEN OLD.value IS NOT NEW.value BEGIN
      DELETE FROM block_links WHERE source_kind = 'value' AND source_id = OLD.id;
      INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
        SELECT NEW.id, 'value', ${LINK_ROWS} FROM json_each(aleph_links(NEW.value));
    END;
    CREATE TRIGGER block_links_value_delete AFTER DELETE ON block_property_values BEGIN
      DELETE FROM block_links WHERE source_kind = 'value' AND source_id = OLD.id;
    END;

    CREATE TRIGGER block_links_query_insert AFTER INSERT ON block_search_queries BEGIN
      INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
        SELECT NEW.block_id, 'query', 'query', value, 0 FROM json_each(aleph_query_targets(NEW.query_json));
    END;
    CREATE TRIGGER block_links_query_update AFTER UPDATE OF query_json ON block_search_queries BEGIN
      DELETE FROM block_links WHERE source_kind = 'query' AND source_id = OLD.block_id;
      INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
        SELECT NEW.block_id, 'query', 'query', value, 0 FROM json_each(aleph_query_targets(NEW.query_json));
    END;
    CREATE TRIGGER block_links_query_delete AFTER DELETE ON block_search_queries BEGIN
      DELETE FROM block_links WHERE source_kind = 'query' AND source_id = OLD.block_id;
    END;

    INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
      SELECT b.id, 'block', j.value ->> 0, j.value ->> 1, j.value ->> 2
        FROM blocks b, json_each(aleph_links(b.content)) j WHERE instr(b.content, '[[') > 0;
    INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
      SELECT v.id, 'value', j.value ->> 0, j.value ->> 1, j.value ->> 2
        FROM block_property_values v, json_each(aleph_links(v.value)) j WHERE instr(v.value, '[[') > 0;
    INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
      SELECT q.block_id, 'query', 'query', j.value, 0
        FROM block_search_queries q, json_each(aleph_query_targets(q.query_json)) j;
  `)
}
