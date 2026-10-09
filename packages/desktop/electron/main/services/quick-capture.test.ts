// Quick capture (W2, docs/plans/tabs-and-windows.md): the row lands at the
// end of today's day node, today made if needed; a blank row goes when the
// window does, and a row with anything in it stays.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { addTag, getOrCreateToday, updateBlock } from './blocks.js'
import { getChildren } from './placements.js'
import { isBlockTrashed } from './trash.js'
import { endCapture, startCapture } from './quick-capture.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Something', 'qc000000-0000-4000-a000-000000000001') +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'idea', 'qc000000-0000-4000-a000-000000000002')

function withWorkspace(fn: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-quick-capture-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    fn({ db, requestOrgSync: () => {} } as Ctx)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('quick capture', () => {
  it("lands at the end of today's day node, today made if needed", () =>
    withWorkspace((ctx) => {
      const first = startCapture(ctx)
      expect(first.item.placement.parentId).toBe(first.dayId)
      expect(getOrCreateToday(ctx).dayId).toBe(first.dayId)
      updateBlock(ctx, first.item.block.id, 'first thought', null)
      const second = startCapture(ctx)
      updateBlock(ctx, second.item.block.id, 'second thought', null)
      const rows = getChildren(ctx, first.dayId).map((c) => c.block.content)
      expect(rows).toEqual(['first thought', 'second thought'])
      expect(serializeWorkspace(ctx.db)).toMatch(/first thought[\s\S]*second thought/)
    }))

  it('takes a blank row away when the window goes', () =>
    withWorkspace((ctx) => {
      const { item, dayId } = startCapture(ctx)
      expect(endCapture(ctx, item.block.id)).toBe(true)
      expect(isBlockTrashed(ctx, item.block.id)).toBe(true)
      expect(getChildren(ctx, dayId)).toHaveLength(0)
    }))

  it('keeps a row with text, or with only a tag', () =>
    withWorkspace((ctx) => {
      const typed = startCapture(ctx)
      updateBlock(ctx, typed.item.block.id, 'call Ana', null)
      expect(endCapture(ctx, typed.item.block.id)).toBe(false)
      const tagged = startCapture(ctx)
      addTag(ctx, tagged.item.block.id, 'idea')
      expect(endCapture(ctx, tagged.item.block.id)).toBe(false)
      expect(getChildren(ctx, typed.dayId)).toHaveLength(2)
    }))
})
