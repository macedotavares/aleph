// The file nodes, kept (E106, docs/plans/e105-e106-graph-send-and-file-nodes.md).
// The window's list of file nodes (`listFileNodes` in
// `../../services/asset-links.ts`) read every file link's block to find its
// label and its kind: 541 ms at a million blocks at a second computer's join,
// a block read from a page not in memory for each of 7,236 file nodes. This
// table holds, for each block whose whole text is one `[[file:…][label]]`
// link and whose kind is null, its path and its label unescaped, so the list
// reads it whole.
//
// Three triggers keep it from the blocks' text and kind. Their `WHEN` leaves
// a write to a text with no file link untouched. A trashed block keeps its
// row, and the list leaves it out. Named `block_links_file_node_*`, they rest
// with the links' triggers through a load (`restLinkTriggers`), and
// `fillLinks` fills the table after its rows (`../links.ts`).
//
// The fill below reads the file links of `block_links`, a covering index,
// and each one's block: the old list's read, once, at the first open after
// this migration.

import type { Database } from 'better-sqlite3'

export function v50(db: Database): void {
  db.exec(`
    CREATE TABLE file_nodes (
      block_id TEXT PRIMARY KEY,
      path     TEXT NOT NULL,
      label    TEXT NOT NULL
    ) WITHOUT ROWID;

    CREATE TRIGGER block_links_file_node_insert AFTER INSERT ON blocks
      WHEN NEW.kind IS NULL AND instr(NEW.content, '[[file:') > 0 BEGIN
      INSERT OR REPLACE INTO file_nodes (block_id, path, label)
        SELECT NEW.id, value ->> 0, value ->> 1 FROM json_each(aleph_file_node(NEW.content));
    END;

    CREATE TRIGGER block_links_file_node_update AFTER UPDATE OF content, kind ON blocks
      WHEN (OLD.content IS NOT NEW.content OR OLD.kind IS NOT NEW.kind)
       AND (instr(OLD.content, '[[file:') > 0 OR instr(NEW.content, '[[file:') > 0) BEGIN
      DELETE FROM file_nodes WHERE block_id = OLD.id;
      INSERT OR REPLACE INTO file_nodes (block_id, path, label)
        SELECT NEW.id, value ->> 0, value ->> 1
          FROM json_each(aleph_file_node(CASE WHEN NEW.kind IS NULL THEN NEW.content END));
    END;

    CREATE TRIGGER block_links_file_node_delete AFTER DELETE ON blocks
      WHEN instr(OLD.content, '[[file:') > 0 BEGIN
      DELETE FROM file_nodes WHERE block_id = OLD.id;
    END;

    INSERT OR REPLACE INTO file_nodes (block_id, path, label)
      SELECT b.id, j.value ->> 0, j.value ->> 1
        FROM block_links l JOIN blocks b ON b.id = l.source_id, json_each(aleph_file_node(b.content)) j
       WHERE l.kind = 'file' AND l.sole = 1 AND l.source_kind = 'block' AND b.kind IS NULL;
  `)
}
