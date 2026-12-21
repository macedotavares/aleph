// What building costs (docs/plans/built-text.md, D9, stage 3; the plan's
// efficiency measures): a keystroke in a built row builds that row alone,
// whatever the number of rows its tag builds; a write on a row no tag builds
// asks the log once and logs nothing; and a load's part, the log's triggers
// rested and every tag with a formula logged, runs the same statements at any
// size. Statements are counted as the efficiency audit counts them
// (`test-support/counted.ts`).

import { describe, expect, it } from 'vitest'
import { withIndex } from '../../../test-support/with-index.js'
import { counted, flatBetween } from '../../../test-support/counted.js'
import { giveFormula, KICKOFF, MEETING_FORMULA, ORG, PLAIN } from '../../../test-support/built-text-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addTagToBlocks } from './tag-edits.js'
import { restBuildsOwedTriggers } from './built-rows.js'
import { stepBuilds } from './built-settle.js'
import type { Ctx } from './context.js'

/** The workspace with `rows` more rows the tag builds, each built, and the change sets recording. */
function withRows<T>(rows: number, fn: (ctx: Ctx, changes: ChangeSets) => T): T {
  return withIndex(ORG, (ctx) => {
    const changes = new ChangeSets(ctx.db)
    changes.install()
    giveFormula(ctx, MEETING_FORMULA)
    const made = Array.from({ length: rows }, (_, n) => createBlock(ctx, `Row ${String(n)}`, null, null, `a${String(n).padStart(6, '0')}`).block.id)
    addTagToBlocks(ctx, 'meeting', made)
    changes.drain()
    while (stepBuilds(ctx.db, Infinity).more);
    changes.drain()
    return fn(ctx, changes)
  })
}

/** A keystroke in `row` and the drain after it, as a window's call makes them: the text alternates so each one writes. */
function keystroke(ctx: Ctx, changes: ChangeSets, row: string): () => void {
  let n = 0
  return () => {
    updateBlock(ctx, row, `Kickoff ${String(++n % 2)}`, null)
    changes.drain()
  }
}

const logStatements = (sources: string[]) => sources.filter((sql) => sql.includes('builds_owed'))

describe('what building costs (D9)', () => {
  it('builds the row a keystroke is in alone, as fast with 5,000 rows on the tag as with none', () => {
    withRows(0, (small, smallChanges) => {
      withRows(5_000, (large, largeChanges) => {
        const { flat, message } = flatBetween(keystroke(small, smallChanges, KICKOFF), keystroke(large, largeChanges, KICKOFF))
        expect(flat, message).toBe(true)
      })
    })
  })

  it('asks the log once for a write on a row no tag builds, and logs nothing', () => {
    withRows(10, (ctx, changes) => {
      let n = 0
      const { sources } = counted(ctx.db, () => {
        updateBlock(ctx, PLAIN, `A plain row ${String(++n)}`, null)
        changes.drain()
      })
      expect(logStatements(sources)).toHaveLength(1)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM builds_owed').pluck().get()).toBe(0)
    })
  })

  it('runs the load’s part in the same statements with 5,000 rows on the tag as with none', () => {
    withRows(0, (small) => {
      withRows(5_000, (large) => {
        const pass = (ctx: Ctx) => () => {
          restBuildsOwedTriggers(ctx.db)()
        }
        const { flat, message } = flatBetween(pass(small), pass(large))
        expect(flat, message).toBe(true)
      })
    })
  })
})
