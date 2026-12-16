// P1's guarantee (`kept-index.test.ts`) for a tag chosen for every day
// (backlog #59 and #1586, docs/plans/calendar-tags.md): the tag a level gives
// is no row of any file, and the copy of a Template row a day drew, made in
// one session and deleted in the next, is written as any row. The index kept
// across those sessions is the one a rebuild of the folder makes.

import { expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone, newBlockId, present } from '@aleph/shared'
import { markIndexDirty, readOrgFileRecords } from '../org-file-state.js'
import { openWorkspaceIndex, writeWorkspaceFiles } from '../open-workspace.js'
import { getOrCreateDate } from '../services/calendar-dates.js'
import { settleCalendarTags } from '../services/calendar-tags.js'
import type { Ctx } from '../services/context.js'
import { deleteRendering } from '../services/delete-rendering.js'
import { drawnTemplateOf } from '../services/drawn-template.js'
import { applyOutlineEdit } from '../services/outline-edit.js'
import { WorkspaceCopies } from '../workspace-files.js'
import { settingsFromIndex, writeSettingsToIndex } from '../workspace-settings.js'
import { loadWorkspace } from './load.js'
import { calendarIds, graphDiff, graphOf, writeFolderText } from './test-support.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const ENTRY = 'fa000000-0000-4000-a000-0000000000c1'
const CHECKLIST = 'fe000000-0000-4000-a000-0000000000c2'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// A tag, #entry, whose Template holds one row.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'entry', ENTRY) +
  h(4, 'Template', 'fe000000-0000-4000-a000-0000000000c3', ':KIND: template\n') +
  h(5, 'Checklist', CHECKLIST)

it('after a tag chosen for every day, a row its Template draws made its copy on one day, and the copy deleted', () => {
  const root = mkdtempSync(join(tmpdir(), 'aleph-kept-index-calendar-tags-'))
  const folder = join(root, 'w')
  const opts = {
    load: (db: Database, content: string, trash: string) => {
      loadWorkspace(db, content, { trash })
    },
    loadVersion: 'b',
    zone: hostTimeZone(),
  }
  const open = (dir: string) => {
    const opened = openWorkspaceIndex(dir, folder, opts)
    if (!opened.ok) throw opened.error
    return opened
  }
  /** A session on the kept index: `act`, then the files and the folder's copies as a save writes them. */
  const session = (act: (ctx: Ctx) => void) => {
    const db = open(join(root, 'kept')).db
    const copies = new WorkspaceCopies(db, folder)
    copies.install()
    act({
      db,
      requestOrgSync: () => {
        markIndexDirty(db)
      },
    })
    writeWorkspaceFiles(db, folder, join(root, 'kept'), 'b', Date.now(), readOrgFileRecords(db), false)
    copies.close()
    db.close()
  }
  const implied = (db: Database) => db.prepare('SELECT COUNT(*) FROM block_tags WHERE implied = 1').pluck().get()
  try {
    writeFolderText(folder, SOURCE)
    let copy = ''
    session((ctx) => {
      writeSettingsToIndex(ctx.db, { ...settingsFromIndex(ctx.db), calendarTags: { year: null, month: null, day: ENTRY } }, Date.now())
      settleCalendarTags(ctx.db)
      getOrCreateDate(ctx, 2026, 9, 12)
      const { dayId } = getOrCreateDate(ctx, 2026, 9, 13)
      const row = present(present(drawnTemplateOf(ctx, dayId)).rows.find((r) => r.sourceId === CHECKLIST)).row
      copy = crypto.randomUUID()
      const made = { blockId: newBlockId(Date.now()), placementId: copy, parentId: dayId, position: row.placement.position, at: Date.now() }
      applyOutlineEdit(ctx, { ops: [{ kind: 'drawn', nodeId: dayId, sourceId: CHECKLIST, ...made }] })
      expect(implied(ctx.db)).toBe(2)
    })
    session((ctx) => {
      deleteRendering(ctx, copy)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM block_template_declines').pluck().get()).toBe(1)
    })

    const kept = open(join(root, 'kept'))
    const rebuilt = open(join(root, 'rebuilt'))
    expect(kept.path).toBe('kept')
    expect(graphDiff(graphOf(kept.db), graphOf(rebuilt.db))).toBe('')
    expect(calendarIds(kept.db)).toEqual(calendarIds(rebuilt.db))
    // The day that keeps its decline carries the level's tag in each index. The day visited and left empty is in neither.
    expect([implied(kept.db), implied(rebuilt.db)]).toEqual([1, 1])
    expect(rebuilt.db.prepare('SELECT COUNT(*) FROM block_template_declines').pluck().get()).toBe(1)
    for (const db of [kept.db, rebuilt.db]) db.close()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
