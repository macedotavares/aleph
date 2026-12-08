// Quick capture (W2, docs/plans/tabs-and-windows.md): the draft lands at the
// end of today's day node, today made if needed, with its text, tags, note
// and checkbox, in one write; a blank one lands nothing
// (docs/plans/capture-draft.md). A phone's capture lands at the end of its
// own day, made in date order if needed, with its id and time, and once
// (M2, docs/plans/m2-snapshot-and-captures.md).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { DAYS_BLOCK_ID, newCaptureDraft, present, type CaptureDraft } from '@aleph/shared'
import { getBlock } from './block-reads.js'
import { getOrCreateDate, getOrCreateToday, peekToday } from './calendar-dates.js'
import { getBlockTags } from './tag-blocks.js'
import { getChildren } from './child-rows.js'
import { fileCapture, type CaptureLanding } from './quick-capture.js'
import { trashBlock } from './trash.js'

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
    { withWorkspace((ctx) => {
      expect(peekToday(ctx)).toBeNull()
      const first = fileCapture(ctx, draft({ content: 'first thought' }))
      const { dayId } = getOrCreateToday(ctx)
      expect(first?.placement.parentId).toBe(dayId)
      fileCapture(ctx, draft({ content: 'second thought' }))
      expect(getChildren(ctx, dayId).map((c) => c.block.content)).toEqual(['first thought', 'second thought'])
      expect(serializeWorkspace(ctx.db)).toMatch(/first thought[\s\S]*second thought/)
    }) })

  it('lands with its tags, note and checkbox', () =>
    { withWorkspace((ctx) => {
      const row = present(fileCapture(ctx, draft({ content: 'call Ana', tags: ['idea'], note: 'about the trip', task: 'todo' })))
      const block = getBlock(ctx, row.block.id)
      expect(block.content).toBe('call Ana')
      expect(block.note).toBe('about the trip')
      expect(block.task).toBe('todo')
      expect(getBlockTags(ctx, row.block.id).map((t) => t.tag)).toEqual(['idea'])
    }) })

  it('lands a draft holding only a tag', () =>
    { withWorkspace((ctx) => {
      const row = fileCapture(ctx, draft({ tags: ['idea'] }))
      expect(row).not.toBeNull()
      expect(getBlockTags(ctx, present(row).block.id).map((t) => t.tag)).toEqual(['idea'])
    }) })

  it('lands nothing for a blank draft, and makes no day', () =>
    { withWorkspace((ctx) => {
      expect(fileCapture(ctx, draft({ content: '   ' }))).toBeNull()
      expect(peekToday(ctx)).toBeNull()
    }) })
})

const CAPTURED = 'qc000000-0000-4000-a000-0000000000c1'
/** 08:10 on Sunday 18 October 2026, on this clock. */
const AT = new Date(2026, 9, 18, 8, 10).getTime()
const landing = (patch: Partial<CaptureLanding> = {}): CaptureLanding => ({
  day: '2026-10-18',
  id: CAPTURED,
  createdAt: AT,
  ...patch,
})
const contents = (ctx: Ctx, parentId: string) => getChildren(ctx, parentId).map((c) => c.block.content)

describe('a phone’s capture', () => {
  it('lands at the end of its day, keeping its id and its time', () =>
    { withWorkspace((ctx) => {
      const { dayId } = getOrCreateDate(ctx, 2026, 10, 18)
      fileCapture(ctx, draft({ content: 'already there' }), landing({ id: 'qc000000-0000-4000-a000-0000000000c0' }))
      const row = present(fileCapture(ctx, draft({ content: 'on the train', task: 'todo' }), landing()))
      expect(row.block.id).toBe(CAPTURED)
      expect(row.placement.parentId).toBe(dayId)
      expect(contents(ctx, dayId)).toEqual(['already there', 'on the train'])
      expect(getBlock(ctx, CAPTURED).createdAt).toBe(AT)
      expect(getBlock(ctx, CAPTURED).task).toBe('todo')
      expect(serializeWorkspace(ctx.db)).toMatch(
        new RegExp(`\\* TODO on the train\n:PROPERTIES:\n:ID: ${CAPTURED}\n:CREATED: \\[2026-10-18 Sun 08:10\\]\n`),
      )
    }) })

  it('makes a missing day in date order, its month and year too', () =>
    { withWorkspace((ctx) => {
      fileCapture(ctx, draft({ content: 'Tuesday' }), landing({ day: '2026-10-20', id: 'qc000000-0000-4000-a000-0000000000d1' }))
      fileCapture(ctx, draft({ content: 'Sunday' }), landing({ day: '2026-10-18', id: 'qc000000-0000-4000-a000-0000000000d2' }))
      fileCapture(ctx, draft({ content: 'New Year’s Eve' }), landing({ day: '2025-12-31', id: 'qc000000-0000-4000-a000-0000000000d3' }))
      fileCapture(ctx, draft({ content: 'September' }), landing({ day: '2026-09-30', id: 'qc000000-0000-4000-a000-0000000000d4' }))
      const { dayId, monthId, yearId } = getOrCreateDate(ctx, 2026, 10, 18)
      expect(contents(ctx, DAYS_BLOCK_ID)).toEqual(['2025', '2026'])
      expect(contents(ctx, yearId)).toEqual(['2026-09 September', '2026-10 October'])
      expect(contents(ctx, monthId)).toEqual(['2026-10-18 Sunday', '2026-10-20 Tuesday'])
      expect(contents(ctx, dayId)).toEqual(['Sunday'])
    }) })

  it('lands once when filed twice, and never again once in the trash', () =>
    { withWorkspace((ctx) => {
      const { dayId } = getOrCreateDate(ctx, 2026, 10, 18)
      expect(fileCapture(ctx, draft({ content: 'once' }), landing())).not.toBeNull()
      expect(fileCapture(ctx, draft({ content: 'once' }), landing())).toBeNull()
      expect(contents(ctx, dayId)).toEqual(['once'])
      trashBlock(ctx, CAPTURED)
      expect(fileCapture(ctx, draft({ content: 'once' }), landing())).toBeNull()
      expect(contents(ctx, dayId)).toEqual([])
    }) })

  it('lands nothing for an id the trash holds after its rows have gone, as after a relaunch', () =>
    { withWorkspace((ctx) => {
      ctx.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(CAPTURED, AT)
      expect(fileCapture(ctx, draft({ content: 'once' }), landing())).toBeNull()
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(CAPTURED)).toBe(0)
    }) })

  it('names its tags in Org form, as typing one does, so the heading carries them', () =>
    { withWorkspace((ctx) => {
      const row = present(fileCapture(ctx, draft({ content: 'Lisbon', tags: ['Trip Ideas', 'idea', ' - '] }), landing()))
      expect(getBlockTags(ctx, row.block.id).map((t) => t.tag).sort()).toEqual(['idea', 'trip_ideas'])
      expect(serializeWorkspace(ctx.db)).toMatch(/\* Lisbon {2}:(idea:trip_ideas|trip_ideas:idea):\n/)
    }) })

  it('keeps a mention of a node the index lacks as written, and makes no node for it', () =>
    { withWorkspace((ctx) => {
      const missing = 'qc000000-0000-4000-a000-0000000000e1'
      const before = ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
      fileCapture(ctx, draft({ content: `Ask [[id:${missing}][Ana]] about it` }), landing())
      expect(getBlock(ctx, CAPTURED).content).toBe(`Ask [[id:${missing}][Ana]] about it`)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(missing)).toBe(0)
      // The row, and its day, month and year.
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBe(before + 4)
    }) })

  it('refuses a day that is no date, and writes nothing', () =>
    { withWorkspace((ctx) => {
      expect(() => fileCapture(ctx, draft({ content: 'nowhere' }), landing({ day: '2026-02-30' }))).toThrow(/not a day/)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(CAPTURED)).toBe(0)
    }) })
})
