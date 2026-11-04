// Today is the day on the user's clock. It used to be the UTC date, so near
// midnight the Today button opened the day before or after the one its title
// named. Two moments, just after midnight and just before, catch that drift
// at any offset from UTC.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getOrCreateDate, getOrCreateToday, peekToday } from './blocks.js'
import { yearBlockId } from '@aleph/shared'
import { trashBlock } from './trash.js'
import type { Ctx } from './context.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-today-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const contentOf = (ctx: Ctx, id: string) =>
  ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)

afterEach(() => {
  vi.useRealTimers()
})

describe("today's node", () => {
  it.each([
    ['just after midnight', new Date(2026, 9, 7, 0, 30)],
    ['just before midnight', new Date(2026, 9, 7, 23, 30)],
  ])('is the local date %s', (_, at) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at)
    withCtx(ctx => {
      expect(peekToday(ctx)).toBeNull()
      const path = getOrCreateToday(ctx)
      expect(contentOf(ctx, path.yearId)).toBe('2026')
      expect(contentOf(ctx, path.monthId)).toBe('2026-10 October')
      expect(contentOf(ctx, path.dayId)).toBe('2026-10-07 Wednesday')
      expect(peekToday(ctx)).toEqual(path)
    })
  })
})

describe('a year by its date (EA12c)', () => {
  it('takes its id from its date', () => {
    withCtx(ctx => {
      expect(getOrCreateDate(ctx, 2027, 3, 14).yearId).toBe(yearBlockId(2027))
    })
  })

  it('comes back out of the trash for a new day, its months staying there', () => {
    withCtx(ctx => {
      const march = getOrCreateDate(ctx, 2027, 3, 14)
      trashBlock(ctx, march.yearId)
      const trashed = (id: string) => ctx.db.prepare('SELECT root_id FROM trash WHERE block_id = ?').get(id) as { root_id: string | null } | undefined
      expect(trashed(march.monthId)).toEqual({ root_id: march.yearId })

      const may = getOrCreateDate(ctx, 2027, 5, 2)
      expect(may.yearId).toBe(yearBlockId(2027))
      expect(trashed(may.yearId)).toBeUndefined()
      expect(trashed(march.monthId)).toEqual({ root_id: null })
      expect(trashed(march.dayId)).toEqual({ root_id: march.monthId })
      expect(trashed(may.monthId)).toBeUndefined()
      expect(peekToday(ctx)).toBeNull()
    })
  })
})
