// A workspace with tags whose formula builds their rows' text
// (docs/plans/built-text.md): a #meeting and a #standup tag, each with
// `:TEXT_BY: formula`, two people, two fields, a property set by a formula
// and one set by a variable, and rows each case starts from. Shared by the
// build's tests and the settle's.

import { formatOrgLink, FORMULA_KIND } from '@aleph/shared'
import { addPropertyValue } from '../electron/main/services/block-properties.js'
import type { Ctx } from '../electron/main/services/context.js'
import { writeDefinitionRow } from '../electron/main/services/definition-rows.js'
import { fieldRowId } from '../electron/main/services/tag-fields.js'

const STAMP = '[2026-10-16 Fri 09:00]'
const id = (n: number) => `b7000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const drawer = (of: string, extra = '') => `:PROPERTIES:\n:ID: ${of}\n:CREATED: ${STAMP}\n${extra}:END:\n`

export const MEETING = id(1)
export const STANDUP = id(2)
export const PEOPLE = id(11)
export const DAY = id(12)
export const TOTAL = id(13)
export const MADE = id(14)
export const ADA = id(21)
export const BEN = id(22)
export const KICKOFF = id(31)
export const OTHER = id(32)
export const DAILY = id(33)
export const STOPPED = id(34)
export const PLAIN = id(35)

const definition = (of: string, name: string, keys: string) => `*** ${name}\n${drawer(of, keys)}`

export const ORG = `* Root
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

export const own = (def: string, name: string) => `[@${formatOrgLink(def, name)}]`
export const PEOPLE_READ = own(PEOPLE, 'people')
export const DAY_READ = own(DAY, 'when')

/** The plan's example (D3): the typed text, the people, the date, each joined with its own separator, an empty part dropped. */
export const MEETING_FORMULA = `=TEXTJOIN(" — "; TRUE; THIS; TEXTJOIN(" · "; TRUE; TEXTJOIN(", "; TRUE; ${PEOPLE_READ}); TEXT(${DAY_READ}; "d mmm")))`

/** The tag's formula, as Text · Formula writes it (D1): a formula row, last under the tag. */
export function giveFormula(ctx: Ctx, formula: string, tag = MEETING): void {
  writeDefinitionRow(ctx, tag, formula, FORMULA_KIND)
}

export const person = (ctx: Ctx, holder: string, who: string, name: string) =>
  addPropertyValue(ctx, { id: fieldRowId(holder, PEOPLE), blockId: holder, propertyId: PEOPLE }, name, who)
export const dated = (ctx: Ctx, holder: string, stamp: string) =>
  addPropertyValue(ctx, { id: fieldRowId(holder, DAY), blockId: holder, propertyId: DAY }, stamp, null)
export const typed = (ctx: Ctx, row: string, text: string) => ctx.db.prepare('UPDATE built_rows SET typed = ? WHERE block_id = ?').run(text, row)
