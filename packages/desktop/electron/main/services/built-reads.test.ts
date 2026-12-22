// A built row's reads carry its typed text (backlog #31, stage 4): `getBlock`,
// a node's children, a list of entries' rows and a save to the row each give
// `built`, so the row's editor holds the typed text and never saves the
// built text as typed. A row no tag builds carries none; one whose building
// stopped carries the tag that builds it again, for its menu (stage 5).

import { describe, expect, it } from 'vitest'
import type { BlockWithPlacement } from '@aleph/shared'
import { withIndex } from '../../../test-support/with-index.js'
import { giveFormula, KICKOFF, MEETING, ORG, PLAIN, STOPPED } from '../../../test-support/built-text-workspace.js'
import { getBlock } from './block-reads.js'
import { updateBlock } from './block-edits.js'
import { settleBuilds, stepBuilds } from './built-settle.js'
import { getChildren } from './child-rows.js'
import { completeRows } from './complete-rows.js'
import type { Ctx } from './context.js'

const HOME = '00000000-0000-0000-0000-000000000008'

/** The log built to its end: the rows it names, then each tag's steps. */
function buildAll(ctx: Ctx): void {
  settleBuilds(ctx.db)
  while (stepBuilds(ctx.db, Infinity).more) {
    // why: each step settles its share; the loop runs until none is left.
  }
}

describe('a built row’s reads carry its typed text', () => {
  it('in getBlock, a node’s children and a list of entries’ rows, with where it stands in the built text', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '="Meet: " & THIS & "!"')
      buildAll(ctx)
      const built = { tag: MEETING, typed: 'Kickoff', place: 'around', before: 'Meet: ', after: '!', error: null }
      expect(getBlock(ctx, KICKOFF)).toMatchObject({ content: 'Meet: Kickoff!', built })
      const rows = getChildren(ctx, HOME)
      expect(rows.find((r) => r.block.id === KICKOFF)?.block).toMatchObject({ content: 'Meet: Kickoff!', built })
      // The list's entries as a window holds them before they are completed: no built text yet.
      const unread: BlockWithPlacement[] = rows.map(({ block: { built: _built, ...block }, ...row }) => ({ ...row, block }))
      const listed = completeRows(ctx, unread)
      expect(listed.find((r) => r.block.id === KICKOFF)?.block.built).toEqual(built)
      for (const id of [PLAIN, STOPPED]) {
        expect(getBlock(ctx, id).built).toBeUndefined()
        expect(rows.find((r) => r.block.id === id)?.block.built).toBeUndefined()
      }
      expect(getBlock(ctx, STOPPED).buildStopped).toEqual({ tag: MEETING })
      expect(rows.find((r) => r.block.id === STOPPED)?.block.buildStopped).toEqual({ tag: MEETING })
      expect(getBlock(ctx, PLAIN).buildStopped).toBeUndefined()
    })
  })

  it('in a save to the row: the typed text written, the built text as it was until the build', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '="Meet: " & THIS')
      buildAll(ctx)
      const saved = updateBlock(ctx, KICKOFF, 'Kickoff call', null)
      expect(saved).toMatchObject({ content: 'Meet: Kickoff', built: { typed: 'Kickoff call' } })
      buildAll(ctx)
      expect(getBlock(ctx, KICKOFF)).toMatchObject({ content: 'Meet: Kickoff call', built: { typed: 'Kickoff call', before: 'Meet: ' } })
    })
  })

  it('with the reason its last build failed, which a build that gives text clears', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=1/LEN(THIS) & ""')
      buildAll(ctx)
      updateBlock(ctx, KICKOFF, '', null)
      buildAll(ctx)
      expect(getBlock(ctx, KICKOFF).built).toMatchObject({ typed: '', error: 'division-by-zero' })
      updateBlock(ctx, KICKOFF, 'Hi', null)
      buildAll(ctx)
      expect(getBlock(ctx, KICKOFF).built).toMatchObject({ typed: 'Hi', error: null })
    })
  })
})
