// Building after a write (docs/plans/built-text.md, D9, stage 3): each write
// the log names builds in the drain that follows it, a row starts and stops
// building with no text lost, and a whole tag's rows go by steps.

import { describe, expect, it } from 'vitest'
import { contentToPlainText } from '@aleph/shared'
import { headingHash } from '@aleph/org'
import { withIndex } from '../../../test-support/with-index.js'
import {
  ADA,
  BEN,
  DAILY,
  dated,
  giveFormula,
  KICKOFF,
  MEETING,
  MEETING_FORMULA,
  ORG,
  OTHER,
  PEOPLE,
  person,
  PLAIN,
  STANDUP,
  STOPPED,
} from '../../../test-support/built-text-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { addTag, addTagToBlocks, removeTag } from './tag-edits.js'
import { removePropertyValue } from './block-properties.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addValueBlock } from './value-blocks.js'
import { fieldRowId } from './tag-fields.js'
import { firstFormulaChild } from './field-formula.js'
import { buildsLeft, buildsOwed, buildsToStep, DRAIN_BUILDS, settleBuilds, stepBuilds } from './built-settle.js'
import type { Ctx } from './context.js'
import { applyStepOps, runTool } from './connection-tools.js'

const textOf = (ctx: Ctx, row: string) => contentToPlainText(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row) as string)
const lineOf = (ctx: Ctx, row: string) =>
  ctx.db.prepare('SELECT tag_id AS tag, typed, stopped, error FROM built_rows WHERE block_id = ?').get(row) as
    | { tag: string; typed: string; stopped: number; error: string | null }
    | undefined
const logged = (ctx: Ctx) => ctx.db.prepare('SELECT kind, id FROM builds_owed ORDER BY kind, id').all()

/** The tag's formula row's text edited, as typing in it does. */
const editFormula = (ctx: Ctx, formula: string) => updateBlock(ctx, firstFormulaChild(ctx.db, MEETING) ?? '', formula, null)

/** Every step the log holds, run to its end. */
function stepAll(ctx: Ctx): number {
  let settled = 0
  for (;;) {
    const step = stepBuilds(ctx.db, Infinity)
    settled += step.settled
    if (!step.more) return settled
  }
}

/** The index loaded, the change sets recording, the load's log stepped through, and the tag's formula given and stepped. */
function withMeetings<T>(formula: string, fn: (ctx: Ctx, changes: ChangeSets) => T): T {
  return withIndex(ORG, (ctx) => {
    const changes = new ChangeSets(ctx.db)
    changes.install()
    giveFormula(ctx, formula)
    stepAll(ctx)
    changes.drain()
    return fn(ctx, changes)
  })
}

describe('the log a load leaves (D6, D9)', () => {
  it('holds every tag with a formula, so its rows are built from what the files hold', () => {
    withIndex(ORG, (ctx) => {
      expect(logged(ctx)).toEqual([
        { kind: 't', id: MEETING },
        { kind: 't', id: STANDUP },
      ])
    })
  })

  it('builds a row from a :TEXT: set outside Aleph once its steps run', () => {
    const heading = 'Old heading'
    const text = ORG.replace(
      `*** Kickoff  :meeting:\n:PROPERTIES:\n`,
      `*** ${heading}  :meeting:\n:PROPERTIES:\n:TEXT: Set in Emacs\n:BUILT: ${headingHash(heading)}\n`,
    )
    withIndex(text, (ctx) => {
      giveFormula(ctx, '="Meet: " & THIS')
      expect(textOf(ctx, KICKOFF)).toBe(heading)
      stepAll(ctx)
      expect(textOf(ctx, KICKOFF)).toBe('Meet: Set in Emacs')
      expect(lineOf(ctx, KICKOFF)).toMatchObject({ typed: 'Set in Emacs', stopped: 0 })
      expect(buildsOwed(ctx.db)).toBe(false)
    })
  })
})

describe('a write builds its rows in the drain that follows it (D9)', () => {
  it('builds a row when a value of its properties is added, changed or taken', () => {
    withMeetings(MEETING_FORMULA, (ctx, changes) => {
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff')
      person(ctx, KICKOFF, ADA, 'Ada Brook')
      const body = changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Ada Brook')
      expect(body?.blocks).toContain(KICKOFF)
      const date = dated(ctx, KICKOFF, '<2026-10-16 Fri>')
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Ada Brook · 16 Oct')
      removePropertyValue(ctx, date.id)
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Ada Brook')
      expect(buildsOwed(ctx.db)).toBe(false)
    })
  })

  it('writes what is typed in a built row as its typed text, and builds it', () => {
    withMeetings(MEETING_FORMULA, (ctx, changes) => {
      dated(ctx, KICKOFF, '<2026-10-16 Fri>')
      changes.drain()
      // The typed text loses the spaces at its ends, which a drawer line can't keep (D5).
      updateBlock(ctx, KICKOFF, '  Kickoff call ', null)
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — 16 Oct')
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff call — 16 Oct')
      expect(lineOf(ctx, KICKOFF)?.typed).toBe('Kickoff call')
    })
  })

  it('builds the holders of a value typed in a cell when its text changes', () => {
    withMeetings(MEETING_FORMULA, (ctx, changes) => {
      const value = addValueBlock(ctx, { id: fieldRowId(KICKOFF, PEOPLE), blockId: KICKOFF, propertyId: PEOPLE }, 'Carla', 'node')
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Carla')
      updateBlock(ctx, value.refBlockId ?? '', 'Carla Dias', null)
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Carla Dias')
    })
  })

  it('logs nothing for a write on a row no tag builds', () => {
    withMeetings(MEETING_FORMULA, (ctx) => {
      updateBlock(ctx, PLAIN, 'Still plain', null)
      person(ctx, PLAIN, ADA, 'Ada Brook')
      addTag(ctx, PLAIN, 'unbuilt')
      expect(logged(ctx)).toEqual([])
    })
  })

  it('leaves `updated_at` as it was: a build is Aleph’s upkeep', () => {
    withMeetings(MEETING_FORMULA, (ctx, changes) => {
      const at = () => ctx.db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(OTHER)
      const before = at()
      editFormula(ctx, '="Review: " & THIS')
      stepAll(ctx)
      changes.drain()
      expect(textOf(ctx, OTHER)).toBe('Review: Review')
      expect(at()).toBe(before)
    })
  })

  it('keeps the row’s text and stores the error when its build fails', () => {
    withMeetings('=1/LEN(THIS) & ""', (ctx, changes) => {
      expect(textOf(ctx, KICKOFF)).toBe('0.142857142857143')
      updateBlock(ctx, KICKOFF, '', null)
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('0.142857142857143')
      expect(lineOf(ctx, KICKOFF)).toMatchObject({ typed: '', error: 'division-by-zero' })
      updateBlock(ctx, KICKOFF, 'Hi', null)
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('0.5')
      expect(lineOf(ctx, KICKOFF)?.error).toBeNull()
    })
  })
})

describe('starting and stopping (D9, answers 2 and 8)', () => {
  it('puts the typed text back when the tag goes, and builds again when it comes back', () => {
    withMeetings('="Meet: " & THIS', (ctx, changes) => {
      expect(textOf(ctx, KICKOFF)).toBe('Meet: Kickoff')
      removeTag(ctx, KICKOFF, 'meeting')
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff')
      expect(lineOf(ctx, KICKOFF)).toBeUndefined()
      addTag(ctx, KICKOFF, 'meeting')
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Meet: Kickoff')
      expect(lineOf(ctx, KICKOFF)).toMatchObject({ tag: MEETING, typed: 'Kickoff', stopped: 0 })
    })
  })

  it('keeps the text a row had when a tag starts building it', () => {
    withMeetings('="Meet: " & THIS', (ctx, changes) => {
      addTag(ctx, PLAIN, 'meeting')
      changes.drain()
      expect(textOf(ctx, PLAIN)).toBe('Meet: A plain row')
      expect(lineOf(ctx, PLAIN)?.typed).toBe('A plain row')
    })
  })

  it('leaves the text of a row an edit outside Aleph stopped when its tag goes', () => {
    withMeetings('="Meet: " & THIS', (ctx, changes) => {
      expect(textOf(ctx, STOPPED)).toBe('Moved by hand')
      removeTag(ctx, STOPPED, 'meeting')
      changes.drain()
      expect(textOf(ctx, STOPPED)).toBe('Moved by hand')
      expect(lineOf(ctx, STOPPED)).toBeUndefined()
    })
  })

  it('keeps the tag a row had first, and the other builds once that one goes (D8)', () => {
    withMeetings('="Meet: " & THIS', (ctx, changes) => {
      giveFormula(ctx, '="Daily: " & THIS', STANDUP)
      stepAll(ctx)
      changes.drain()
      expect(textOf(ctx, DAILY)).toBe('Daily: Daily notes')
      addTag(ctx, KICKOFF, 'standup')
      changes.drain()
      expect(lineOf(ctx, KICKOFF)?.tag).toBe(MEETING)
      expect(textOf(ctx, KICKOFF)).toBe('Meet: Kickoff')
      removeTag(ctx, KICKOFF, 'meeting')
      changes.drain()
      expect(lineOf(ctx, KICKOFF)?.tag).toBe(STANDUP)
      expect(textOf(ctx, KICKOFF)).toBe('Daily: Kickoff')
    })
  })
})

describe('the steps (D9)', () => {
  it('rebuilds a tag’s rows by steps when its formula is edited, none in the drain', () => {
    withMeetings('="Meet: " & THIS', (ctx, changes) => {
      editFormula(ctx, '="Call: " & THIS')
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Meet: Kickoff')
      expect(buildsToStep(ctx.db)).toBe(true)
      expect(buildsLeft(ctx.db)).toBe(3)
      stepAll(ctx)
      expect(textOf(ctx, KICKOFF)).toBe('Call: Kickoff')
      expect(textOf(ctx, OTHER)).toBe('Call: Review')
      expect(buildsOwed(ctx.db)).toBe(false)
    })
  })

  it(`builds ${String(DRAIN_BUILDS)} rows in a drain and leaves the rest to the steps`, () => {
    withMeetings('="Meet: " & THIS', (ctx) => {
      const rows = Array.from(
        { length: DRAIN_BUILDS + 5 },
        (_, n) => createBlock(ctx, `Row ${String(n)}`, null, null, `a${String(n).padStart(4, '0')}`).block.id,
      )
      addTagToBlocks(ctx, 'meeting', rows)
      expect(settleBuilds(ctx.db)).toBe(DRAIN_BUILDS)
      expect(buildsLeft(ctx.db)).toBe(5)
      const built = rows.filter((row) => textOf(ctx, row).startsWith('Meet: ')).length
      expect(built).toBe(DRAIN_BUILDS)
      expect(stepAll(ctx)).toBe(5)
      expect(rows.every((row) => textOf(ctx, row).startsWith('Meet: '))).toBe(true)
    })
  })

  it('stops after its time, and goes on at the next step', () => {
    withMeetings('="Meet: " & THIS', (ctx) => {
      editFormula(ctx, '="Call: " & THIS')
      const first = stepBuilds(ctx.db, 0)
      expect(first).toEqual({ settled: 1, more: true })
      expect(stepAll(ctx)).toBe(2)
    })
  })
})

describe('a renamed node’s built holders (D9, case 2)', () => {
  it('leaves them to the steps: typing a name rewrites no heading at each key', () => {
    withMeetings(MEETING_FORMULA, (ctx) => {
      person(ctx, KICKOFF, ADA, 'Ada Brook')
      settleBuilds(ctx.db)
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Ada Brook')
      updateBlock(ctx, ADA, 'Ada Lane', null)
      expect(logged(ctx)).toEqual([{ kind: 's', id: KICKOFF }])
      expect(settleBuilds(ctx.db)).toBe(0)
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Ada Brook')
      expect(stepBuilds(ctx.db, Infinity)).toEqual({ settled: 1, more: false })
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff — Ada Lane')
      expect(buildsOwed(ctx.db)).toBe(false)
    })
  })

  it('leaves no row whose building stopped, and no row the node isn’t a value of', () => {
    withMeetings(MEETING_FORMULA, (ctx) => {
      person(ctx, KICKOFF, ADA, 'Ada Brook')
      person(ctx, OTHER, BEN, 'Ben Ortiz')
      settleBuilds(ctx.db)
      ctx.db.prepare('UPDATE built_rows SET stopped = 1 WHERE block_id = ?').run(KICKOFF)
      updateBlock(ctx, ADA, 'Ada Lane', null)
      expect(logged(ctx)).toEqual([])
    })
  })
})

describe('a built row’s links (D9)', () => {
  const linksOf = (ctx: Ctx, row: string) =>
    ctx.db.prepare("SELECT target, sole FROM block_links WHERE source_kind = 'block' AND source_id = ? ORDER BY target").all(row)
  const typedLink = `[[id:${ADA}][Ada Brook]]`

  it('come from its typed text, none of them sole, and from its text again once building stops', () => {
    withMeetings('="Meet: " & THIS', (ctx) => {
      updateBlock(ctx, KICKOFF, `Kickoff with ${typedLink}`, null)
      settleBuilds(ctx.db)
      expect(textOf(ctx, KICKOFF)).toBe('Meet: Kickoff with Ada Brook')
      expect(linksOf(ctx, KICKOFF)).toEqual([{ target: ADA, sole: 0 }])
      // A typed text that is one link whole names its node, and stands in for none.
      updateBlock(ctx, KICKOFF, typedLink, null)
      settleBuilds(ctx.db)
      expect(linksOf(ctx, KICKOFF)).toEqual([{ target: ADA, sole: 0 }])
      // The tag taken off: the typed text is the row's text, and its link is sole again.
      removeTag(ctx, KICKOFF, 'meeting')
      settleBuilds(ctx.db)
      expect(lineOf(ctx, KICKOFF)).toBeUndefined()
      expect(linksOf(ctx, KICKOFF)).toEqual([{ target: ADA, sole: 1 }])
    })
  })

  it('come from the row’s text while an edit outside Aleph keeps it stopped', () => {
    withMeetings('="Meet: " & THIS', (ctx) => {
      updateBlock(ctx, KICKOFF, `Kickoff with ${typedLink}`, null)
      settleBuilds(ctx.db)
      ctx.db.prepare('UPDATE built_rows SET stopped = 1 WHERE block_id = ?').run(KICKOFF)
      expect(linksOf(ctx, KICKOFF)).toEqual([])
      ctx.db.prepare('UPDATE built_rows SET stopped = 0 WHERE block_id = ?').run(KICKOFF)
      expect(linksOf(ctx, KICKOFF)).toEqual([{ target: ADA, sole: 0 }])
    })
  })

  it('come from its typed text after a load of the files', () => {
    const text = ORG.replace(
      `*** Kickoff  :meeting:\n:PROPERTIES:\n`,
      `*** Meet: Kickoff with Ada Brook  :meeting:\n:PROPERTIES:\n:TEXT: Kickoff with ${typedLink}\n:BUILT: ${headingHash('Meet: Kickoff with Ada Brook')}\n`,
    )
    withIndex(text, (ctx) => {
      expect(lineOf(ctx, KICKOFF)?.typed).toBe(`Kickoff with ${typedLink}`)
      expect(linksOf(ctx, KICKOFF)).toEqual([{ target: ADA, sole: 0 }])
    })
  })
})

describe('a built row through a connection (D9, rule §11)', () => {
  it('reads with its text as built and its typed text, and an edit writes its typed text', async () => {
    await withMeetings('="Meet: " & THIS', async (ctx) => {
      const page = async () => JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id: KICKOFF })).text) as { text: string; typed?: string }
      expect(await page()).toMatchObject({ text: 'Meet: Kickoff', typed: 'Kickoff' })
      await runTool(ctx, 'Claude', 'edit_node', { id: KICKOFF, text: 'Kickoff with the team' })
      settleBuilds(ctx.db)
      expect(await page()).toMatchObject({ text: 'Meet: Kickoff with the team', typed: 'Kickoff with the team' })
      // A row no tag builds gives no typed text.
      expect(JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id: PLAIN })).text)).not.toHaveProperty('typed')
    })
  })

  it('keeps the links of its typed text when an app sends it back, and an edit’s undo gives the typed text it had (#2289)', async () => {
    await withMeetings('="Meet: " & THIS', async (ctx) => {
      const link = `[[id:${ADA}][Ada Brook]]`
      const typed = `Kickoff with ${link}`
      updateBlock(ctx, KICKOFF, typed, null)
      settleBuilds(ctx.db)
      const page = JSON.parse((await runTool(ctx, 'Claude', 'read_node', { id: KICKOFF })).text) as { text: string; typed: string }
      expect(page).toMatchObject({ text: 'Meet: Kickoff with Ada Brook', typed })
      // Either text sent back as it was read changes nothing.
      for (const text of [page.typed, page.text]) expect((await runTool(ctx, 'Claude', 'edit_node', { id: KICKOFF, text })).step).toBeUndefined()
      expect(lineOf(ctx, KICKOFF)?.typed).toBe(typed)
      const { step } = await runTool(ctx, 'Claude', 'edit_node', { id: KICKOFF, text: page.typed.replace('Kickoff', 'Review') })
      expect(lineOf(ctx, KICKOFF)?.typed).toBe(`Review with ${link}`)
      applyStepOps(ctx, step?.undo ?? [], null)
      expect(lineOf(ctx, KICKOFF)?.typed).toBe(typed)
    })
  })
})
