// The counts search and the Tags page read, kept as they change (EA8,
// docs/plans/ea8-search-kept-current.md, §7): a tag's carriers, the live,
// placed blocks carrying it or a tag extending it, and a block's places, as
// the clone rule counts them. Triggers log each write that can move a count
// into `count_changes`, and `settleCounts` (`../../services/kept-counts.ts`)
// brings the counts up to the log before anything reads them. Filled here
// from what an index already holds.

import type { Database } from 'better-sqlite3'

const TAGS = '00000000-0000-0000-0000-000000000004'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const FAVORITES = '00000000-0000-0000-0000-000000000006'

/** A placement that is a place: under a live parent other than the Library and Favorites. */
const PLACE = (p: string) =>
  `${p}.parent_id IS NOT '${LIBRARY}' AND ${p}.parent_id IS NOT '${FAVORITES}' AND ${p}.parent_id NOT IN (SELECT block_id FROM trash)`

export function v17(db: Database): void {
  db.exec(`
    CREATE TABLE tag_carriers (tag TEXT PRIMARY KEY, count INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE block_places (block_id TEXT PRIMARY KEY, places INTEGER NOT NULL, filed INTEGER NOT NULL) WITHOUT ROWID;
    CREATE INDEX idx_block_places_places ON block_places(places);
    CREATE TABLE count_changes (kind TEXT NOT NULL, id TEXT NOT NULL, other TEXT, delta INTEGER NOT NULL);

    CREATE TRIGGER count_changes_tag_insert AFTER INSERT ON block_tags BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('tag', NEW.block_id, NEW.tag, 1);
    END;
    CREATE TRIGGER count_changes_tag_delete AFTER DELETE ON block_tags BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('tag', OLD.block_id, OLD.tag, -1);
    END;
    CREATE TRIGGER count_changes_tag_update AFTER UPDATE ON block_tags
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.tag IS NOT NEW.tag BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('tag', OLD.block_id, OLD.tag, -1), ('tag', NEW.block_id, NEW.tag, 1);
    END;

    CREATE TRIGGER count_changes_trash_insert AFTER INSERT ON trash BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('trash', NEW.block_id, NULL, 1);
    END;
    CREATE TRIGGER count_changes_trash_delete AFTER DELETE ON trash BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('trash', OLD.block_id, NULL, -1);
    END;

    CREATE TRIGGER count_changes_place_insert AFTER INSERT ON placements BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('place', NEW.block_id, NEW.parent_id, 1);
    END;
    CREATE TRIGGER count_changes_place_delete AFTER DELETE ON placements BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('place', OLD.block_id, OLD.parent_id, -1);
    END;
    CREATE TRIGGER count_changes_place_update AFTER UPDATE OF block_id, parent_id ON placements
      WHEN OLD.block_id IS NOT NEW.block_id OR OLD.parent_id IS NOT NEW.parent_id BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('place', OLD.block_id, OLD.parent_id, -1), ('place', NEW.block_id, NEW.parent_id, 1);
    END;

    CREATE TRIGGER count_changes_link_insert AFTER INSERT ON block_links
      WHEN NEW.sole = 1 AND NEW.source_kind = 'block' AND NEW.kind IN ('id', 'ref') BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('link', NEW.target, NEW.source_id, 1);
    END;
    CREATE TRIGGER count_changes_link_delete AFTER DELETE ON block_links
      WHEN OLD.sole = 1 AND OLD.source_kind = 'block' AND OLD.kind IN ('id', 'ref') BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('link', OLD.target, OLD.source_id, -1);
    END;

    CREATE TRIGGER count_changes_kind AFTER UPDATE OF kind ON blocks WHEN OLD.kind IS NOT NEW.kind BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('kind', NEW.id, NULL, 0);
    END;
    CREATE TRIGGER count_changes_tag_name AFTER UPDATE OF content ON blocks
      WHEN OLD.content IS NOT NEW.content AND EXISTS (SELECT 1 FROM placements WHERE block_id = NEW.id AND parent_id = '${TAGS}') BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('lineage', NEW.id, 'name', 0);
    END;
    CREATE TRIGGER count_changes_extends_insert AFTER INSERT ON tag_extends BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('lineage', NEW.tag_id, 'extends', 0);
    END;
    CREATE TRIGGER count_changes_extends_delete AFTER DELETE ON tag_extends BEGIN
      INSERT INTO count_changes (kind, id, other, delta) VALUES ('lineage', OLD.tag_id, 'extends', 0);
    END;
  `)

  db.exec(`
    INSERT INTO tag_carriers (tag, count)
      SELECT c.tag, COUNT(DISTINCT c.block_id) FROM (
        SELECT l.ancestor AS tag, bt.block_id AS block_id FROM block_tags bt JOIN tag_lineage l ON l.tag = bt.tag
        UNION ALL
        SELECT bt.tag, bt.block_id FROM block_tags bt WHERE bt.tag NOT IN (SELECT tag FROM tag_lineage)
      ) c
      WHERE c.block_id NOT IN (SELECT block_id FROM trash) AND EXISTS (SELECT 1 FROM placements p WHERE p.block_id = c.block_id)
      GROUP BY c.tag;

    WITH stand_ins(target, n) AS (
      SELECT l.target, SUM(CASE WHEN ${PLACE('p')} THEN 1 ELSE 0 END)
        FROM block_links l
        JOIN blocks b ON b.id = l.source_id
        JOIN placements p ON p.block_id = b.id
       WHERE l.kind IN ('id', 'ref') AND l.source_kind = 'block' AND l.sole = 1
         AND b.id != l.target AND b.id NOT IN (SELECT block_id FROM trash)
         AND (b.kind IS NULL OR b.kind != 'code')
         AND NOT EXISTS (SELECT 1 FROM placements cp WHERE cp.parent_id = b.id AND cp.block_id NOT IN (SELECT block_id FROM trash))
       GROUP BY l.target
    )
    INSERT INTO block_places (block_id, places, filed)
      SELECT p.block_id,
             SUM(CASE WHEN ${PLACE('p')} THEN 1 ELSE 0 END) + COALESCE(MAX(s.n), 0),
             MAX(CASE WHEN p.parent_id = '${LIBRARY}' THEN 1 ELSE 0 END)
        FROM placements p LEFT JOIN stand_ins s ON s.target = p.block_id
       GROUP BY p.block_id;
  `)
}
