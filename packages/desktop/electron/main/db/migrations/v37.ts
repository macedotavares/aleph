// The Map's pins (docs/plans/map-section.md, part 2): each place's notes,
// kept as they change. `place_notes` holds a row for each live note made at
// a place or naming it (a link in its text, the place as a field's value),
// `how` its bits (1 made there, 2 naming it); `place_pins` each place's
// counts of them. Triggers log every write that can move either into
// `pin_changes`, a block by its id (`place` 1 when a block became a place or
// stopped being one), and `settlePins` (`../../services/place-pins.ts`)
// brings both up to the log before anything reads them. A place is a block
// with coordinates (`geo`), and is no note of another. Filled here from what
// an index already holds.

import type { Database } from 'better-sqlite3'

/** Every (place, note, how) pair the index holds. */
const PAIRS = `
  SELECT b.made_at AS place_id, b.id AS block_id, 1 AS how
    FROM blocks b JOIN blocks p ON p.id = b.made_at AND p.geo IS NOT NULL
   WHERE b.made_at IS NOT NULL AND b.geo IS NULL AND b.id NOT IN (SELECT block_id FROM trash)
  UNION ALL
  SELECT l.target, b.id, 2
    FROM block_links l JOIN blocks p ON p.id = l.target AND p.geo IS NOT NULL JOIN blocks b ON b.id = l.source_id AND b.geo IS NULL
   WHERE l.source_kind = 'block' AND l.kind IN ('id', 'ref') AND b.id NOT IN (SELECT block_id FROM trash)
  UNION ALL
  SELECT v.ref_block_id, b.id, 2
    FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id AND bp.source != 'trashed'
    JOIN blocks p ON p.id = v.ref_block_id AND p.geo IS NOT NULL JOIN blocks b ON b.id = bp.block_id AND b.geo IS NULL
   WHERE b.id NOT IN (SELECT block_id FROM trash)
  UNION ALL
  SELECT l.target, b.id, 2
    FROM block_links l JOIN block_property_values v ON v.id = l.source_id
    JOIN block_properties bp ON bp.id = v.property_id AND bp.source != 'trashed'
    JOIN blocks p ON p.id = l.target AND p.geo IS NOT NULL JOIN blocks b ON b.id = bp.block_id AND b.geo IS NULL
   WHERE l.source_kind = 'value' AND l.kind IN ('id', 'ref') AND b.id NOT IN (SELECT block_id FROM trash)`

export function v37(db: Database): void {
  db.exec(`
    CREATE TABLE place_notes (place_id TEXT NOT NULL, block_id TEXT NOT NULL, how INTEGER NOT NULL, PRIMARY KEY (place_id, block_id)) WITHOUT ROWID;
    CREATE INDEX idx_place_notes_block ON place_notes(block_id);
    CREATE TABLE place_pins (place_id TEXT PRIMARY KEY, made INTEGER NOT NULL, named INTEGER NOT NULL, notes INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE pin_changes (block_id TEXT NOT NULL, place INTEGER NOT NULL);
    CREATE INDEX idx_blocks_geo ON blocks(geo) WHERE geo IS NOT NULL;
    CREATE INDEX idx_blocks_made_at ON blocks(made_at, created_at) WHERE made_at IS NOT NULL;

    CREATE TRIGGER pin_changes_block_insert AFTER INSERT ON blocks WHEN NEW.made_at IS NOT NULL OR NEW.geo IS NOT NULL BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (NEW.id, NEW.geo IS NOT NULL);
    END;
    CREATE TRIGGER pin_changes_block_delete AFTER DELETE ON blocks WHEN OLD.made_at IS NOT NULL OR OLD.geo IS NOT NULL BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (OLD.id, OLD.geo IS NOT NULL);
    END;
    CREATE TRIGGER pin_changes_made_at AFTER UPDATE OF made_at ON blocks WHEN OLD.made_at IS NOT NEW.made_at BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (NEW.id, 0);
    END;
    CREATE TRIGGER pin_changes_geo AFTER UPDATE OF geo ON blocks WHEN (OLD.geo IS NULL) != (NEW.geo IS NULL) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (NEW.id, 1);
    END;
    CREATE TRIGGER pin_changes_place_row AFTER UPDATE OF content, geo, radius ON blocks
      WHEN NEW.geo IS NOT NULL AND (OLD.content IS NOT NEW.content OR OLD.geo IS NOT NEW.geo OR OLD.radius IS NOT NEW.radius) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (NEW.id, 0);
    END;

    CREATE TRIGGER pin_changes_trash_insert AFTER INSERT ON trash
      WHEN EXISTS (SELECT 1 FROM place_notes WHERE block_id = NEW.block_id)
        OR EXISTS (SELECT 1 FROM blocks WHERE id = NEW.block_id AND geo IS NOT NULL) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (NEW.block_id, 0);
    END;
    CREATE TRIGGER pin_changes_trash_delete AFTER DELETE ON trash
      WHEN EXISTS (SELECT 1 FROM blocks WHERE id = OLD.block_id AND (made_at IS NOT NULL OR geo IS NOT NULL))
        OR EXISTS (SELECT 1 FROM block_links l JOIN blocks p ON p.id = l.target AND p.geo IS NOT NULL WHERE l.source_kind = 'block' AND l.source_id = OLD.block_id)
        OR EXISTS (SELECT 1 FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id WHERE bp.block_id = OLD.block_id
                    AND (v.ref_block_id IS NOT NULL OR instr(v.value, '[[') > 0)) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (OLD.block_id, 0);
    END;

    CREATE TRIGGER pin_changes_link_insert AFTER INSERT ON block_links
      WHEN NEW.source_kind = 'block' AND EXISTS (SELECT 1 FROM blocks WHERE id = NEW.target AND geo IS NOT NULL) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (NEW.source_id, 0);
    END;
    CREATE TRIGGER pin_changes_link_delete AFTER DELETE ON block_links
      WHEN OLD.source_kind = 'block' AND EXISTS (SELECT 1 FROM blocks WHERE id = OLD.target AND geo IS NOT NULL) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (OLD.source_id, 0);
    END;

    CREATE TRIGGER pin_changes_value_insert AFTER INSERT ON block_property_values
      WHEN NEW.ref_block_id IS NOT NULL OR instr(NEW.value, '[[') > 0 BEGIN
      INSERT INTO pin_changes (block_id, place) SELECT block_id, 0 FROM block_properties WHERE id = NEW.property_id;
    END;
    CREATE TRIGGER pin_changes_value_update AFTER UPDATE OF value, ref_block_id, property_id ON block_property_values
      WHEN OLD.ref_block_id IS NOT NEW.ref_block_id OR OLD.value IS NOT NEW.value OR OLD.property_id IS NOT NEW.property_id BEGIN
      INSERT INTO pin_changes (block_id, place) SELECT block_id, 0 FROM block_properties WHERE id IN (OLD.property_id, NEW.property_id);
    END;
    CREATE TRIGGER pin_changes_value_delete AFTER DELETE ON block_property_values
      WHEN OLD.ref_block_id IS NOT NULL OR instr(OLD.value, '[[') > 0 BEGIN
      INSERT INTO pin_changes (block_id, place) SELECT block_id, 0 FROM block_properties WHERE id = OLD.property_id;
    END;
    CREATE TRIGGER pin_changes_field_row AFTER UPDATE OF source, block_id ON block_properties
      WHEN OLD.source IS NOT NEW.source OR OLD.block_id IS NOT NEW.block_id BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (OLD.block_id, 0), (NEW.block_id, 0);
    END;
    CREATE TRIGGER pin_changes_field_row_delete AFTER DELETE ON block_properties
      WHEN EXISTS (SELECT 1 FROM place_notes WHERE block_id = OLD.block_id) BEGIN
      INSERT INTO pin_changes (block_id, place) VALUES (OLD.block_id, 0);
    END;

    INSERT INTO place_notes (place_id, block_id, how)
      SELECT place_id, block_id, MAX(how = 1) + 2 * MAX(how = 2) FROM (${PAIRS}) GROUP BY place_id, block_id;
    INSERT INTO place_pins (place_id, made, named, notes)
      SELECT place_id, SUM(how & 1), SUM((how & 2) >> 1), COUNT(*) FROM place_notes GROUP BY place_id;
  `)
}
