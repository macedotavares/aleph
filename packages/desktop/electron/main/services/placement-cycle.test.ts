// A block placed inside its own subtree. A move and a mention refuse it; a
// clone dropped there (`createPlacement`) refuses it too. The file can still
// hold one, a placement line an edit outside Aleph wrote under the block's
// own descendant, and trashing a block on the cycle has to finish: the
// template cascade walked it for ever, until the process ran out of memory.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { createPlacement } from './placement-edits.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-10-05 Mon 12:00]'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROJECT = 'fd000000-0000-4000-a000-000000000001'
const STEP = 'fd000000-0000-4000-a000-000000000002'
const h = (lvl: number, title: string, id: string) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

function withCtx(source: string, fn: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-cycle-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const TREE = h(1, 'Root', '00000000-0000-0000-0000-000000000001') + h(2, 'Home', HOME) + h(3, 'Project', PROJECT) + h(4, 'A step', STEP)

describe('a block inside its own subtree', () => {
  it('a clone dropped into its own subtree is refused', () => {
    withCtx(TREE, ctx => {
      expect(() => createPlacement(ctx, PROJECT, STEP, 'zz')).toThrow(/inside itself/)
      expect(() => createPlacement(ctx, PROJECT, PROJECT, 'zz')).toThrow(/inside itself/)
    })
  })

  it('trashing a block on a cycle the file holds finishes', () => {
    withCtx(`${TREE}***** [[id:${PROJECT}][Project]]\n`, ctx => {
      const cycle = ctx.db
        .prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?')
        .pluck()
        .get(PROJECT, STEP)
      expect(cycle).toBe(1)
      trashBlock(ctx, STEP)
      trashBlock(ctx, PROJECT)
      const trashed = ctx.db.prepare('SELECT block_id FROM trash ORDER BY 1').pluck().all()
      expect(trashed).toEqual([PROJECT, STEP])
    })
  })
})
