// Each list's rows, counted as writes change them (EA15b part 5b,
// docs/plans/ea15-the-budgets.md, E34): how many rows a node has under it,
// how many of them are tasks and how many done, the rows in the Trash
// counted apart (`held`), since a list leaves them out and a trashed node's
// own list shows them. A list past 500 rows is read by window (EA10), and
// its length was a count of the whole list at every read; a row's count of
// its own list (`batchChildFacts`) was the same count, with its tasks.
//
// Triggers keep the counts: each change of a placement, of the Trash or of
// a block's task state moves the counts of the lists it touches by what
// that one row is at that moment, so any order of writes leaves them what
// a count of the tables gives (`../../services/list-rows.ts`,
// `fillListRows`, which a load runs and this migration does). A block's
// task state leaves the counts before its row goes (`BEFORE DELETE`): its
// placements go after it, by the foreign key, and read no state by then.
//
// No statement here takes a conflict clause: an outer upsert's would
// override it (`../../org-sync/org-writer.ts`, the writer's own triggers).

import type { Database } from 'better-sqlite3'

const TRASHED = (id: string) => `EXISTS (SELECT 1 FROM trash WHERE block_id = ${id})`
const STATE = (id: string) => `(SELECT task_state FROM blocks WHERE id = ${id})`

/** `block`'s row under `parent` counted in (1) or out (-1), by what the block is now. */
const row = (parent: string, block: string, sign: 1 | -1) => `
  ${sign === 1 ? `INSERT INTO list_rows (parent_id) SELECT ${parent} WHERE ${parent} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM list_rows WHERE parent_id = ${parent});` : ''}
  UPDATE list_rows SET
    rows = rows + ${sign} * (NOT ${TRASHED(block)}),
    tasks = tasks + ${sign} * (NOT ${TRASHED(block)} AND ${STATE(block)} IS NOT NULL),
    done = done + ${sign} * (NOT ${TRASHED(block)} AND ${STATE(block)} IS 'done'),
    held = held + ${sign} * ${TRASHED(block)},
    held_tasks = held_tasks + ${sign} * (${TRASHED(block)} AND ${STATE(block)} IS NOT NULL),
    held_done = held_done + ${sign} * (${TRASHED(block)} AND ${STATE(block)} IS 'done')
   WHERE parent_id = ${parent};
  ${sign === -1 ? `DELETE FROM list_rows WHERE parent_id = ${parent} AND rows = 0 AND held = 0;` : ''}`

/** `block`'s rows moved into the Trash's count (1) or out of it (-1), in every list that holds one. */
const trashed = (block: string, sign: 1 | -1) => `
  UPDATE list_rows SET
    rows = rows - ${sign},
    tasks = tasks - ${sign} * (${STATE(block)} IS NOT NULL),
    done = done - ${sign} * (${STATE(block)} IS 'done'),
    held = held + ${sign},
    held_tasks = held_tasks + ${sign} * (${STATE(block)} IS NOT NULL),
    held_done = held_done + ${sign} * (${STATE(block)} IS 'done')
   WHERE parent_id IN (SELECT parent_id FROM placements WHERE block_id = ${block});`

/** A block's task state changed from `was` to `is` (SQL expressions), in every list that holds a row of it. */
const state = (block: string, was: string, is: string) => `
  UPDATE list_rows SET
    tasks = tasks + (NOT ${TRASHED(block)}) * ((${is} IS NOT NULL) - (${was} IS NOT NULL)),
    done = done + (NOT ${TRASHED(block)}) * ((${is} IS 'done') - (${was} IS 'done')),
    held_tasks = held_tasks + ${TRASHED(block)} * ((${is} IS NOT NULL) - (${was} IS NOT NULL)),
    held_done = held_done + ${TRASHED(block)} * ((${is} IS 'done') - (${was} IS 'done'))
   WHERE parent_id IN (SELECT parent_id FROM placements WHERE block_id = ${block});`

/** Every list's counts, from the tables as they stand: this migration's own copy of `fillListRows`'s statement. */
const FILL = `
  INSERT INTO list_rows (parent_id, rows, tasks, done, held, held_tasks, held_done)
    SELECT p.parent_id,
           SUM(t.block_id IS NULL),
           SUM(t.block_id IS NULL AND b.task_state IS NOT NULL),
           SUM(t.block_id IS NULL AND b.task_state IS 'done'),
           SUM(t.block_id IS NOT NULL),
           SUM(t.block_id IS NOT NULL AND b.task_state IS NOT NULL),
           SUM(t.block_id IS NOT NULL AND b.task_state IS 'done')
      FROM placements p
      LEFT JOIN blocks b ON b.id = p.block_id
      LEFT JOIN trash t ON t.block_id = p.block_id
     WHERE p.parent_id IS NOT NULL
     GROUP BY p.parent_id`

export function v43(db: Database): void {
  db.exec(`
    CREATE TABLE list_rows (
      parent_id  TEXT PRIMARY KEY,
      rows       INTEGER NOT NULL DEFAULT 0,
      tasks      INTEGER NOT NULL DEFAULT 0,
      done       INTEGER NOT NULL DEFAULT 0,
      held       INTEGER NOT NULL DEFAULT 0,
      held_tasks INTEGER NOT NULL DEFAULT 0,
      held_done  INTEGER NOT NULL DEFAULT 0
    ) WITHOUT ROWID;

    CREATE TRIGGER list_rows_place_insert AFTER INSERT ON placements WHEN NEW.parent_id IS NOT NULL BEGIN
      ${row('NEW.parent_id', 'NEW.block_id', 1)}
    END;
    CREATE TRIGGER list_rows_place_delete AFTER DELETE ON placements WHEN OLD.parent_id IS NOT NULL BEGIN
      ${row('OLD.parent_id', 'OLD.block_id', -1)}
    END;
    CREATE TRIGGER list_rows_place_update AFTER UPDATE OF parent_id, block_id ON placements
      WHEN OLD.parent_id IS NOT NEW.parent_id OR OLD.block_id IS NOT NEW.block_id BEGIN
      ${row('OLD.parent_id', 'OLD.block_id', -1)}
      ${row('NEW.parent_id', 'NEW.block_id', 1)}
    END;

    CREATE TRIGGER list_rows_trash_insert AFTER INSERT ON trash BEGIN
      ${trashed('NEW.block_id', 1)}
    END;
    CREATE TRIGGER list_rows_trash_delete AFTER DELETE ON trash BEGIN
      ${trashed('OLD.block_id', -1)}
    END;
    CREATE TRIGGER list_rows_trash_update AFTER UPDATE OF block_id ON trash WHEN OLD.block_id IS NOT NEW.block_id BEGIN
      ${trashed('OLD.block_id', -1)}
      ${trashed('NEW.block_id', 1)}
    END;

    CREATE TRIGGER list_rows_state_update AFTER UPDATE OF task_state ON blocks WHEN OLD.task_state IS NOT NEW.task_state BEGIN
      ${state('NEW.id', 'OLD.task_state', 'NEW.task_state')}
    END;
    CREATE TRIGGER list_rows_state_insert AFTER INSERT ON blocks WHEN NEW.task_state IS NOT NULL BEGIN
      ${state('NEW.id', 'NULL', 'NEW.task_state')}
    END;
    CREATE TRIGGER list_rows_state_delete BEFORE DELETE ON blocks WHEN OLD.task_state IS NOT NULL BEGIN
      ${state('OLD.id', 'OLD.task_state', 'NULL')}
    END;
  `)
  db.exec(FILL)
}
