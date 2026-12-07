// Tasks in search nodes (O8b, docs/plans/o8b-tasks-in-search.md): the Task
// criterion, and when a task was done, kept as Org's `CLOSED:` line.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type FilterNode } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { setTaskState } from './block-edits.js'
import type { Ctx } from './context.js'
import { executeSearchQuery } from './search.js'
import { withoutPropertyDrawers } from '../org-sync/test-support.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const SEARCH = 'ts000000-0000-4000-a000-000000000001'
const PROJECT = 'ts000000-0000-4000-a000-000000000002'
const DAY = 24 * 60 * 60 * 1000
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n')}*** Project
${drawer(PROJECT)}**** TODO Draft the brief
**** DONE Book the room
CLOSED: [2026-09-20 Sun 10:00]
**** Notes
*** TODO Water the plants
*** DONE Pay rent
`

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>, source = SOURCE): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-task-search-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return await fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const run = async (ctx: Ctx, filter: FilterNode) =>
  (await executeSearchQuery(ctx, SEARCH, { filter })).map(r => r.block.content).sort()

const task = (state: 'any' | 'todo' | 'done'): FilterNode => ({ kind: 'task', state })
const not = (child: FilterNode): FilterNode => ({ kind: 'not', child })
const idOf = (ctx: Ctx, content: string) =>
  ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string

describe('the Task criterion', () => {

  it('a result row carries its task state, so its checkbox paints with the row', () =>
    withCtx(async (ctx) => {
      const rows = await executeSearchQuery(ctx, SEARCH, { filter: task('any') })
      const byText = new Map(rows.map(r => [r.block.content, r.block.task ?? null]))
      expect(byText.get('Water the plants')).toBe('todo')
      expect(byText.get('Pay rent')).toBe('done')
      expect(byText.has('Project')).toBe(false)
    }))
  it('finds every task, the open ones, the done ones', async () => {
    await withCtx(async (ctx) => {
      expect(await run(ctx, task('any'))).toEqual(['Book the room', 'Draft the brief', 'Pay rent', 'Water the plants'])
      expect(await run(ctx, task('todo'))).toEqual(['Draft the brief', 'Water the plants'])
      expect(await run(ctx, task('done'))).toEqual(['Book the room', 'Pay rent'])
    })
  })

  it('with Not: plain rows, or everything not done', async () => {
    await withCtx(async (ctx) => {
      expect(await run(ctx, not(task('any')))).toEqual(['Notes', 'Project'])
      expect(await run(ctx, not(task('done')))).toEqual(['Draft the brief', 'Notes', 'Project', 'Water the plants'])
    })
  })

  it('narrows with the Node criterion: open tasks under Project', async () => {
    await withCtx(async (ctx) => {
      const filter: FilterNode = {
        kind: 'all',
        children: [task('todo'), { kind: 'relation', relation: 'descendant-of', target: PROJECT }],
      }
      expect(await run(ctx, filter)).toEqual(['Draft the brief'])
    })
  })
})

describe('when a task was done', () => {
  it('stamps the time on ticking, keeps it while done, clears it otherwise', async () => {
    await withCtx(async (ctx) => {
      const water = idOf(ctx, 'Water the plants')
      const closedAt = () =>
        ctx.db.prepare('SELECT closed_at FROM blocks WHERE id = ?').pluck().get(water) as number | null
      const before = Date.now()
      setTaskState(ctx, water, 'done')
      const stamped = closedAt()
      expect(stamped).not.toBeNull()
      expect(present(stamped)).toBeGreaterThanOrEqual(before)
      setTaskState(ctx, water, 'done')
      expect(closedAt()).toBe(stamped)
      setTaskState(ctx, water, 'todo')
      expect(closedAt()).toBeNull()
    })
  })

  it('writes it as a CLOSED line, and a reload reads it back', async () => {
    await withCtx(async (ctx) => {
      const text = serializeWorkspace(ctx.db)
      expect(withoutPropertyDrawers(text)).toContain('**** DONE Book the room\nCLOSED: [2026-09-20 Sun 10:00]\n**** Notes\n')
      // Pay rent was done before dates were kept: no line.
      expect(withoutPropertyDrawers(text)).toContain('*** DONE Pay rent\n')
      loadWorkspace(ctx.db, text)
      expect(serializeWorkspace(ctx.db)).toBe(text)
    })
  })

  it('drops a CLOSED line left on a task that is not done', async () => {
    const source = SOURCE.replace('*** TODO Water the plants\n', '*** TODO Water the plants\nCLOSED: [2026-09-20 Sun 10:00]\n')
    await withCtx(async (ctx) => {
      expect(withoutPropertyDrawers(serializeWorkspace(ctx.db))).toContain('*** TODO Water the plants\n*** DONE Pay rent\n')
    }, source)
  })

  it('"Done in the last 7 days" finds what was ticked this week; Not finds the rest', async () => {
    await withCtx(async (ctx) => {
      const room = idOf(ctx, 'Book the room')
      ctx.db.prepare('UPDATE blocks SET closed_at = ? WHERE id = ?').run(Date.now() - 30 * DAY, room)
      setTaskState(ctx, idOf(ctx, 'Water the plants'), 'done')
      const doneThisWeek: FilterNode = { kind: 'time', field: 'done', op: 'within', days: 7 }
      expect(await run(ctx, doneThisWeek)).toEqual(['Water the plants'])
      expect(await run(ctx, { kind: 'all', children: [task('any'), not(doneThisWeek)] })).toEqual([
        'Book the room',
        'Draft the brief',
        'Pay rent',
      ])
    })
  })
})
