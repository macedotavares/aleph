// The index's schema: the baseline, made in an empty index, and no other
// version opened (docs/plans/no-legacy-paths.md).

import { describe, expect, it } from 'vitest'
import Sqlite from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { INDEX_VERSION, IndexVersionMismatch, openDatabase } from './index.js'
import { dropMark, isTakenOut, markTakenOut, marksOf, setSharedRoom, stampMark, takenOutTrash, unmarkTakenOut, type SharedRoom } from './shared-rows.js'
import { v51 } from './migrations/v51.js'
import { v68 } from './migrations/v68.js'
import { v74 } from './migrations/v74.js'
import { v75 } from './migrations/v75.js'
import { v76 } from './migrations/v76.js'
import { v77 } from './migrations/v77.js'
import { v78 } from './migrations/v78.js'
import { v79 } from './migrations/v79.js'
import { v80 } from './migrations/v80.js'
import { v81 } from './migrations/v81.js'
import { v82 } from './migrations/v82.js'
import { v83 } from './migrations/v83.js'
import { v84 } from './migrations/v84.js'
import { v85 } from './migrations/v85.js'
import { v86 } from './migrations/v86.js'
import { outsideMarkOf, recordOutsideMarks } from '../org-file-state.js'

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-index-'))
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the index schema', () => {
  it("is made whole in an empty index, at this build's version, with the anchors", () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      expect(db.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
      expect(db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'blocks'").pluck().get()).toBe(1)
      expect(db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBeGreaterThan(0)
      db.close()
      // Opened again, it is left as it is.
      const again = openDatabase(dir)
      expect(again.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
      again.close()
    })
  })

  it('refuses an index from before the baseline, or from a newer build', () => {
    withDir((dir) => {
      const old = new Sqlite(join(dir, 'index.db'))
      old.exec('CREATE TABLE schema_version (version INTEGER)')
      old.close()
      expect(() => openDatabase(dir)).toThrow(IndexVersionMismatch)
    })
    withDir((dir) => {
      const newer = new Sqlite(join(dir, 'index.db'))
      newer.pragma(`user_version = ${INDEX_VERSION + 1}`)
      newer.exec('CREATE TABLE t (x)')
      newer.close()
      expect(() => openDatabase(dir)).toThrow(IndexVersionMismatch)
    })
  })

  // SQLite checks the whole schema again at a DROP COLUMN or a RENAME COLUMN, and that check can't resolve an aliased
  // UPDATE in a trigger ("no such column: k.tag_id", backlog #2059). Any table's column change would then fail.
  it('lets a later migration drop and rename a column, whatever table it touches', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('CREATE TABLE scratch_columns (kept TEXT, renamed TEXT, dropped TEXT)')
      expect(() => db.exec('ALTER TABLE scratch_columns DROP COLUMN dropped')).not.toThrow()
      expect(() => db.exec('ALTER TABLE scratch_columns RENAME COLUMN renamed TO named')).not.toThrow()
      db.close()
    })
  })
})

// A node holds one field row per definition (backlog #1374): v51 takes the index's uniqueness from a row's name to its
// definition. A node's rows of one definition under two names, which the old index let stand, become one.
describe('v51, a field row unique by its definition', () => {
  it('joins two rows of one definition on a node, values in order, and then holds rows by definition and loose ones by name', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec(`
        DROP INDEX uq_block_properties_block_field;
        DROP INDEX uq_block_properties_block_adhoc_key;
        CREATE UNIQUE INDEX uq_block_properties_block_key ON block_properties(block_id, key);
        INSERT INTO blocks (id, content, created_at, updated_at) VALUES ('node', 'A node', 0, 0), ('def', 'Venue', 0, 0), ('def2', 'Venue', 0, 0), ('v1', 'One', 0, 0), ('v2', 'Two', 0, 0);
        INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('def', 'free', 1, 0, 0);
        INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES
          ('a', 'node', 'Venue', '', 'adhoc', 'def', 0, 0), ('b', 'node', 'Old venue', '', 'adhoc', 'def', 0, 0);
        INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) VALUES
          ('x', 'a', 'One', 'v1', 0, 0, 0), ('y', 'b', 'Two', 'v2', 0, 0, 0);
      `)
      db.transaction(() => {
        v51(db)
      })()
      expect(db.prepare('SELECT id FROM block_properties').pluck().all()).toEqual(['a'])
      expect(db.prepare("SELECT id FROM block_property_values WHERE property_id = 'a' ORDER BY position").pluck().all()).toEqual(['x', 'y'])
      const insert = db.prepare(
        "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES (?, 'node', ?, '', 'adhoc', ?, 0, 0)",
      )
      db.prepare("INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('def2', 'free', 1, 0, 0)").run()
      // A second definition of the name, as one in the Trash leaves it, and a loose field of it.
      insert.run('c', 'Venue', 'def2')
      insert.run('d', 'Venue', null)
      expect(() => insert.run('e', 'Other', 'def')).toThrow(/UNIQUE/u)
      expect(() => insert.run('f', 'Venue', null)).toThrow(/UNIQUE/u)
      db.close()
    })
  })
})

// A file held back on a computer that doesn't write the files keeps what its save rendered (backlog #2007): v68 gives
// the mark its render. A mark from before it knows none, and keeps waiting for the role.
describe('v68, a held-back file’s render kept with its mark', () => {
  it('keeps each mark, with no render known, and then stores a render beside one', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec(`
        DROP TABLE org_files_ahead;
        CREATE TABLE org_files_ahead (path TEXT PRIMARY KEY) WITHOUT ROWID;
        INSERT INTO org_files_ahead (path) VALUES ('home.org');
      `)
      db.transaction(() => {
        v68(db)
      })()
      expect(db.prepare('SELECT path, rendered, rendered_blob AS blob FROM org_files_ahead').all()).toEqual([{ path: 'home.org', rendered: 0, blob: null }])
      db.prepare("INSERT INTO org_files_ahead (path, rendered, rendered_blob) VALUES ('notes.org', 1, 'abc')").run()
      expect(db.prepare("SELECT rendered_blob FROM org_files_ahead WHERE path = 'notes.org'").pluck().get()).toBe('abc')
      db.close()
    })
  })
})

// The nodes shared with other people (docs/plans/shared-node.md, step 5): v75 makes the two tables a load fills.
describe('v75, the shared nodes and their blocks', () => {
  it('makes both tables empty, a node found by its file until the sharing service says more', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_blocks; DROP TABLE shared_nodes;')
      db.transaction(() => {
        v75(db)
      })()
      expect(db.prepare('SELECT COUNT(*) FROM shared_blocks').pluck().get()).toBe(0)
      db.prepare("INSERT INTO shared_nodes (node_id) VALUES ('n1')").run()
      expect(db.prepare('SELECT * FROM shared_nodes').all()).toEqual([{ node_id: 'n1', relay: null, role: null, owner: null, opened_at: null, state: 'found' }])
      db.prepare("INSERT INTO shared_blocks (block_id, node_id) VALUES ('b1', 'n1'), ('n1', 'n1')").run()
      expect(db.prepare("SELECT block_id FROM shared_blocks WHERE node_id = 'n1' ORDER BY 1").pluck().all()).toEqual(['b1', 'n1'])
      db.close()
    })
  })
})
// A shared node's room, which a person's computers tell each other of (docs/plans/shared-node.md, D9, D11): v76 moves the
// relay and the opening time out of `shared_nodes` into `shared_rooms`, beside the room's key.
describe('v76, the shared nodes’ rooms', () => {
  it('makes the rooms’ table and leaves each shared node its role, its owner and its state', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_blocks; DROP TABLE shared_nodes; DROP TABLE shared_rooms;')
      db.transaction(() => {
        v75(db)
      })()
      db.prepare(
        "INSERT INTO shared_nodes (node_id, relay, role, owner, opened_at, state) VALUES ('n1', 'wss://relay.example', 'edit', 'o1', '2026-12-23T10:15:00Z', 'open')",
      ).run()
      db.transaction(() => {
        v76(db)
      })()
      expect(db.prepare('SELECT * FROM shared_nodes').all()).toEqual([{ node_id: 'n1', role: 'edit', owner: 'o1', state: 'open' }])
      // The room's key was never in the index: the next open reads it from the manifest, and a live node writes it.
      expect(db.prepare('SELECT COUNT(*) FROM shared_rooms').pluck().get()).toBe(0)
      db.prepare("INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES ('n1', 'k1', 'wss://relay.example', '2026-12-23T10:15:00Z')").run()
      expect(() =>
        db.prepare("INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES ('n1', 'k2', 'wss://other.example', '2026-12-24T10:15:00Z')").run(),
      ).toThrow(/UNIQUE/u)
      db.close()
    })
  })
})

// Whose a shared node is, kept with its room so every computer of the person reads it (docs/plans/network-1-people.md,
// 1b.1): v78 moves `owner` and `theirs` out of `shared_nodes` into `shared_rooms`.
describe('v78, whose a shared node is', () => {
  it('copies the owner and whether the node is someone else’s into its room, and drops both from the node’s row', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_blocks; DROP TABLE shared_nodes; DROP TABLE shared_rooms;')
      db.transaction(() => {
        v75(db)
        v76(db)
        v77(db)
      })()
      db.exec(`
        INSERT INTO shared_nodes (node_id, role, owner, state, theirs) VALUES
          ('n1', 'edit', 'o1', 'open', 1), ('n2', 'edit', 'o2', 'open', 0), ('n3', 'view', 'o3', 'ended', 1);
        INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES
          ('n1', 'k1', 'wss://relay.example', '2026-12-23T10:15:00Z'),
          ('n2', 'k2', 'wss://relay.example', '2026-12-24T10:15:00Z'),
          ('n4', 'k4', 'wss://relay.example', '2026-12-25T10:15:00Z');
      `)
      db.transaction(() => {
        v78(db)
      })()
      expect(db.prepare('SELECT * FROM shared_nodes ORDER BY node_id').all()).toEqual([
        { node_id: 'n1', role: 'edit', state: 'open' },
        { node_id: 'n2', role: 'edit', state: 'open' },
        { node_id: 'n3', role: 'view', state: 'ended' },
      ])
      // A room whose node `shared_nodes` doesn't hold knows nobody yet; a node with no room keeps nothing of either.
      expect(db.prepare('SELECT node_id, owner, theirs FROM shared_rooms ORDER BY node_id').all()).toEqual([
        { node_id: 'n1', owner: 'o1', theirs: 1 },
        { node_id: 'n2', owner: 'o2', theirs: 0 },
        { node_id: 'n4', owner: null, theirs: 0 },
      ])
      db.close()
    })
  })
})

// The stay of a shared node a computer holds (docs/plans/accepted-stay.md, step 1): v80 adds `stay` to each room's row.
describe('v80, the stay a computer holds', () => {
  it('adds the column to each room it holds, at 0', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('ALTER TABLE shared_rooms DROP COLUMN stay')
      db.prepare("INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES ('n1', 'k1', 'wss://relay.example', '2026-12-23T10:15:00Z')").run()
      db.transaction(() => {
        v80(db)
      })()
      expect(db.prepare('SELECT node_id, room, stay FROM shared_rooms').all()).toEqual([{ node_id: 'n1', room: 'k1', stay: 0 }])
      db.close()
    })
  })
})

// How a person's computers tell each other by stay (docs/plans/accepted-stay.md, step 2): v81 makes the two tables, keyed
// by the node, the room and the stay, whose stay reads back a number whatever it was written as.
describe('v81, the stays a person holds and those that ended', () => {
  it('makes both tables empty, and keeps each stay by its node, its room and its number', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_stays; DROP TABLE shared_stays_ended')
      db.transaction(() => {
        v81(db)
      })()
      expect(db.prepare('SELECT count(*) FROM shared_stays').pluck().get()).toBe(0)
      const mark = db.prepare('INSERT OR IGNORE INTO shared_stays_ended (node_id, room, stay, by_choice) VALUES (?, ?, ?, ?)')
      mark.run('n1', 'k1', '1', 1)
      mark.run('n1', 'k1', 1, 0)
      mark.run('n1', 'k1', 3, 0)
      expect(db.prepare('SELECT stay, by_choice FROM shared_stays_ended ORDER BY stay').all()).toEqual([
        { stay: 1, by_choice: 1 },
        { stay: 3, by_choice: 0 },
      ])
      db.close()
    })
  })
})

// The rows a person moved out of a shared node (docs/plans/moved-out-row.md, step 2): v82 makes the table, keyed by the
// node and the moved row's old id.
describe('v82, the rows moved out of a shared node', () => {
  it('makes the table empty', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_taken_out')
      db.transaction(() => {
        v82(db)
      })()
      expect(db.prepare('SELECT count(*) FROM shared_taken_out').pluck().get()).toBe(0)
      db.close()
    })
  })
})

// A mark is an entry of its own, with room for where the row left (docs/plans/taken-out-marks.md): v85 makes the table
// again, keyed by the node, the row and the take-out's id.
describe('v85, each take-out’s mark an entry of its own', () => {
  it('makes the table again, empty, over v82’s rows', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_taken_out')
      db.transaction(() => {
        v82(db)
      })()
      db.prepare('INSERT INTO shared_taken_out (node_id, block_id, taken_at) VALUES (?, ?, ?)').run('n1', 'ferry', 1)
      db.transaction(() => {
        v85(db)
      })()
      expect(db.prepare('SELECT count(*) FROM shared_taken_out').pluck().get()).toBe(0)
      expect(db.prepare("SELECT name FROM pragma_table_info('shared_taken_out') ORDER BY cid").pluck().all()).toEqual([
        'node_id',
        'block_id',
        'id',
        'taken_at',
        'point',
      ])
      db.close()
    })
  })

  it('keeps an entry for each take-out, says which node it names, names each row the Trash holds at its root once, and takes a row’s marks away', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      markTakenOut(db, 'n1', 'ferry', 1)
      markTakenOut(db, 'n1', 'ferry', 2)
      markTakenOut(db, 'n1', 'maps', 3)
      markTakenOut(db, 'n2', 'pack', 4)
      const ferry = db
        .prepare("SELECT id, taken_at, point FROM shared_taken_out WHERE node_id = 'n1' AND block_id = 'ferry' ORDER BY taken_at")
        .all() as Array<{
        id: string
        taken_at: number
        point: string | null
      }>
      expect(ferry.map((m) => [m.taken_at, m.point])).toEqual([
        [1, null],
        [2, null],
      ])
      expect(new Set(ferry.map((m) => m.id)).size).toBe(2)
      // A mark is read by its node and its row: the pack is marked for the second node alone.
      expect([isTakenOut(db, 'n1', 'ferry'), isTakenOut(db, 'n2', 'pack'), isTakenOut(db, 'n1', 'pack'), isTakenOut(db, 'n1', 'call')]).toEqual([
        true,
        true,
        false,
        false,
      ])
      // The ferry is in the Trash at its root, the maps are held under it, and the pack isn't there.
      const trash = db.prepare('INSERT INTO trash (block_id, trashed_at, root_id) VALUES (?, 0, ?)')
      trash.run('ferry', null)
      trash.run('maps', 'ferry')
      expect(takenOutTrash(db)).toEqual(['ferry'])
      unmarkTakenOut(db, 'n1', 'ferry')
      expect([isTakenOut(db, 'n1', 'ferry'), isTakenOut(db, 'n1', 'maps')]).toEqual([false, true])
      expect(takenOutTrash(db)).toEqual([])
      db.close()
    })
  })

  it('reads the marks with no point always and the stamped ones when asked for, and stamps and drops one entry alone', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      markTakenOut(db, 'n1', 'ferry', 1)
      markTakenOut(db, 'n1', 'ferry', 2)
      markTakenOut(db, 'n1', 'maps', 3)
      markTakenOut(db, 'n2', 'ferry', 4)
      const all = () => db.prepare('SELECT node_id, block_id, taken_at, point FROM shared_taken_out ORDER BY taken_at').raw().all()
      const idAt = (at: number) => db.prepare('SELECT id FROM shared_taken_out WHERE taken_at = ?').pluck().get(at) as string
      const read = (rows: readonly string[] | null) =>
        marksOf(db, 'n1', rows)
          .map((m) => `${m.block_id} ${m.point ?? '-'}`)
          .sort()
      stampMark(db, 'n1', 'ferry', idAt(1), 'p1')
      stampMark(db, 'n1', 'maps', idAt(3), 'p3')
      expect(all()).toEqual([
        ['n1', 'ferry', 1, 'p1'],
        ['n1', 'ferry', 2, null],
        ['n1', 'maps', 3, 'p3'],
        ['n2', 'ferry', 4, null],
      ])
      expect(read(null)).toEqual(['ferry -', 'ferry p1', 'maps p3'])
      expect(read([])).toEqual(['ferry -'])
      expect(read(['maps'])).toEqual(['ferry -', 'maps p3'])
      expect(marksOf(db, 'n1', ['maps']).find((m) => m.block_id === 'maps')?.id).toBe(idAt(3))
      dropMark(db, 'n1', 'ferry', idAt(1))
      expect(all()).toEqual([
        ['n1', 'ferry', 2, null],
        ['n1', 'maps', 3, 'p3'],
        ['n2', 'ferry', 4, null],
      ])
      db.close()
    })
  })
})

// The places a shared node keeps for nodes this person doesn't have (docs/plans/private-rows.md, step 2): v83 makes the
// table, one row for each parent and node, with an index by position and one by node.
describe('v83, the private places', () => {
  it('makes the table empty, with its two indexes, and keeps one place for each parent and node', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE private_places')
      db.transaction(() => {
        v83(db)
      })()
      expect(db.prepare('SELECT count(*) FROM private_places').pluck().get()).toBe(0)
      expect(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'private_places' AND sql IS NOT NULL ORDER BY name").pluck().all(),
      ).toEqual(['idx_private_places_block', 'idx_private_places_position'])
      const put = db.prepare('INSERT OR REPLACE INTO private_places (parent_id, block_id, position) VALUES (?, ?, ?)')
      put.run('trip', 'camping', 'a0')
      put.run('trip', 'camping', 'a1')
      put.run('pack', 'camping', 'a0')
      expect(db.prepare('SELECT parent_id, position FROM private_places ORDER BY parent_id').all()).toEqual([
        { parent_id: 'pack', position: 'a0' },
        { parent_id: 'trip', position: 'a1' },
      ])
      db.close()
    })
  })
})

// The labels that wait for a rename to end (#2427): v84 makes the table, one wait a block, of one of the two scopes.
describe('v84, the labels that wait for a rename to end', () => {
  it('makes the table empty, and keeps one wait a block, in scope `all` or `own`', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE labels_waiting')
      db.transaction(() => {
        v84(db)
      })()
      expect(db.prepare('SELECT count(*) FROM labels_waiting').pluck().get()).toBe(0)
      const wait = db.prepare('INSERT OR REPLACE INTO labels_waiting (id, from_text, scope, up_to) VALUES (?, ?, ?, ?)')
      wait.run('b1', 'Trip plan', 'all', null)
      wait.run('b1', 'Trip plan', 'own', 'Trip plan, May')
      expect(() => wait.run('b2', 'Trip plan', 'everyone', null)).toThrow(/CHECK constraint/)
      expect(db.prepare('SELECT id, from_text, scope, up_to FROM labels_waiting').all()).toEqual([
        { id: 'b1', from_text: 'Trip plan', scope: 'own', up_to: 'Trip plan, May' },
      ])
      db.close()
    })
  })
})

// The Trash's entries of a shared node that wait for its rows after a rebuild (#2287): v86 makes the table, one entry a row.
describe('v86, the entries of a shared node that wait', () => {
  it('makes the table empty, and keeps one entry for each row at the Trash’s root', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE shared_trash_waiting')
      db.transaction(() => {
        v86(db)
      })()
      const put = db.prepare('INSERT OR REPLACE INTO shared_trash_waiting (node_id, root_id, entry) VALUES (?, ?, ?)')
      for (const entry of ['{}', '{"trash":[]}']) put.run('n1', 'b1', entry)
      expect(db.prepare('SELECT * FROM shared_trash_waiting').all()).toEqual([{ node_id: 'n1', root_id: 'b1', entry: '{"trash":[]}' }])
      db.close()
    })
  })
})

// The nodes the Graph leaves out (docs/plans/network-1-people.md, 1b.3): v79 makes the table the Graph keeps them in, and
// logs a node whose room alone changes whose it is, which no write to the node's places says.
describe('v79, the nodes the Graph leaves out', () => {
  const room: SharedRoom = { room: 'k1', relay: 'wss://relay.example', openedAt: '2026-12-30T10:15:00Z', owner: 'o1', theirs: true, stay: 1 }

  it('makes the table, and logs a node each time its room says, or stops saying, that someone else shared it', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      expect(db.prepare('SELECT COUNT(*) FROM graph_unplaced').pluck().get()).toBe(0)
      /** What `write` logs into an empty `graph_pending`. */
      const logged = (write: () => void) => {
        db.exec('DELETE FROM graph_pending')
        write()
        return db.prepare('SELECT kind, id FROM graph_pending').all()
      }
      /** What writing the room of `id` logs. */
      const written = (id: string, as: SharedRoom) =>
        logged(() => {
          setSharedRoom(db, id, as)
        })
      const node = [{ kind: 'b', id: 'n1' }]
      expect(written('n1', room)).toEqual(node)
      expect(written('n1', room)).toEqual([])
      expect(written('n1', { ...room, room: 'k2' })).toEqual([])
      expect(written('n1', { ...room, theirs: false })).toEqual(node)
      setSharedRoom(db, 'n1', room)
      expect(logged(() => db.prepare("DELETE FROM shared_rooms WHERE node_id = 'n1'").run())).toEqual(node)
      // A room of the person's own node changes nothing the Graph leaves out, as it comes or goes.
      expect(written('n2', { ...room, theirs: false })).toEqual([])
      expect(logged(() => db.prepare("DELETE FROM shared_rooms WHERE node_id = 'n2'").run())).toEqual([])
      db.close()
    })
  })

  it('has a graph kept before it built again', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec(`
        DROP TRIGGER graph_pending_room_insert;
        DROP TRIGGER graph_pending_room_delete;
        DROP TRIGGER graph_pending_room_theirs;
        DROP TABLE graph_unplaced;
        DELETE FROM graph_pending;
      `)
      db.transaction(() => {
        v79(db)
      })()
      expect(db.prepare('SELECT kind, id FROM graph_pending').all()).toEqual([{ kind: 'all', id: '' }])
      db.close()
    })
  })
})

// The mark each file last came in with from outside Aleph (backlog #1855): v74 makes its table, empty, and a mark
// recorded again for a path takes the place of the one it held.
describe('v74, the mark a file last came in with from outside Aleph', () => {
  it('starts empty, and keeps one mark a path', () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      db.exec('DROP TABLE org_files_outside')
      db.transaction(() => {
        v74(db)
      })()
      expect(db.prepare('SELECT COUNT(*) FROM org_files_outside').pluck().get()).toBe(0)
      expect(outsideMarkOf(db, 'home.org')).toBeUndefined()
      recordOutsideMarks(db, new Map([['home.org', { mark: 'a'.repeat(40), blob: 'b'.repeat(40) }]]))
      recordOutsideMarks(db, new Map([['home.org', { mark: 'c'.repeat(40), blob: 'd'.repeat(40) }]]))
      expect(outsideMarkOf(db, 'home.org')).toEqual({ mark: 'c'.repeat(40), blob: 'd'.repeat(40) })
      expect(db.prepare('SELECT COUNT(*) FROM org_files_outside').pluck().get()).toBe(1)
      db.close()
    })
  })
})
