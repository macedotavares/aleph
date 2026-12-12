// A day emptied of its rows, which nothing links to or names, leaves the
// index as it leaves the files (backlog #1350): the writer leaves it out
// (`@aleph/org`'s `isEmptyCalendarSubtree`), and the next open drops it, so
// the Calendar's list shows it as a day never made, as a load of the files
// would. A day that gets a row again comes back with its date's id.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dayBlockId, monthBlockId, present } from '@aleph/shared'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock } from './services/block-edits.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import { listCalendarDays } from './services/calendar-blocks.js'
import { movePlacement } from './services/placement-edits.js'
import { trashBlock } from './services/trash.js'
import { deleteForGood, emptyTrash } from './services/trash-view.js'
import type { Ctx } from './services/context.js'
import { createWorkspaceSession } from './workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-20 Sun 09:00]\n:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note
${drawer('ab000000-0000-4000-a000-000000000001')}`

let root: string
let folder: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-empty-days-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const status = () => ({ path: join(folder, 'home.org'), dir: folder, status: 'ready' as const })

/** A session on the folder, `act` run in it, then closed: its save lands as the session's own does. */
function inSession<T>(act: (ctx: Ctx) => T, opts?: { rebuild: true }): T {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open(status(), opts)
  try {
    return act(present(s.getCtx()))
  } finally {
    s.close()
  }
}

const has = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const days = (ctx: Ctx): string[] => listCalendarDays(ctx.db).map((d) => d.iso)

/** Every file of the folder's calendar, together. */
function calendarText(): string {
  const dir = join(folder, 'calendar')
  return readdirSync(dir)
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n')
}

/** The placement of the one row on a day. */
function rowOn(ctx: Ctx, dayId: string): { placement: string; block: string } {
  const row = ctx.db.prepare('SELECT id AS placement, block_id AS block FROM placements WHERE parent_id = ?').get(dayId) as
    | { placement: string; block: string }
    | undefined
  return present(row, 'a row on the day')
}

const day = (d: number) => dayBlockId(2026, 9, d)

describe('a day emptied of its rows (#1350)', () => {
  it('leaves the index at the next open, as it left the files, and comes back with its date’s id', () => {
    // A row on each of four days at the end of September.
    inSession((ctx) => {
      for (const d of [25, 26, 27, 28]) createBlock(ctx, `Something on the ${d}th`, null, getOrCreateDate(ctx, 2026, 9, d).dayId, 'a0')
    })
    expect(calendarText()).toContain('2026-09-25 Friday')

    // A later session takes the rows away: the 25th's moved to Home, the
    // 26th's deleted for good, the 27th's sent to the Trash, where it stays.
    inSession((ctx) => {
      movePlacement(ctx, rowOn(ctx, day(25)).placement, HOME, 'zz')
      const gone = rowOn(ctx, day(26)).block
      trashBlock(ctx, gone)
      deleteForGood(ctx, [gone])
      trashBlock(ctx, rowOn(ctx, day(27)).block)
    })
    // The calendar's file leaves the three days out.
    for (const d of [25, 26, 27]) expect(calendarText()).not.toContain(`2026-09-${d} `)
    expect(calendarText()).toContain('2026-09-28 Monday')

    // The next open drops the 25th and the 26th, and the Calendar's list with
    // them. The 27th stays: the Trash's row names it as its place, and a load
    // makes it again for the row to go back to.
    const kept = inSession((ctx) => {
      expect(has(ctx, day(25))).toBe(false)
      expect(has(ctx, day(26))).toBe(false)
      expect(has(ctx, day(27))).toBe(true)
      expect(has(ctx, monthBlockId(2026, 9))).toBe(true)
      return days(ctx)
    })
    expect(kept.filter((iso) => iso.startsWith('2026-09'))).toEqual(['2026-09-27', '2026-09-28'])
    // What a load of the files builds: the same days.
    expect(inSession((ctx) => days(ctx), { rebuild: true })).toEqual(kept)

    // The Trash emptied: the 27th goes at the next open too.
    inSession((ctx) => {
      emptyTrash(ctx)
    })
    inSession((ctx) => {
      expect(has(ctx, day(27))).toBe(false)
    })

    // A row on the 26th again: the day is made with its date's id, and written.
    inSession((ctx) => {
      const { dayId } = getOrCreateDate(ctx, 2026, 9, 26)
      expect(dayId).toBe(day(26))
      createBlock(ctx, 'Back again', null, dayId, 'a0')
    })
    expect(calendarText()).toContain('2026-09-26 Saturday')
    inSession((ctx) => {
      expect(has(ctx, day(26))).toBe(true)
      expect(days(ctx)).toContain('2026-09-26')
      expect(days(ctx)).not.toContain('2026-09-25')
    })
  })
})
