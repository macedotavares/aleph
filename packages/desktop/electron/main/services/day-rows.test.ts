// How full each calendar day is, kept (TASKS.md, Calendar & dates, your
// answers of 2026-11-13; migration v27): after each write of a walk, the
// kept counts equal a count of the whole calendar, every level down, each
// block once, the trash counting for nothing; the busiest day is the
// counts' top; and a load counts every day as it ends, leaving none to count
// at the first read (E35).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAYS_BLOCK_ID, dayHeading, monthHeading } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { createBlock } from './blocks.js'
import { movePlacement } from './placements.js'
import { restoreBlock, trashBlock } from './trash.js'
import { getDayRows, settleDayRows } from './day-rows.js'

const STAMP = '[2026-11-01 Sun 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const DAY = (d: number) => `dr000000-0000-4000-a000-0000000000${String(d).padStart(2, '0')}`

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** A home row\n${drawer('dr000000-0000-4000-a000-0000000000f1')}` +
  `** Calendar\n${drawer(DAYS_BLOCK_ID)}` +
  `*** 2026\n${drawer('dr000000-0000-4000-a000-0000000000a1')}` +
  `**** ${monthHeading(2026, 11)}\n${drawer('dr000000-0000-4000-a000-0000000000b1')}` +
  [1, 2, 3, 4].map((d) => `***** ${dayHeading(2026, 11, d)}\n${drawer(DAY(d))}`).join('') +
  `****** A row on the fourth\n${drawer('dr000000-0000-4000-a000-0000000000c1')}` +
  `******* Under it\n${drawer('dr000000-0000-4000-a000-0000000000c2')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-day-rows-'))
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

/** Every day's rows, counted whole: what the kept counts must equal. */
function counted(ctx: Ctx): Record<string, number> {
  const out: Record<string, number> = {}
  const trashed = new Set(ctx.db.prepare('SELECT block_id FROM trash').pluck().all() as string[])
  const children = ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck()
  for (let d = 1; d <= 4; d++) {
    if (trashed.has(DAY(d))) continue
    const seen = new Set<string>()
    const walk = (id: string, depth: number) => {
      if (depth > 64) return
      for (const child of children.all(id) as string[]) {
        if (trashed.has(child)) continue
        seen.add(child)
        walk(child, depth + 1)
      }
    }
    walk(DAY(d), 1)
    if (seen.size > 0) out[DAY(d)] = seen.size
  }
  return out
}

function kept(ctx: Ctx): Record<string, number> {
  settleDayRows(ctx.db)
  const rows = ctx.db.prepare('SELECT day_id, rows FROM day_rows').all() as Array<{ day_id: string; rows: number }>
  return Object.fromEntries(rows.map((r) => [r.day_id, r.rows]))
}

function rng(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x7fffffff
  }
}

describe('each day’s rows, kept', () => {
  it('counts every row under a day once a load is read, and the month’s days and the busiest day', () => {
    withCtx((ctx) => {
      // The load counted them: no whole count is left for the first read
      // (E35), only the anchors seeded after it, under Root, which no day is.
      expect(ctx.db.prepare('SELECT id FROM day_rows_pending').pluck().all()).not.toContain('*')
      expect(ctx.db.prepare('SELECT day_id, rows FROM day_rows').all()).toEqual([{ day_id: DAY(4), rows: 2 }])
      expect(kept(ctx)).toEqual({ [DAY(4)]: 2 })
      expect(getDayRows(ctx, 2026, 11)).toEqual({ days: [[4, 2]], busiest: 2 })
      expect(getDayRows(ctx, 2026, 10)).toEqual({ days: [], busiest: 2 })
    })
  })

  it('follows each write of a walk: rows made, moved between days and out of them, trashed and restored', () => {
    withCtx((ctx) => {
      const random = rng(7)
      const made: string[] = ['dr000000-0000-4000-a000-0000000000c1', 'dr000000-0000-4000-a000-0000000000c2']
      const trashed: string[] = []
      const parents = () => [...[1, 2, 3, 4].map(DAY), ...made, 'dr000000-0000-4000-a000-0000000000f1']
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!
      for (let step = 0; step < 120; step++) {
        const roll = random()
        if (roll < 0.4) {
          const block = createBlock(ctx, `row ${step}`, null, pick(parents()), `a${step}`)
          made.push(block.block.id)
        } else if (roll < 0.65 && made.length > 0) {
          const id = pick(made)
          const placement = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? LIMIT 1').pluck().get(id) as string | undefined
          const to = pick(parents())
          if (placement !== undefined && to !== id) {
            try {
              movePlacement(ctx, placement, to, `z${step}`)
            } catch {
              // A move into its own rows is refused: the walk goes on.
            }
          }
        } else if (roll < 0.85 && made.length > 0) {
          const id = pick(made)
          if (!trashed.includes(id)) {
            trashBlock(ctx, id)
            trashed.push(id)
          }
        } else if (trashed.length > 0) {
          const id = trashed.splice(Math.floor(random() * trashed.length), 1)[0]!
          restoreBlock(ctx, id)
        }
        const want = counted(ctx)
        expect(kept(ctx), `step ${step}`).toEqual(want)
        const top = Math.max(0, ...Object.values(want))
        expect(getDayRows(ctx, 2026, 11).busiest).toBe(top)
      }
    })
  })

  it('counts nothing for a day in the trash, and its rows again once it is back', () => {
    withCtx((ctx) => {
      expect(kept(ctx)).toEqual({ [DAY(4)]: 2 })
      trashBlock(ctx, DAY(4))
      expect(kept(ctx)).toEqual({})
      restoreBlock(ctx, DAY(4))
      expect(kept(ctx)).toEqual({ [DAY(4)]: 2 })
    })
  })
})
