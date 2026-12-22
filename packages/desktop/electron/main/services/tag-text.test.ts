// A tag's Text (docs/plans/built-text.md D1, stage 4): Formula writes the key
// and the tag's `=THIS` row, Typed keeps the row hidden, Formula again finds it;
// no row's text changes as Formula comes on a tag in use; and a load leaves a
// tag's formula row under the tag, where a heading typed there goes to its
// Template.

import { describe, expect, it } from 'vitest'
import { FORMULA_KIND, TEMPLATE_KIND, contentToPlainText } from '@aleph/shared'
import { withIndex } from '../../../test-support/with-index.js'
import {
  BEN,
  DAILY,
  giveFormula,
  KICKOFF,
  MEETING,
  ORG,
  OTHER,
  PEOPLE_READ,
  person,
  PLAIN,
  STANDUP,
  STOPPED,
} from '../../../test-support/built-text-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { firstFormulaChild } from './field-formula.js'
import { stepBuilds } from './built-settle.js'
import { listTagColors } from './tag-colors.js'
import { builtTextPreview, getTagTextBy, setRowBuilding, setTagTextBy } from './tag-text.js'
import type { Ctx } from './context.js'

const textOf = (ctx: Ctx, row: string) => contentToPlainText(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row) as string)
const childrenOf = (ctx: Ctx, parent: string) =>
  ctx.db
    .prepare('SELECT b.content, b.kind FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position')
    .all(parent) as Array<{ content: string; kind: string | null }>

/** Every step the log holds, run to its end. */
function stepAll(ctx: Ctx): void {
  while (stepBuilds(ctx.db, Infinity).more) {
    // why: each step settles its share; the loop runs until none is left.
  }
}

describe('a tag’s Text (D1)', () => {
  it('Formula writes the key and =THIS last under the tag, Typed keeps the row hidden, and Formula again finds it', () => {
    withIndex(ORG, (ctx) => {
      ctx.db.prepare('DELETE FROM tag_text_formulas WHERE tag_id = ?').run(STANDUP)
      expect(getTagTextBy(ctx, STANDUP)).toBe('typed')
      const made = setTagTextBy(ctx, STANDUP, 'formula')
      expect(made).toMatchObject({ block: { content: '=THIS', kind: FORMULA_KIND }, placement: { parentId: STANDUP } })
      expect(getTagTextBy(ctx, STANDUP)).toBe('formula')
      expect(firstFormulaChild(ctx.db, STANDUP)).toBe(made?.block.id)
      expect(childrenOf(ctx, STANDUP).at(-1)).toEqual({ content: '=THIS', kind: FORMULA_KIND })

      expect(setTagTextBy(ctx, STANDUP, 'typed')).toBeNull()
      expect(getTagTextBy(ctx, STANDUP)).toBe('typed')
      expect(firstFormulaChild(ctx.db, STANDUP)).toBe(made?.block.id)

      expect(setTagTextBy(ctx, STANDUP, 'formula')).toBeNull()
      expect(firstFormulaChild(ctx.db, STANDUP)).toBe(made?.block.id)
      expect(childrenOf(ctx, STANDUP).filter((c) => c.kind === FORMULA_KIND)).toHaveLength(1)
    })
  })

  it('writes nothing for the Text a tag already has, and refuses a value that is neither', () => {
    withIndex(ORG, (ctx) => {
      expect(getTagTextBy(ctx, MEETING)).toBe('formula')
      const before = ctx.db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(MEETING)
      // The file's tag has the key and no formula row: Formula again writes none.
      expect(setTagTextBy(ctx, MEETING, 'formula')).toBeNull()
      expect(firstFormulaChild(ctx.db, MEETING)).toBeNull()
      expect(ctx.db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(MEETING)).toBe(before)
      expect(() => setTagTextBy(ctx, MEETING, 'built' as never)).toThrow(/not a tag's Text/)
      expect(() => setTagTextBy(ctx, KICKOFF, 'formula')).toThrow(KICKOFF)
    })
  })

  it('changes no row’s text as Formula comes on a tag in use, and the change set names the tag’s settings', () => {
    withIndex(ORG, (ctx) => {
      const changes = new ChangeSets(ctx.db)
      changes.install()
      stepAll(ctx)
      changes.drain()
      ctx.db.prepare('DELETE FROM tag_text_formulas WHERE tag_id = ?').run(MEETING)
      stepAll(ctx)
      changes.drain()
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff')
      setTagTextBy(ctx, MEETING, 'formula')
      const set = changes.drain()
      expect(set?.globals).toContain('tag-settings')
      stepAll(ctx)
      expect(textOf(ctx, KICKOFF)).toBe('Kickoff')
      expect(textOf(ctx, OTHER)).toBe('Review')
      expect(ctx.db.prepare('SELECT typed FROM built_rows WHERE block_id = ?').pluck().get(KICKOFF)).toBe('Kickoff')
    })
  })

  it('reads with each tag’s colour whether a formula builds its rows’ text', () => {
    withIndex(ORG, (ctx) => {
      const byId = new Map(listTagColors(ctx).map((t) => [t.tagId, t]))
      expect(byId.get(MEETING)?.textFormula).toBe(true)
      setTagTextBy(ctx, MEETING, 'typed')
      expect(listTagColors(ctx).find((t) => t.tagId === MEETING)?.textFormula).toBeUndefined()
    })
  })
})

describe('a load and a tag’s formula row (D1)', () => {
  const FORMULA_ROW = 'b7000000-0000-4000-a000-000000000051'
  const LOOSE_ROW = 'b7000000-0000-4000-a000-000000000052'
  const formulaHeading = `**** =THIS\n:PROPERTIES:\n:ID: ${FORMULA_ROW}\n:CREATED: [2026-10-16 Fri 09:00]\n:KIND: formula\n:END:\n`
  const looseHeading = `**** Agenda\n:PROPERTIES:\n:ID: ${LOOSE_ROW}\n:CREATED: [2026-10-16 Fri 09:00]\n:END:\n`
  const withRows = ORG.replace('*** standup\n', `${formulaHeading}${looseHeading}*** standup\n`)

  it('leaves the formula row under the tag, and a heading typed there goes to the Template', () => {
    expect(withRows).not.toBe(ORG)
    withIndex(withRows, (ctx) => {
      expect(firstFormulaChild(ctx.db, MEETING)).toBe(FORMULA_ROW)
      const under = childrenOf(ctx, MEETING)
      expect(under.map((c) => c.kind)).toEqual(['fields', FORMULA_KIND, TEMPLATE_KIND])
      const template = ctx.db
        .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.kind = ?')
        .pluck()
        .get(MEETING, TEMPLATE_KIND) as string
      expect(childrenOf(ctx, template)).toEqual([{ content: 'Agenda', kind: null }])
    })
  })

  it('reads back the =THIS row Formula wrote, under the tag, from the file the writer wrote', () => {
    const written = withIndex(ORG, (ctx) => {
      const made = setTagTextBy(ctx, MEETING, 'typed') ?? setTagTextBy(ctx, MEETING, 'formula')
      return { text: serializeWorkspace(ctx.db), row: made?.block.id }
    })
    expect(written.row).toBeDefined()
    withIndex(written.text, (ctx) => {
      expect(getTagTextBy(ctx, MEETING)).toBe('formula')
      expect(firstFormulaChild(ctx.db, MEETING)).toBe(written.row)
      expect(childrenOf(ctx, MEETING).map((c) => c.kind)).toEqual(['fields', FORMULA_KIND])
    })
  })
})

describe('a row an edit outside Aleph stopped, built again (D6, case 4)', () => {
  const lineOf = (ctx: Ctx) => ctx.db.prepare('SELECT stopped, typed FROM built_rows WHERE block_id = ?').get(STOPPED) as { stopped: number; typed: string }

  it('builds from its kept typed text, writes the file without `:TEXT_BY: typed`, and its undo stops it with the text it had', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '="Meet: " & THIS')
      const changes = new ChangeSets(ctx.db)
      changes.install()
      stepAll(ctx)
      changes.drain()
      expect(textOf(ctx, STOPPED)).toBe('Moved by hand')
      expect(serializeWorkspace(ctx.db)).toContain(':TEXT_BY: typed')

      setRowBuilding(ctx, STOPPED, true, null)
      changes.drain()
      expect(lineOf(ctx)).toEqual({ stopped: 0, typed: 'Moved' })
      expect(textOf(ctx, STOPPED)).toBe('Meet: Moved')
      const file = serializeWorkspace(ctx.db)
      expect(file).toContain('*** Meet: Moved  :meeting:')
      expect(file).not.toContain(':TEXT_BY: typed')

      // The entry's undo: stopped again, the text the edit outside Aleph gave it back.
      setRowBuilding(ctx, STOPPED, false, 'Moved by hand')
      changes.drain()
      stepAll(ctx)
      expect(lineOf(ctx)).toEqual({ stopped: 1, typed: 'Moved' })
      expect(textOf(ctx, STOPPED)).toBe('Moved by hand')
      expect(serializeWorkspace(ctx.db)).toContain(':TEXT_BY: typed')
    })
  })

  it('refuses a row that isn’t stopped, or one no tag builds', () => {
    withIndex(ORG, (ctx) => {
      expect(() => {
        setRowBuilding(ctx, STOPPED, false, 'x')
      }).toThrow(/no row to stop/)
      expect(() => {
        setRowBuilding(ctx, KICKOFF, true, null)
      }).toThrow(/no row to build again/)
    })
  })
})

describe('what a tag’s text formula builds while it is edited (#1748)', () => {
  it('builds the newest row carrying the tag from the text in the editor, its properties read, and stores nothing', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=THIS')
      const row = firstFormulaChild(ctx.db, MEETING) ?? ''
      person(ctx, OTHER, BEN, 'Ben Ortiz')
      // Review is the newest of the tag's rows: its id was made last.
      expect(builtTextPreview(ctx, row, `=THIS & " with " & TEXTJOIN(", "; TRUE; ${PEOPLE_READ})`)).toEqual({ text: 'Review with Ben Ortiz', sample: true })
      expect(textOf(ctx, OTHER)).toBe('Review')
      expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row)).toBe('=THIS')
      // A row the steps haven't given its line yet, as just after Text · Formula, reads its own text as typed.
      ctx.db.prepare('DELETE FROM built_rows WHERE block_id = ?').run(OTHER)
      expect(builtTextPreview(ctx, row, '="Meet: " & THIS')).toEqual({ text: 'Meet: Review', sample: true })
    })
  })

  it('builds a stand-in for the typed text while no row has the tag, and gives the error a build gives', () => {
    withIndex(ORG, (ctx) => {
      ctx.db.prepare('DELETE FROM built_rows WHERE tag_id = ?').run(STANDUP)
      ctx.db.prepare('DELETE FROM block_tags WHERE block_id = ?').run(DAILY)
      giveFormula(ctx, '=THIS', STANDUP)
      const row = firstFormulaChild(ctx.db, STANDUP) ?? ''
      expect(builtTextPreview(ctx, row, '="Daily: " & THIS')).toEqual({ text: 'Daily: Typed text', sample: false })
      expect(builtTextPreview(ctx, row, '=THIS & (1/0)')).toEqual({ error: '#DIV/0!', why: 'division-by-zero' })
      expect(builtTextPreview(ctx, row, '=THIS & COUNTA(REFS(THIS))')).toEqual({ error: '#VALUE!', why: 'title', read: { kind: 'function', name: 'REFS' } })
    })
  })

  it('is null for any row but a tag’s first formula row, and refuses a text that is none', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=THIS')
      giveFormula(ctx, '="second"')
      const formulas = childrenOf(ctx, MEETING).filter((c) => c.kind === FORMULA_KIND)
      expect(formulas).toHaveLength(2)
      const second = ctx.db
        .prepare(`SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = '="second"'`)
        .pluck()
        .get(MEETING) as string
      expect(builtTextPreview(ctx, second, '="second"')).toBeNull()
      expect(builtTextPreview(ctx, PLAIN, '=THIS')).toBeNull()
      // The channel's edge, where any value can arrive.
      const fromTheWindow = builtTextPreview as (ctx: Ctx, row: string, content: unknown) => unknown
      expect(() => fromTheWindow(ctx, firstFormulaChild(ctx.db, MEETING) ?? '', null)).toThrow(/preview takes its text/)
    })
  })
})
