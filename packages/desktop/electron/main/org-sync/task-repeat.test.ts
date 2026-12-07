// DT3 (docs/plans/datetime.md): a tick on a repeating task does what Emacs
// does. The expected lines are Emacs's own: Org 9.8.7 in batch, `org-todo
// 'done` on each task, on Friday 9 October 2026 at 01:14.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { setTaskState } from '../services/block-edits.js'
import { getBlockProperties } from '../services/block-properties.js'
import type { Ctx } from '../services/context.js'
import { undoRepeat } from '../services/task-repeat.js'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { renderFolder, serializeWorkspace } from './sync.js'
import { writtenValues } from '../../../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-30 Wed 12:00]'
const WEEKLY = 'fd000000-0000-4000-a000-000000000001'
const CATCH_UP = 'fd000000-0000-4000-a000-000000000002'
const WATER = 'fd000000-0000-4000-a000-000000000003'
const MONTHLY = 'fd000000-0000-4000-a000-000000000004'
const HOURLY = 'fd000000-0000-4000-a000-000000000005'
const PLAIN = 'fd000000-0000-4000-a000-000000000006'
const HORA = 'fb000000-0000-4000-a000-000000000001'

const h = (lvl: number, title: string, id: string, planning = '', extra = '', note = '') =>
  `${'*'.repeat(lvl)} ${title}\n${planning}:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n${note}`

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'TODO Weekly review', WEEKLY, 'SCHEDULED: <2026-10-02 Fri 09:00 +1w> DEADLINE: <2026-10-03 Sat>\n',
    ':hora: <2026-10-02 Fri 10:00 +1w>\n', 'Body stamp <2026-10-02 Fri +1d> here.\n') +
  h(3, 'TODO Catch up', CATCH_UP, 'SCHEDULED: <2026-09-01 Tue ++1w>\n') +
  h(3, 'TODO Water plants', WATER, 'SCHEDULED: <2026-09-01 Tue 08:00-09:00 .+3d>\n') +
  h(3, 'TODO Monthly', MONTHLY, 'DEADLINE: <2026-01-31 Sat +1m -3d>\n') +
  h(3, 'TODO Hourly', HOURLY, 'SCHEDULED: <2026-10-09 Fri 00:30 ++2h>\n') +
  h(3, 'TODO Once', PLAIN, 'DEADLINE: <2026-10-03 Sat>\n') +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'hora', HORA, '', ':TYPE: date\n:MULTI: false\n')

function withDb<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-repeat-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    return fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A task's heading and the lines under it, to the next heading. */
function entry(text: string, title: string): string {
  const lines = text.split('\n')
  const at = lines.findIndex(l => l.endsWith(` ${title}`))
  const end = lines.findIndex((l, i) => i > at && l.startsWith('*'))
  return lines
    .slice(at, end === -1 ? undefined : end)
    .filter(l => !l.startsWith(':CREATED:') && !l.startsWith(':UPDATED:') && !l.startsWith(':ID:'))
    .join('\n')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 9, 1, 14))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a tick on a repeating task', () => {
  it('moves its stamps on, as Emacs does, and leaves it to do', () => {
    withDb(SOURCE, ctx => {
      const writer = new OrgWriter(ctx.db)
      writer.install()
      try {
        writer.render()
        for (const id of [WEEKLY, CATCH_UP, WATER, MONTHLY, HOURLY]) {
          expect(setTaskState(ctx, id, 'done').repeat).not.toBeNull()
          // Each file the save reached, as a full render writes it (EA12b).
          const full = renderFolder(ctx.db).files
          for (const [path, text] of writer.render().files) expect(text, `${id}: ${path}`).toBe(full.get(path) ?? null)
        }
      } finally {
        writer.uninstall()
      }
      const text = serializeWorkspace(ctx.db)
      const LAST = ':LAST_REPEAT: [2026-10-09 Fri 01:14]'
      expect(entry(text, 'Weekly review')).toBe(
        [
          '*** TODO Weekly review',
          'SCHEDULED: <2026-10-09 Fri 09:00 +1w> DEADLINE: <2026-10-03 Sat>',
          ':PROPERTIES:',
          LAST,
          ':END:',
          'Body stamp <2026-10-03 Sat +1d> here.',
        ].join('\n'),
      )
      // Its Date value is its node's heading, in its Properties outline after
      // the note (docs/plans/fields-as-rows.md), the stamp moved on too.
      expect(writtenValues(text, WEEKLY).map(v => [v.definition, v.title])).toEqual([[HORA, '<2026-10-09 Fri 10:00 +1w>']])
      expect(entry(text, 'Catch up')).toBe(['*** TODO Catch up', 'SCHEDULED: <2026-10-13 Tue ++1w>', ':PROPERTIES:', LAST, ':END:'].join('\n'))
      expect(entry(text, 'Water plants')).toContain('SCHEDULED: <2026-10-12 Mon 08:00-09:00 .+3d>')
      expect(entry(text, 'Monthly')).toContain('DEADLINE: <2026-03-03 Tue +1m -3d>')
      expect(entry(text, 'Hourly')).toContain('SCHEDULED: <2026-10-09 Fri 02:30 ++2h>')
      // The Date field keeps its value string.
      expect(present(present(getBlockProperties(ctx, WEEKLY).find(p => p.propertyId === HORA)).values[0]).value).toBe('2026-10-09T10:00')
      // `:LAST_REPEAT:` reads back as itself, never as a field.
      withDb(text, again => {
        expect(serializeWorkspace(again.db)).toBe(text)
        expect(getBlockProperties(again, CATCH_UP)).toEqual([])
      })
    })
  })

  it('is undone as one step: the stamps, the note, the value and the time', () => {
    withDb(SOURCE, ctx => {
      const before = serializeWorkspace(ctx.db)
      const change = setTaskState(ctx, WEEKLY, 'done')
      setTaskState(ctx, WEEKLY, 'todo')
      undoRepeat(ctx, present(change.repeat))
      const strip = (t: string) => t.split('\n').filter(l => !l.startsWith(':UPDATED:')).join('\n')
      expect(strip(serializeWorkspace(ctx.db))).toBe(strip(before))
    })
  })

  it('leaves a task with no repeater to be done as before', () => {
    withDb(SOURCE, ctx => {
      expect(setTaskState(ctx, PLAIN, 'done').repeat).toBeNull()
      expect(entry(serializeWorkspace(ctx.db), 'Once')).toContain('*** DONE Once\nCLOSED: [2026-10-09 Fri 01:14] DEADLINE: <2026-10-03 Sat>')
    })
  })
})
