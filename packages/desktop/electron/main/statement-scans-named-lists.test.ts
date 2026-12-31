// U4, drift 5: every list on screen names where it shows in its read
// (`within`), and the main process decides its filter from the view it reads
// already and from what the keeper remembers of the lists above (#1828). So a
// list with no filter anywhere above it runs the same statements, named or bare. Kept
// apart from `statement-scans.test.ts`, which is at its length's limit.

import { describe, expect, it } from 'vitest'
import { countedAsync } from '../../test-support/counted.js'
import { withIndex } from '../../test-support/with-index.js'
import { HOME, PROJECT, SOURCE, STEP } from '../../test-support/writer-workspace.js'
import type { Ctx } from './services/context.js'
import { ListFilters } from './services/list-filter.js'
import { ListKeeper } from './services/list-kept.js'
import { readListWindows } from './services/list-window.js'

describe('a list that names itself in its read', () => {
  it('runs no statement more than one that names none, while it has no filter', () =>
    withIndex(SOURCE, async (ctx) => {
      const session: Ctx = { ...ctx, lists: new ListKeeper({ from: 0 }), filters: new ListFilters() }
      const count = async (named: boolean): Promise<number> => {
        const { runs } = await countedAsync(ctx.db, () =>
          readListWindows(
            session,
            [HOME, PROJECT, STEP].map((parentId) => ({ parentId, at: { index: 0 }, count: 50, ...(named ? { within: [[parentId]] } : {}) })),
          ),
        )
        return runs
      }
      // Once unmeasured, so both counts read a warm session.
      await count(false)
      const bare = await count(false)
      expect(bare).toBeGreaterThan(0)
      expect(await count(true)).toBe(bare)
    }))

  it('runs no statement more at a place three lists deep than one that names none, while no list above it filters (#1828)', () =>
    withIndex(SOURCE, async (ctx) => {
      const session: Ctx = { ...ctx, lists: new ListKeeper({ from: 0 }), filters: new ListFilters() }
      const places = [[HOME], [HOME, PROJECT], [HOME, PROJECT, STEP]]
      const count = async (named: boolean): Promise<number> => {
        const { runs } = await countedAsync(ctx.db, () =>
          readListWindows(
            session,
            places.map((place) => ({ parentId: place[place.length - 1] ?? null, at: { index: 0 }, count: 50, ...(named ? { within: [place] } : {}) })),
          ),
        )
        return runs
      }
      // Once each, unmeasured, so both counts read a warm session.
      await count(false)
      await count(true)
      const bare = await count(false)
      expect(bare).toBeGreaterThan(0)
      expect(await count(true)).toBe(bare)
    }))
})
