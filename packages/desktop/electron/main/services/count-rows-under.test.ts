// What the expansion guard weighs before a step of Cmd+Opt+→
// (docs/plans/expansion-guard.md): the rows opening some blocks shows, their
// children and their fields' values, the trash left out.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { countRowsUnder } from './child-rows.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-10-20 Tue 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `c0000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const STATUS = id(20)
const TODO = id(21)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Plain', id(1)) +
  h(4, 'one', id(2)) +
  h(4, 'two', id(3)) +
  h(5, 'deeper, not counted', id(4)) +
  h(3, 'Tagged  :task:', id(5), `:status: [[id:${TODO}][to do]]\n`) +
  h(4, 'its child', id(6)) +
  h(3, 'Leaf', id(7)) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'task', id(10)) +
  h(4, 'Fields', id(11), ':KIND: fields\n') +
  `***** [[ref:${STATUS}][status]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'status', STATUS, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', id(22), ':KIND: options\n') +
  h(5, 'to do', TODO) +
  h(2, 'Library', '00000000-0000-0000-0000-000000000002')

function withWorkspace(run: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-count-rows-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    run({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('countRowsUnder', () => {
  it("counts each block's children, a level down", () =>
    { withWorkspace((ctx) => {
      expect(countRowsUnder(ctx, [id(1)])).toBe(2)
      expect(countRowsUnder(ctx, [id(7)])).toBe(0)
      expect(countRowsUnder(ctx, [])).toBe(0)
    }) })

  it("counts a tagged row's field values beside its children", () =>
    { withWorkspace((ctx) => {
      expect(countRowsUnder(ctx, [id(5)])).toBe(2)
      expect(countRowsUnder(ctx, [id(1), id(5), id(7)])).toBe(4)
    }) })

  it('leaves out a trashed child', () =>
    { withWorkspace((ctx) => {
      trashBlock(ctx, id(2))
      expect(countRowsUnder(ctx, [id(1)])).toBe(1)
    }) })
})
