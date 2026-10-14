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
import { getOrCreateToday, peekToday } from './blocks.js'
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
