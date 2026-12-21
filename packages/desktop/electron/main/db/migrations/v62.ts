import type { Database } from 'better-sqlite3'

// A built row's links (docs/plans/built-text.md, D9, stage 3). A row being
// built holds its built text as its text, stored plain, so it names no node
// (`builtContent`); the links typed in it are in its typed text
// (`built_rows.typed`). Its links in `block_links` are read from that, and
// none is `sole`: a built row is its own node, never a stand-in for the one
// a link names (`../links.ts`, `soleLinkTarget`). A row whose building
// stopped reads its links from its text again, as does a row whose line
// goes.
//
// So the trigger on a block's text leaves a row being built alone, and its
// line's triggers keep its links: made, given another typed text, stopped
// or started, taken. Named `block_links_*`, they rest with the others while
// a load writes its tables (`restLinkTriggers`), and are back before it
// reads the rows' lines (`settleBuiltRows`), so a load ends with the links
// this migration fills for a kept index.

/** The rows a text's links make, for `json_each` over `aleph_links(<text>)`, as v13 writes them. */
const LINK_ROWS = 'value ->> 0, value ->> 1, value ->> 2'
/** The same rows, none of them sole: a built row's. */
const BUILT_ROWS = 'value ->> 0, value ->> 1, 0'
const INTO = 'INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)'

export function v62(db: Database): void {
  db.exec(`
    DROP TRIGGER block_links_block_update;
    CREATE TRIGGER block_links_block_update AFTER UPDATE OF content ON blocks
      WHEN OLD.content IS NOT NEW.content AND NOT EXISTS (SELECT 1 FROM built_rows r WHERE r.block_id = NEW.id AND r.stopped = 0)
    BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = OLD.id;
      ${INTO} SELECT NEW.id, 'block', ${LINK_ROWS} FROM json_each(aleph_links(NEW.content));
    END;

    CREATE TRIGGER block_links_built_insert AFTER INSERT ON built_rows WHEN NEW.stopped = 0
    BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = NEW.block_id;
      ${INTO} SELECT NEW.block_id, 'block', ${BUILT_ROWS} FROM json_each(aleph_links(NEW.typed));
    END;
    CREATE TRIGGER block_links_built_typed AFTER UPDATE OF typed, stopped ON built_rows
      WHEN NEW.stopped = 0 AND (OLD.typed IS NOT NEW.typed OR OLD.stopped IS NOT NEW.stopped)
    BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = NEW.block_id;
      ${INTO} SELECT NEW.block_id, 'block', ${BUILT_ROWS} FROM json_each(aleph_links(NEW.typed));
    END;
    CREATE TRIGGER block_links_built_stopped AFTER UPDATE OF stopped ON built_rows
      WHEN NEW.stopped = 1 AND OLD.stopped = 0
    BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = NEW.block_id;
      ${INTO} SELECT b.id, 'block', ${LINK_ROWS} FROM blocks b, json_each(aleph_links(b.content)) WHERE b.id = NEW.block_id;
    END;
    CREATE TRIGGER block_links_built_delete AFTER DELETE ON built_rows WHEN OLD.stopped = 0
    BEGIN
      DELETE FROM block_links WHERE source_kind = 'block' AND source_id = OLD.block_id;
      ${INTO} SELECT b.id, 'block', ${LINK_ROWS} FROM blocks b, json_each(aleph_links(b.content)) WHERE b.id = OLD.block_id;
    END;

    DELETE FROM block_links WHERE source_kind = 'block' AND source_id IN (SELECT block_id FROM built_rows WHERE stopped = 0);
    ${INTO} SELECT r.block_id, 'block', ${BUILT_ROWS} FROM built_rows r, json_each(aleph_links(r.typed)) WHERE r.stopped = 0;
  `)
}
