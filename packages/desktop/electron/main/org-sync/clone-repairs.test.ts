// A row that is one link and nothing else becomes a clone at load
// (docs/plans/sole-link-wrappers-at-load.md, docs/plans/clones-pills-links.md,
// decision 1). Xavier's report, 2026-10-02: a pill followed by spaces looked
// like a clone and behaved as an empty row. The spaces are trimmed since
// 2026-10-04; a row like it that arrives from a file (an edit outside Aleph,
// an older build, a refused conversion whose reason has gone) still loaded
// as a block of its own, and only a save and a second load healed it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import type { Ctx } from '../services/context.js'
import { getChildren } from '../services/child-rows.js'
import { convertDayClonesToLinks } from './clone-repairs.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { corpusText } from './test-support.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-06 Tue 09:00]'
const HOME = '00000000-0000-0000-0000-000000000008'
const ANA = 'cr000000-0000-4000-a000-000000000001'
const WRAPPER = 'cr000000-0000-4000-a000-000000000002'
const NOTES = 'cr000000-0000-4000-a000-000000000003'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

/** Ana, with a row of her own, and under Notes a heading that is her link and a drawer. */
const source = (wrapper: string, extra = '') => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Ana
${drawer(ANA)}**** what Ana knows
*** Notes
${drawer(NOTES)}${wrapper}${extra}`

const WRAPPED = `**** [[id:${ANA}][Ana]]\n${drawer(WRAPPER)}`

function withCtx<T>(text: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-clone-repairs-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, text)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const under = (ctx: Ctx, parent: string) => getChildren(ctx, parent).map(c => c.block.id)
const exists = (ctx: Ctx, id: string) =>
  ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(id) === 1

describe('a row that is one link and nothing else, at load', () => {
  it('becomes a placement of the node, and the row goes', () => {
    withCtx(source(WRAPPED), ctx => {
      expect(under(ctx, NOTES)).toEqual([ANA])
      expect(exists(ctx, WRAPPER)).toBe(false)
      // Not in the trash: nobody deleted it.
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      // A clone made by a mention: a reference.
      const ref = ctx.db.prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(ANA, NOTES)
      expect(ref).toBe(1)
    })
  })

  it('is written as a placement line, and reads back the same', () => {
    const text = withCtx(source(WRAPPED), ctx => serializeWorkspace(ctx.db))
    expect(text).toContain(`[[ref:${ANA}][Ana]]\n`)
    expect(text).not.toContain(WRAPPER)
    expect(withCtx(text, ctx => serializeWorkspace(ctx.db))).toBe(text)
  })

  it('stays a row when its parent already holds the node', () => {
    withCtx(source(WRAPPED, `**** [[ref:${ANA}][Ana]]\n`), ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })

  it('stays a row with a note, a row under it, a tag, or other names', () => {
    for (const shape of [
      `**** [[id:${ANA}][Ana]]\n${drawer(WRAPPER)}a note\n`,
      `${WRAPPED}***** what she said\n`,
      `**** [[id:${ANA}][Ana]]  :person:\n${drawer(WRAPPER)}`,
      `**** [[id:${ANA}][Ana]]\n${drawer(WRAPPER, ':ALIASES: "A."\n')}`,
    ]) {
      withCtx(source(shape), ctx => {
        expect(exists(ctx, WRAPPER)).toBe(true)
      })
    }
  })

  it('stays a row when something links to it', () => {
    withCtx(source(WRAPPED, `**** see [[id:${WRAPPER}][this]]\n`), ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })

  it('stays a row when the node is inside it', () => {
    // A link to Notes from inside Notes: placed there, Notes would hold itself.
    const self = `**** [[id:${NOTES}][Notes]]\n${drawer(WRAPPER)}`
    withCtx(source(self), ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })

  it('leaves a row under an anchor other than Home', () => {
    const text = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Ana
${drawer(ANA)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${ANA}][Ana]]
${drawer(WRAPPER)}`
    withCtx(text, ctx => {
      expect(exists(ctx, WRAPPER)).toBe(true)
    })
  })
})

// A reload runs the day clones' repair over the blocks it touched (EA11). Its
// read goes from those blocks up to the Calendar (E56, EA15b part 4b): left
// to choose, SQLite walked the Calendar's every day and scanned the list of
// touched blocks once for each, 0.75 s for 5,000 blocks at 100,000.
describe('the day clones among the blocks a reload touched', () => {
  const CALENDAR = '00000000-0000-0000-0000-000000000003'
  // Three of the corpus's days, in the Calendar's order.
  const DAYS = ['06509364-478c-4427-9795-da0c30ef6206', '29eadfa1-ec88-4610-9699-8c163b7b22ce', 'b32008f4-e65b-4c3b-94c6-8807014a0a6d']

  const everyBlock = (ctx: Ctx) => ctx.db.prepare('SELECT id FROM blocks ORDER BY rowid').pluck().all() as string[]

  /** `ids` in an order of its own, the same at every run. */
  const shuffled = (ids: readonly string[]): string[] => {
    let seed = 5
    const next = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const out = [...ids]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[out[i], out[j]] = [present(out[j]), present(out[i])]
    }
    return out
  }

  it('are read from those blocks up', () => {
    withCtx(corpusText(), ctx => {
      const texts: string[] = []
      const prepare = ctx.db.prepare.bind(ctx.db)
      ctx.db.prepare = ((sql: string) => {
        texts.push(sql)
        return prepare(sql)
      }) as typeof ctx.db.prepare
      const among = everyBlock(ctx)
      convertDayClonesToLinks(ctx.db, among)
      const read = texts.filter(sql => sql.includes('json_each'))
      expect(read.length).toBe(1)
      const plan = (prepare(`EXPLAIN QUERY PLAN ${present(read[0])}`).all(JSON.stringify(among), CALENDAR) as Array<{ detail: string }>).map(row => row.detail)
      expect(plan[0]).toMatch(/^SCAN j\b/u)
      expect(plan.filter(detail => detail.includes('SEARCH y USING INDEX idx_placements_parent_position'))).toEqual([])
    })
  })

  it('become link rows in the order the walk down the Calendar makes them', () => {
    /** The three days placed under Home too, the last of the Calendar first; then the repair, and the rows it made, as made. */
    const made = (repair: (ctx: Ctx) => void) =>
      withCtx(corpusText(), ctx => {
        const days = ctx.db
          .prepare(
            `SELECT d.block_id FROM placements y JOIN placements m ON m.parent_id = y.block_id JOIN placements d ON d.parent_id = m.block_id
              WHERE y.parent_id = ? AND d.block_id IN (SELECT value FROM json_each(?)) ORDER BY y.position, m.position, d.position`,
          )
          .pluck()
          .all(CALENDAR, JSON.stringify(DAYS)) as string[]
        expect(days.length).toBe(3)
        const place = ctx.db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, 1)')
        ;[present(days[2]), present(days[0]), present(days[1])].forEach((day, i) => place.run(`cr100000-0000-4000-a000-00000000000${i}`, day, HOME, `zz${i}`, 1_790_000_000_000 + i * 60_000))
        const last = ctx.db.prepare('SELECT MAX(rowid) FROM blocks').pluck().get() as number
        repair(ctx)
        const rows = ctx.db
          .prepare(
            'SELECT b.content AS content, p.id AS place, p.parent_id AS parent, p.position AS position FROM blocks b JOIN placements p ON p.block_id = b.id WHERE b.rowid > ? ORDER BY b.rowid',
          )
          .all(last) as Array<{ content: string; place: string; parent: string; position: string }>
        return { days, rows }
      })
    const whole = made(ctx => { convertDayClonesToLinks(ctx.db) })
    let order: number[] = []
    const among = made(ctx => {
      const ids = shuffled(everyBlock(ctx))
      const days = DAYS.filter(day => ids.includes(day))
      order = days.map(day => ids.indexOf(day))
      convertDayClonesToLinks(ctx.db, ids)
    })
    // The list names the days in another order than the Calendar holds them.
    expect(order.length).toBe(3)
    expect(order).not.toEqual([...order].sort((x, y) => x - y))
    expect(whole.rows.length).toBe(3)
    // Each row is a day's link, in the Calendar's order.
    expect(whole.rows.map(row => /^\[\[id:([^\]]+)\]/u.exec(row.content)?.[1])).toEqual(whole.days)
    expect(among.rows).toEqual(whole.rows)
  })
})
