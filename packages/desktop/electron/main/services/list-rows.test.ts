// EA15b part 5b's kept list counts (docs/plans/ea15-the-budgets.md, E34):
// after each write of the writer's cases and of its random walk, `list_rows`
// equals a count of each list's rows from the tables; a load of the file
// the walk leaves fills the same; and the reads that take them
// (`countChildRows`, `batchChildFacts`) answer what a count answers.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, MENTION, PROJECT, SOURCE, STEP, TASK, WRITE, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { listRowsApart, listRowsCounted, listRowsKept } from '../../../test-support/list-rows.js'
import { throughLine, throughLineAt } from '../../../test-support/through-line.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { setTaskState } from './block-edits.js'
import type { Ctx } from './context.js'
import { listRows } from './list-rows.js'
import { countChildRows } from './child-rows.js'
import { batchChildFacts } from './row-facts.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'
import { schemaList, setBlockView } from './views.js'
import { present } from '@aleph/shared'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-list-rows-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function session(): Ctx {
  const writer = new OrgWriter(db)
  writer.install()
  writer.render()
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  return {
    db,
    requestOrgSync: () => {
      trashHeld.settle()
    },
  }
}

/** Each list's length and its row's facts, read as before part 5b: counted from the tables. */
function readsApart(ctx: Ctx, label: string): string {
  const out: string[] = []
  const parents = db.prepare('SELECT DISTINCT parent_id FROM placements WHERE parent_id IS NOT NULL').pluck().all() as string[]
  const facts = batchChildFacts(ctx, parents)
  for (const parent of parents) {
    for (const hideDone of [false, true]) {
      const counted = db
        .prepare(
          `SELECT COUNT(*) FROM placements p JOIN blocks b ON b.id = p.block_id
            WHERE p.parent_id = ? AND (p.block_id NOT IN (SELECT block_id FROM trash) OR ? IN (SELECT block_id FROM trash))
              AND (? = 0 OR b.task_state IS NULL OR b.task_state != 'done')`,
        )
        .pluck()
        .get(parent, parent, hideDone ? 1 : 0) as number
      const kept = countChildRows(ctx, parent, hideDone ? { hideDone: true } : {})
      if (kept !== counted) out.push(`${label}: ${parent}${hideDone ? ' (done hidden)' : ''} reads ${kept}, counts ${counted}`)
    }
    const row = db
      .prepare(
        `SELECT COUNT(*) AS children, SUM(CASE WHEN b.task_state IS NOT NULL THEN 1 ELSE 0 END) AS total, SUM(CASE WHEN b.task_state = 'done' THEN 1 ELSE 0 END) AS done
           FROM placements p JOIN blocks b ON b.id = p.block_id
           LEFT JOIN block_views v ON v.block_id = p.parent_id AND NOT ${schemaList('v.block_id')}
          WHERE p.parent_id = ? AND (b.id NOT IN (SELECT block_id FROM trash) OR p.parent_id IN (SELECT block_id FROM trash))
            AND NOT (ifnull(v.hide_done, 0) = 1 AND b.task_state IS 'done')`,
      )
      .get(parent) as { children: number; total: number | null; done: number | null }
    const want = row.children === 0 ? 'none' : `${row.children} ${row.done ?? 0}/${row.total ?? 0}`
    const got = facts.get(parent)
    const have = got === undefined ? 'none' : `${got.children} ${got.tasks.done}/${got.tasks.total}`
    if (want !== have) out.push(`${label}: ${parent}'s facts read ${have}, count ${want}`)
  }
  return out.join('\n')
}

const apart = (ctx: Ctx, label: string): string => [listRowsApart(db, label), readsApart(ctx, label)].filter((x) => x !== '').join('\n')

describe('the kept list counts', () => {
  it('a load fills', () => {
    expect(listRowsKept(db)).toEqual(listRowsCounted(db))
    expect(listRowsKept(db).length).toBeGreaterThan(0)
  })

  for (const [name, run] of SCENARIOS) {
    it(`follow the writes: ${name}`, () => {
      const ctx = session()
      run(ctx, (label) => {
        expect(apart(ctx, label)).toBe('')
      })
      expect(apart(ctx, 'at the end')).toBe('')
    })
  }

  it('follow a task ticked, hidden by a view, trashed with its parent, and restored', () => {
    const ctx = session()
    setTaskState(ctx, STEP, 'todo')
    expect(apart(ctx, 'a task')).toBe('')
    setTaskState(ctx, STEP, 'done')
    expect(apart(ctx, 'done')).toBe('')
    setBlockView(ctx, PROJECT, { sort: null, groupPropertyId: null, hideDone: true, showFields: null, showPath: false })
    expect(apart(ctx, 'done hidden')).toBe('')
    trashBlock(ctx, STEP)
    expect(apart(ctx, 'trashed')).toBe('')
    trashBlock(ctx, STEP)
    expect(apart(ctx, 'trashed again')).toBe('')
    trashBlock(ctx, PROJECT)
    expect(apart(ctx, 'its parent trashed')).toBe('')
    setTaskState(ctx, STEP, null)
    expect(apart(ctx, 'no task, in the Trash')).toBe('')
    restoreBlock(ctx, PROJECT)
    restoreBlock(ctx, STEP)
    expect(apart(ctx, 'restored')).toBe('')
    trashBlock(ctx, TASK)
    restoreBlock(ctx, TASK)
    expect(apart(ctx, 'a tag trashed and restored')).toBe('')
  })

  it('follow a block deleted with its rows, by the foreign key and without it', () => {
    const ctx = session()
    // A done task deleted from a list that keeps its other rows: a count its
    // state left behind would show there (the block's row goes before its
    // placements do, by the foreign key).
    setTaskState(ctx, WRITE, 'done')
    expect(listRows(db, [HOME]).get(HOME)?.done).toBe(1)
    db.prepare('DELETE FROM blocks WHERE id = ?').run(WRITE)
    expect(listRowsApart(db, 'deleted, its placements with it')).toBe('')
    expect(listRows(db, [HOME]).get(HOME)).toMatchObject({ tasks: 0, done: 0 })
    expect(present(listRows(db, [HOME]).get(HOME)).rows).toBeGreaterThan(0)
    // And one whose list empties, its own rows going with it.
    setTaskState(ctx, STEP, 'done')
    db.prepare('DELETE FROM blocks WHERE id = ?').run(STEP)
    expect(listRowsApart(db, 'deleted, its list left empty')).toBe('')
    expect(listRows(db, [PROJECT, STEP]).size).toBe(0)
    // With the foreign keys off, as a reload in slices runs: the block goes
    // and its placement stays, a row with no state, until it is deleted too.
    db.pragma('foreign_keys = OFF')
    db.prepare("UPDATE blocks SET task_state = 'done' WHERE id = ?").run(MENTION)
    expect(listRows(db, [HOME]).get(HOME)?.done).toBe(1)
    db.prepare('DELETE FROM blocks WHERE id = ?').run(MENTION)
    expect(listRowsApart(db, 'deleted, its placements left')).toBe('')
    db.prepare('DELETE FROM placements WHERE block_id = ?').run(MENTION)
    expect(listRowsApart(db, 'its placements deleted after')).toBe('')
    db.pragma('foreign_keys = ON')
    expect(apart(ctx, 'at the end')).toBe('')
  })

  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 400)
  it(`follow a random walk of ${STEPS} steps, and a load of its file fills the same`, async () => {
    const ctx = session()
    const random = seeded(0x5b5b)
    const { ops, at, pick } = walkOps(ctx, random)
    const live = () =>
      db
        .prepare("SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) AND id NOT LIKE '00000000-0000-0000-0000-%' ORDER BY rowid")
        .pluck()
        .all() as string[]
    const trashed = () => db.prepare('SELECT block_id FROM trash WHERE root_id IS NULL ORDER BY rowid').pluck().all() as string[]
    ops.push(
      () => {
        trashBlock(ctx, pick(live()))
      },
      () => {
        trashBlock(ctx, pick(live()))
      },
      () => restoreBlock(ctx, pick(trashed())),
      () => setTaskState(ctx, pick(live()), pick(['todo', 'done', null] as const)),
      () => setTaskState(ctx, pick(live()), pick(['todo', 'done', null] as const)),
      () => {
        setBlockView(ctx, pick(live()), random() < 0.5 ? null : { sort: null, groupPropertyId: null, hideDone: true, showFields: null, showPath: false })
      },
    )
    for (at.n = 0; at.n < STEPS; at.n++) {
      if (at.n % 100 === 0) await new Promise((resolve) => setImmediate(resolve))
      const write = () => {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
      }
      // One step in ten is a large write of three (EA15b part 3): in slices,
      // inside one transaction, the counts held at each slice, before its commit.
      const slices: string[] = []
      if (throughLineAt(at.n)) await throughLine(db, [write, write, write], () => void slices.push(listRowsApart(db, `step ${at.n}, a slice`)))
      else write()
      expect(slices.filter((x) => x !== '')).toEqual([])
      const diff = apart(ctx, `step ${at.n}`)
      if (diff !== '') expect(diff).toBe('')
    }
    expect(apart(ctx, 'at the end')).toBe('')

    const fresh = openDatabase(join(dir, 'fresh'))
    try {
      loadWorkspace(fresh, renderWorkspace(db).text)
      expect(listRowsKept(fresh)).toEqual(listRowsCounted(fresh))
    } finally {
      fresh.close()
    }
  }, 300_000)
})
