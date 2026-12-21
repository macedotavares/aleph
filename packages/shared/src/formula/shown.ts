// A formula's result as the row shows it (FX2, docs/plans/fx2-formula-rows.md
// §2.7): a number grouped in threes by a narrow no-break space, in the
// workspace's decimal mark; an error as its token and its words; a list in
// words, its first items by name and the rest counted (FX6,
// docs/plans/fx6-nodes-and-lists.md D26).

import { formatDayLabel, MONTH_NAMES } from '../day-label.js'
import type { FormulaListValue, FormulaResult, KeptFormula } from '../types/formula.js'
import { formatNumber } from './numbers.js'
import type { DateValue } from './values.js'
import { type ErrorDetail, formulaErrorWords } from './words.js'

const GROUP = ' '

/** The longest an item's text is in a list's words; a longer one is cut there, with `…`. */
const ITEM_LENGTH = 24

/** What a result shows: its text, and for an error its token as the text and its words. */
export interface FormulaShown {
  readonly text: string
  readonly error?: { readonly code: string; readonly words: string }
}

/** A number in the workspace's mark, its whole part grouped in threes from four digits. */
export function groupedNumber(n: number, mark: '.' | ','): string {
  const text = formatNumber(n, mark)
  if (text.includes('E')) return text
  const m = /^(-?)(\d+)(.*)$/u.exec(text)
  if (m === null) return text
  const [, sign = '', whole = '', rest = ''] = m
  if (whole.length < 4) return text
  return `${sign}${whole.replace(/\B(?=(\d{3})+$)/gu, GROUP)}${rest}`
}

function dateShown(v: DateValue): string {
  const [y, m, d] = v.day.split('-').map(Number)
  const month = MONTH_NAMES[(m ?? 0) - 1]
  const day = month === undefined ? v.day : formatDayLabel(d ?? 0, month, y ?? 0)
  if (v.minutes === undefined) return day
  const hh = String(Math.floor(v.minutes / 60)).padStart(2, '0')
  const mm = String(v.minutes % 60).padStart(2, '0')
  return `${day} ${hh}:${mm}`
}

/** A list in words: up to three items by name; past three, two and how many more. An item shows as a result does, a node by its value. */
function listShown(list: FormulaListValue, options: { readonly decimalMark: '.' | ',' }): string {
  const item = (i: number): string => {
    const value = list.head[i]
    const chars = Array.from(value === undefined ? '' : formulaShown(value, options).text)
    return chars.length > ITEM_LENGTH ? `${chars.slice(0, ITEM_LENGTH).join('')}…` : chars.join('')
  }
  switch (list.length) {
    case 0:
      return 'None'
    case 1:
      return item(0)
    case 2:
      return `${item(0)} and ${item(1)}`
    case 3:
      return `${item(0)}, ${item(1)} and ${item(2)}`
    default:
      return `${item(0)}, ${item(1)} and ${groupedNumber(list.length - 2, options.decimalMark)} more`
  }
}

/** A result as a row shows it at rest. `detail` names what an error's words name. */
export function formulaShown(value: FormulaResult, options: { readonly decimalMark: '.' | ',' }, detail?: ErrorDetail): FormulaShown {
  switch (value.kind) {
    case 'list':
      return { text: listShown(value, options) }
    case 'number':
      return { text: groupedNumber(value.value, options.decimalMark) }
    case 'text':
      return { text: value.value }
    case 'boolean':
      return { text: value.value ? 'TRUE' : 'FALSE' }
    case 'date':
      return { text: dateShown(value) }
    case 'empty':
      return { text: '' }
    case 'error':
      // A read the parse can't see, which the keeper found (a property set by something, backlog #31), wins over the parse's.
      return {
        text: value.code,
        error: { code: value.code, words: formulaErrorWords(value, value.read === undefined ? detail : { ...detail, titleRead: value.read }) },
      }
  }
}

/** A kept result as a surface shows it in a line of text (FX4 2.16): as a row shows it at rest, an error by its token, `…` while it is worked out. */
export function keptShownText(kept: KeptFormula, options: { readonly decimalMark: '.' | ',' }): string {
  return 'pending' in kept ? '…' : formulaShown(kept.value, options).text
}
