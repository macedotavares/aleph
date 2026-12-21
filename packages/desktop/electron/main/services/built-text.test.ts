// A row's text built from its tag's formula (docs/plans/built-text.md, D2,
// D3, D9 and D11): the build and its world, read against an index a load
// filled. Nothing writes here: stage 3's settle stores what a build gives.

import { describe, expect, it } from 'vitest'
import { contentToPlainText, formatOrgLink, FORMULA_KIND } from '@aleph/shared'
import { withIndex } from '../../../test-support/with-index.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { builtContent, TextBuilds, type Build } from './built-text.js'
import { writeDefinitionRow } from './definition-rows.js'
import { fieldRowId } from './tag-fields.js'

const STAMP = '[2026-10-16 Fri 09:00]'
const id = (n: number) => `b7000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const drawer = (of: string, extra = '') => `:PROPERTIES:\n:ID: ${of}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const MEETING = id(1)
const STANDUP = id(2)
const PEOPLE = id(11)
const DAY = id(12)
const TOTAL = id(13)
const MADE = id(14)
const ADA = id(21)
const BEN = id(22)
const KICKOFF = id(31)
const OTHER = id(32)
const DAILY = id(33)
const STOPPED = id(34)
const PLAIN = id(35)

const definition = (of: string, name: string, keys: string) => `*** ${name}\n${drawer(of, keys)}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ada Brook
${drawer(ADA)}*** Ben Ortiz
${drawer(BEN)}*** Kickoff  :meeting:
${drawer(KICKOFF)}*** Review  :meeting:
${drawer(OTHER)}*** Daily *notes*  :standup:
${drawer(DAILY)}*** Moved by hand  :meeting:
${drawer(STOPPED, ':TEXT_BY: typed\n:TEXT: Moved\n')}*** A plain row
${drawer(PLAIN)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** meeting
${drawer(MEETING, ':TEXT_BY: formula\n')}**** Fields
${drawer(id(41), ':KIND: fields\n')}***** [[ref:${PEOPLE}][people]]
***** [[ref:${DAY}][when]]
*** standup
${drawer(STANDUP, ':TEXT_BY: formula\n')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}${definition(PEOPLE, 'people', ':TYPE: free\n:MULTI: true\n:VALUES: nodes\n')}${definition(
  DAY,
  'when',
  ':TYPE: date\n:MULTI: false\n',
)}${definition(TOTAL, 'total', ':TYPE: number\n:MULTI: false\n:SET_BY: formula\n')}${definition(MADE, 'made', ':TYPE: date\n:MULTI: false\n:SET_BY: created\n')}`

const own = (def: string, name: string) => `[@${formatOrgLink(def, name)}]`
const PEOPLE_READ = own(PEOPLE, 'people')
const DAY_READ = own(DAY, 'when')

/** The plan's example (D3): the typed text, the people, the date, each joined with its own separator, an empty part dropped. */
const MEETING_FORMULA = `=TEXTJOIN(" — "; TRUE; THIS; TEXTJOIN(" · "; TRUE; TEXTJOIN(", "; TRUE; ${PEOPLE_READ}); TEXT(${DAY_READ}; "d mmm")))`

/** The tag's formula, as Text · Formula writes it (D1): a formula row, last under the tag. */
function giveFormula(ctx: Ctx, formula: string, tag = MEETING): void {
  writeDefinitionRow(ctx, tag, formula, FORMULA_KIND)
}

const person = (ctx: Ctx, holder: string, who: string, name: string) =>
  addPropertyValue(ctx, { id: fieldRowId(holder, PEOPLE), blockId: holder, propertyId: PEOPLE }, name, who)
const dated = (ctx: Ctx, holder: string, stamp: string) => addPropertyValue(ctx, { id: fieldRowId(holder, DAY), blockId: holder, propertyId: DAY }, stamp, null)
const typed = (ctx: Ctx, row: string, text: string) => ctx.db.prepare('UPDATE built_rows SET typed = ? WHERE block_id = ?').run(text, row)

/** The row's build in a settle of its own. */
const built = (ctx: Ctx, row: string): Build | null => new TextBuilds(ctx.db).of(row)
const textOf = (build: Build | null) => (build === null || 'error' in build ? build : contentToPlainText(build.content))

describe('a row’s build (D2, D3)', () => {
  it('drops an empty part with its separator, for each row of the plan’s table', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, MEETING_FORMULA)
      expect(textOf(built(ctx, KICKOFF))).toBe('Kickoff')
      dated(ctx, KICKOFF, '<2026-10-16 Fri>')
      expect(textOf(built(ctx, KICKOFF))).toBe('Kickoff — 16 Oct')
      person(ctx, KICKOFF, ADA, 'Ada Brook')
      person(ctx, KICKOFF, BEN, 'Ben Ortiz')
      expect(textOf(built(ctx, KICKOFF))).toBe('Kickoff — Ada Brook, Ben Ortiz · 16 Oct')
      typed(ctx, KICKOFF, '')
      expect(textOf(built(ctx, KICKOFF))).toBe('Ada Brook, Ben Ortiz · 16 Oct')
      expect(textOf(built(ctx, OTHER))).toBe('Review')
      typed(ctx, OTHER, '')
      expect(built(ctx, OTHER)).toMatchObject({ content: '' })
    })
  })

  it('reads THIS as the typed text, plain: links by their labels, markup gone', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=THIS')
      typed(ctx, KICKOFF, `Meet ${formatOrgLink(ADA, 'Ada')} *now*`)
      expect(textOf(built(ctx, KICKOFF))).toBe('Meet Ada now')
      // A typed number reads as typed.
      giveFormula(ctx, '=THIS', STANDUP)
      typed(ctx, DAILY, '2026')
      expect(built(ctx, DAILY)).toMatchObject({ content: '2026' })
    })
  })

  it('builds nothing on a row no tag builds, or whose building stopped', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, MEETING_FORMULA)
      expect(built(ctx, PLAIN)).toBeNull()
      expect(built(ctx, STOPPED)).toBeNull()
      expect(built(ctx, ADA)).toBeNull()
    })
  })

  it('leaves a row as typed when its tag has no formula row', () => {
    withIndex(ORG, (ctx) => {
      expect(built(ctx, DAILY)).toEqual({ content: 'Daily *notes*', place: 'around', before: '', after: '' })
    })
  })

  it('gives an error and no text for a formula that fails or doesn’t parse', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=1/0')
      expect(built(ctx, KICKOFF)).toEqual({ error: '#DIV/0!', why: 'division-by-zero' })
      giveFormula(ctx, '=(', STANDUP)
      expect(built(ctx, DAILY)).toEqual({ error: '#ERROR!', why: 'parse' })
    })
  })
})

describe('what a text formula may read (D2)', () => {
  it('refuses a read beyond the row, before evaluating', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=THIS & PARENT')
      expect(built(ctx, KICKOFF)).toEqual({ error: '#VALUE!', why: 'title', read: { kind: 'word', word: 'PARENT' } })
    })
  })

  it('refuses a property set by a formula or by a variable, as it reads one', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, `=THIS & ${own(TOTAL, 'total')}`)
      expect(built(ctx, KICKOFF)).toEqual({ error: '#VALUE!', why: 'title', read: { kind: 'set-by', by: 'a formula' } })
      giveFormula(ctx, `=TEXT(${own(MADE, 'made')}; "d mmm")`, STANDUP)
      expect(built(ctx, DAILY)).toEqual({ error: '#VALUE!', why: 'title', read: { kind: 'set-by', by: '“Block created”' } })
    })
  })
})

describe('a named node that is built, and cycles (D9)', () => {
  const PEOPLE_FORMULA = `=TEXTJOIN(" — "; TRUE; THIS; TEXTJOIN(", "; TRUE; ${PEOPLE_READ}))`

  it('reads a named node a tag builds by what its build gives', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, PEOPLE_FORMULA)
      person(ctx, KICKOFF, OTHER, 'Review')
      person(ctx, OTHER, ADA, 'Ada Brook')
      ctx.db.prepare("UPDATE blocks SET content = 'not built yet' WHERE id = ?").run(OTHER)
      expect(textOf(built(ctx, KICKOFF))).toBe('Kickoff — Review — Ada Brook')
    })
  })

  it('shows #REF! on every row of a cycle, whichever row starts it', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, PEOPLE_FORMULA)
      person(ctx, KICKOFF, OTHER, 'Review')
      person(ctx, OTHER, KICKOFF, 'Kickoff')
      const cycle = { error: '#REF!', why: 'cycle' }
      for (const first of [KICKOFF, OTHER]) {
        const builds = new TextBuilds(ctx.db)
        expect(builds.of(first)).toEqual(cycle)
        expect(builds.of(first === KICKOFF ? OTHER : KICKOFF)).toEqual(cycle)
      }
    })
  })
})

describe('where the typed text stands (D11)', () => {
  it('is around: the built parts before and after it', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, MEETING_FORMULA)
      person(ctx, KICKOFF, ADA, 'Ada Brook')
      dated(ctx, KICKOFF, '<2026-10-16 Fri>')
      expect(built(ctx, KICKOFF)).toMatchObject({ place: 'around', before: '', after: ' — Ada Brook · 16 Oct' })
    })
  })

  it('is none when the formula doesn’t read it', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, `=TEXT(${DAY_READ}; "d mmm")`)
      dated(ctx, KICKOFF, '<2026-10-16 Fri>')
      expect(built(ctx, KICKOFF)).toMatchObject({ content: '16 Oct', place: 'none', before: '', after: '' })
    })
  })

  it('is alone when it appears twice, or the formula reads it another way', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, '=THIS & " / " & THIS')
      expect(built(ctx, KICKOFF)).toMatchObject({ content: 'Kickoff / Kickoff', place: 'alone' })
      giveFormula(ctx, '=IF(LEN(THIS) > 3; THIS; "short")', STANDUP)
      typed(ctx, DAILY, 'Daily')
      expect(built(ctx, DAILY)).toMatchObject({ content: 'Daily', place: 'alone' })
      typed(ctx, DAILY, 'Do')
      expect(built(ctx, DAILY)).toMatchObject({ content: 'short', place: 'alone' })
    })
  })

  it('is alone when the typed text is empty and the formula drops its separator', () => {
    withIndex(ORG, (ctx) => {
      giveFormula(ctx, MEETING_FORMULA)
      person(ctx, KICKOFF, ADA, 'Ada Brook')
      typed(ctx, KICKOFF, '')
      expect(built(ctx, KICKOFF)).toMatchObject({ content: 'Ada Brook', place: 'alone' })
    })
  })
})

describe('builtContent (D5)', () => {
  it('reads back as the text, on one line, with no link', () => {
    for (const text of ['a *b* c', '=x= and ~y~', 'Kickoff — Ada Brook · 16 Oct']) expect(contentToPlainText(builtContent(text))).toBe(text)
    expect(builtContent('one\ntwo')).toBe('one two')
    expect(builtContent(`see ${formatOrgLink(ADA, 'Ada')}`)).toBe(`see [\u2060[id:${ADA}][Ada]]`)
  })
})
