// Quick capture (W2, docs/plans/tabs-and-windows.md): the draft lands at the
// end of today's day node, today made if needed, with its text, tags, note
// and checkbox, in one write; a blank one lands nothing
// (docs/plans/capture-draft.md).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { newCaptureDraft, type CaptureDraft } from '@aleph/shared'
import { getBlock, getBlockTags, getOrCreateToday, peekToday } from './blocks.js'
import { getChildren } from './placements.js'
import { fileCapture } from './quick-capture.js'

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

const draft = (patch: Partial<CaptureDraft>): CaptureDraft => ({ ...newCaptureDraft('draft', 0), ...patch })

describe('quick capture', () => {
  it("lands at the end of today's day node, today made if needed", () =>
    withWorkspace((ctx) => {
      expect(peekToday(ctx)).toBeNull()
      const first = fileCapture(ctx, draft({ content: 'first thought' }))
      const { dayId } = getOrCreateToday(ctx)
      expect(first?.placement.parentId).toBe(dayId)
      fileCapture(ctx, draft({ content: 'second thought' }))
      expect(getChildren(ctx, dayId).map((c) => c.block.content)).toEqual(['first thought', 'second thought'])
      expect(serializeWorkspace(ctx.db)).toMatch(/first thought[\s\S]*second thought/)
    }))

  it('lands with its tags, note and checkbox', () =>
    withWorkspace((ctx) => {
      const row = fileCapture(ctx, draft({ content: 'call Ana', tags: ['idea'], note: 'about the trip', task: 'todo' }))!
      const block = getBlock(ctx, row.block.id)
      expect(block.content).toBe('call Ana')
      expect(block.note).toBe('about the trip')
      expect(block.task).toBe('todo')
      expect(getBlockTags(ctx, row.block.id).map((t) => t.tag)).toEqual(['idea'])
    }))

  it('lands a draft holding only a tag', () =>
    withWorkspace((ctx) => {
      const row = fileCapture(ctx, draft({ tags: ['idea'] }))
      expect(row).not.toBeNull()
      expect(getBlockTags(ctx, row!.block.id).map((t) => t.tag)).toEqual(['idea'])
    }))

  it('lands nothing for a blank draft, and makes no day', () =>
    withWorkspace((ctx) => {
      expect(fileCapture(ctx, draft({ content: '   ' }))).toBeNull()
      expect(peekToday(ctx)).toBeNull()
    }))
})
