// The three migrations that fill a kept table from the rows an index already
// holds (test audit MC7): v37 the Map's pins, v43 each list's counts, v47
// which fields name each node. The other tests open fresh indexes, which run
// every migration on empty tables. Each case here opens an index, takes the
// migration's table and triggers off, writes rows as an index of the version
// before held them, runs the migration, and compares the table
// with what the migration should have counted, written out by hand and
// compared with the load's own whole count (`fillPins`, `fillListRows`,
// `fillCounts`), as file-nodes.test.ts does for v50.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { fillCounts } from '../services/kept-counts.js'
import { fillListRows } from '../services/list-rows.js'
import { fillPins } from '../services/place-pins.js'
import { openDatabase } from './index.js'
import { v37 } from './migrations/v37.js'
import { v43 } from './migrations/v43.js'
import { v47 } from './migrations/v47.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-kept-fills-'))
  db = openDatabase(dir)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const link = (id: string) => `see [[id:${id}]]`

/** Takes the objects of `table` off the index: its triggers by `triggers`, then the tables. */
function takeOff(triggers: string[], tables: string[]): void {
  for (const glob of triggers) {
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name GLOB ?").pluck().all(glob) as string[]
    for (const name of names) db.exec(`DROP TRIGGER ${name}`)
  }
  for (const table of tables) db.exec(`DROP TABLE ${table}`)
}

/** The migration run on the index, as the open that finds the version before it runs it. */
function migrate(run: (db: Database) => void): void {
  db.transaction(() => {
    run(db)
  })()
}

const putBlock = (id: string, content = '', fields: { task?: string; made?: string; geo?: string } = {}) =>
  db
    .prepare('INSERT INTO blocks (id, content, created_at, updated_at, task_state, made_at, geo) VALUES (?, ?, 0, 0, ?, ?, ?)')
    .run(id, content, fields.task ?? null, fields.made ?? null, fields.geo ?? null)

const place = (id: string, block: string, parent: string | null) =>
  db.prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, 'a', 0)").run(id, block, parent)

const field = (id: string, block: string, key: string, definition: string | null) =>
  db
    .prepare("INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES (?, ?, ?, '', 'adhoc', ?, 0, 0)")
    .run(id, block, key, definition)

const value = (id: string, field: string, ref: string | null, position: number) =>
  db
    .prepare("INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) VALUES (?, ?, '', ?, ?, 0, 0)")
    .run(id, field, ref, position)

describe("v37, the Map's pins, filled from the rows an index holds", () => {
  it('counts each place’s notes by how they reach it: made there, naming it, or both, and none in the Trash', () => {
    takeOff(['pin_changes_*'], ['place_notes', 'place_pins', 'pin_changes'])
    db.exec('DROP INDEX idx_blocks_geo; DROP INDEX idx_blocks_made_at')
    putBlock('place-p', 'A place', { geo: '41.1,-8.6' })
    putBlock('made', 'made here', { made: 'place-p' })
    putBlock('linked', link('place-p'))
    putBlock('valued', 'a field holds it')
    field('f-valued', 'valued', 'where', null)
    value('v-valued', 'f-valued', 'place-p', 0)
    putBlock('both', link('place-p'), { made: 'place-p' })
    putBlock('trashed', 'made here, gone', { made: 'place-p' })
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('trashed')
    putBlock('other-place', 'a second place', { geo: '10,10' })
    putBlock('stray', 'made nowhere known', { made: 'no-such-place' })
    migrate(v37)

    const notes = db.prepare('SELECT place_id, block_id, how FROM place_notes ORDER BY block_id').all()
    expect(notes).toEqual([
      { place_id: 'place-p', block_id: 'both', how: 3 },
      { place_id: 'place-p', block_id: 'linked', how: 2 },
      { place_id: 'place-p', block_id: 'made', how: 1 },
      { place_id: 'place-p', block_id: 'valued', how: 2 },
    ])
    expect(db.prepare('SELECT place_id, made, named, notes FROM place_pins').all()).toEqual([{ place_id: 'place-p', made: 2, named: 3, notes: 4 }])

    // The load's own whole count gives the same.
    const kept = db.prepare('SELECT place_id, block_id, how FROM place_notes ORDER BY block_id, place_id').all()
    fillPins(db)
    expect(db.prepare('SELECT place_id, block_id, how FROM place_notes ORDER BY block_id, place_id').all()).toEqual(kept)
  })
})

describe("v43, each list's counts, filled from the rows an index holds", () => {
  it('counts the rows, tasks and done of each list, the Trash apart', () => {
    takeOff(['list_rows_*'], ['list_rows'])
    putBlock('list-x', 'a list')
    putBlock('list-y', 'another list')
    putBlock('todo', 'a task', { task: 'todo' })
    putBlock('done', 'a done task', { task: 'done' })
    putBlock('plain', 'a plain row')
    putBlock('gone-task', 'a trashed done task', { task: 'done' })
    putBlock('gone-plain', 'a trashed row')
    putBlock('gone-todo', 'a trashed open task', { task: 'todo' })
    for (const [id, block, parent] of [
      ['p1', 'todo', 'list-x'],
      ['p2', 'done', 'list-x'],
      ['p3', 'plain', 'list-x'],
      ['p4', 'gone-task', 'list-x'],
      ['p5', 'gone-plain', 'list-x'],
      ['p8', 'gone-todo', 'list-x'],
      ['p6', 'plain', 'list-y'],
      ['p7', 'list-x', null],
    ] as const) {
      place(id, block, parent)
    }
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0), (?, 0), (?, 0)').run('gone-task', 'gone-plain', 'gone-todo')
    migrate(v43)

    const counts = () =>
      db
        .prepare("SELECT parent_id, rows, tasks, done, held, held_tasks, held_done FROM list_rows WHERE parent_id IN ('list-x', 'list-y') ORDER BY parent_id")
        .all()
    expect(counts()).toEqual([
      { parent_id: 'list-x', rows: 3, tasks: 2, done: 1, held: 3, held_tasks: 2, held_done: 1 },
      { parent_id: 'list-y', rows: 1, tasks: 0, done: 0, held: 0, held_tasks: 0, held_done: 0 },
    ])
    const kept = counts()
    fillListRows(db)
    expect(counts()).toEqual(kept)
  })
})

describe('v47, which fields name each node, filled from the rows an index holds', () => {
  it('counts a node’s values by the definition of the field holding them, a field with none as the empty one', () => {
    takeOff(['count_changes_value_fields_*'], ['value_fields'])
    db.exec('DROP INDEX idx_bpv_own_label')
    putBlock('holder', 'holds values')
    putBlock('node-a', 'a node')
    putBlock('node-b', 'another node')
    putBlock('def-1', 'a field')
    db.prepare("INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('def-1', 'free', 1, 0, 0)").run()
    field('f1', 'holder', 'one', 'def-1')
    field('f2', 'holder', 'two', null)
    value('v1', 'f1', 'node-a', 0)
    value('v2', 'f1', 'node-a', 1)
    value('v3', 'f2', 'node-a', 0)
    value('v4', 'f1', 'node-b', 2)
    value('v5', 'f1', null, 3)
    migrate(v47)

    const counts = () => db.prepare('SELECT node, definition, count FROM value_fields ORDER BY node, definition').all()
    expect(counts()).toEqual([
      { node: 'node-a', definition: '', count: 1 },
      { node: 'node-a', definition: 'def-1', count: 2 },
      { node: 'node-b', definition: 'def-1', count: 1 },
    ])
    const kept = counts()
    fillCounts(db)
    expect(counts()).toEqual(kept)
  })
})
