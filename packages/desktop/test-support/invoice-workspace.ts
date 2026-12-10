// An invented workspace of invoices, the one FX4's tests of formulas in
// properties read (docs/plans/fx4-formulas-in-fields.md): Price and Qty
// (Number), Total set by the formula `[@Price]*[@Qty]`, Note (Free), Made
// (Date, set by Created); #invoice binding them, #bill extending it;
// Invoices holding two invoices, the first with a Note `=[@Price]*2`, a loose
// node holding a Price of its own, a search node for what is under Invoices,
// and formulas reading them: across Invoices, #invoice, #bill and the search
// node's results, and on single nodes.

import { formatOrgLink } from '@aleph/shared'
import { storedFormula } from './writer-workspace.js'

export const id = (n: number) => `01b2f600-0000-7a00-a000-${n.toString(16).padStart(12, '0')}`
export const ROOT = '00000000-0000-0000-0000-000000000001'
export const HOME = '00000000-0000-0000-0000-000000000008'
export const PRICE = id(1)
export const QTY = id(2)
export const TOTAL = id(3)
export const TOTAL_FORMULA = id(4)
export const NOTE = id(5)
const MADE = id(6)
export const INVOICE = id(7)
export const BILL = id(8)
export const LIST = id(10)
export const INV1 = id(11)
export const INV2 = id(12)
export const LOOSE = id(13)
export const NOTE1 = id(14)
export const ONE = id(20)
export const SUM = id(21)
export const PRICES = id(22)
export const WHEN = id(23)
export const TAGSUM = id(24)
const RESULTS = id(25)
export const RESSUM = id(26)
export const COUNTED = id(27)

const STAMP = '[2026-11-24 Tue 10:00]'
const head = (lvl: number, title: string, at: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${at}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const props = (lvl: number) => `${'*'.repeat(lvl)} Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n`
export const link = (at: string, label: string) => formatOrgLink(at, label)
/** A value line under a property heading: the property's link, then its value's heading. */
const value = (lvl: number, def: string, name: string, text: string, at: string, extra = '') =>
  `${'*'.repeat(lvl)} ${link(def, name)}\n${head(lvl + 1, text, at, extra)}`
export const formula = (typed: string) => storedFormula(typed)
export const P = `[@${link(PRICE, 'Price')}]`
export const Q = `[@${link(QTY, 'Qty')}]`

/**
 * Price and Qty (Number), Total set by a formula `[@Price]*[@Qty]`, Note
 * (Free), Made (Date, set by Created); #invoice binding them, #bill extending
 * it; Invoices holding two invoices, the first with a Note `=[@Price]*2`, a
 * loose node holding a Price of its own, a search node for what is under
 * Invoices, and formulas reading them: across Invoices, #invoice, #bill and
 * the search node's results, and on single nodes.
 */
export const INVOICES =
  head(1, 'Root', ROOT) +
  head(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  head(2, 'Home', HOME) +
  head(3, 'Invoices', LIST) +
  head(4, 'Invoice 1  :invoice:', INV1) +
  props(5) +
  value(6, PRICE, 'Price', '12', id(30)) +
  value(6, QTY, 'Qty', '3', id(31)) +
  value(6, NOTE, 'Note', formula(`=${P}*2`), NOTE1, ':KIND: formula\n') +
  head(4, 'Invoice 2  :invoice:', INV2) +
  props(5) +
  value(6, PRICE, 'Price', '10', id(32)) +
  head(3, 'Loose', LOOSE) +
  props(4) +
  value(5, PRICE, 'Price', '7', id(33)) +
  head(3, formula(`=${link(INV1, 'Invoice 1')}[${link(TOTAL, 'Total')}]`), ONE, ':KIND: formula\n') +
  head(3, formula(`=SUM(${link(LIST, 'Invoices')}[${link(TOTAL, 'Total')}])`), SUM, ':KIND: formula\n') +
  head(3, formula(`=SUM(${link(LIST, 'Invoices')}[${link(PRICE, 'Price')}])+${link(LOOSE, 'Loose')}[${link(PRICE, 'Price')}]`), PRICES, ':KIND: formula\n') +
  head(3, formula(`=${link(INV1, 'Invoice 1')}[${link(MADE, 'Made')}]`), WHEN, ':KIND: formula\n') +
  head(3, formula(`=SUM(${link(INVOICE, 'invoice')}[${link(TOTAL, 'Total')}])`), TAGSUM, ':KIND: formula\n') +
  head(3, formula(`=COUNT(${link(INVOICE, 'invoice')})+SUM(${link(BILL, 'bill')}[${link(PRICE, 'Price')}])`), COUNTED, ':KIND: formula\n') +
  head(3, 'Results', RESULTS, `:KIND: search\n:QUERY: {"filter":{"kind":"relation","relation":"descendant-of","target":"${LIST}"}}\n`) +
  head(3, formula(`=SUM(${link(RESULTS, 'Results')}[${link(PRICE, 'Price')}])`), RESSUM, ':KIND: formula\n') +
  head(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  head(3, 'invoice', INVOICE) +
  head(4, 'Fields', id(9), ':KIND: fields\n') +
  `***** [[ref:${PRICE}][Price]]\n***** [[ref:${QTY}][Qty]]\n***** [[ref:${TOTAL}][Total]]\n***** [[ref:${NOTE}][Note]]\n***** [[ref:${MADE}][Made]]\n` +
  head(3, 'bill', BILL, ':EXTENDS: invoice\n') +
  head(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  head(3, 'Price', PRICE, ':TYPE: number\n:MULTI: false\n') +
  head(3, 'Qty', QTY, ':TYPE: number\n:MULTI: false\n') +
  head(3, 'Total', TOTAL, ':TYPE: number\n:MULTI: false\n:SET_BY: formula\n') +
  head(4, formula(`=${P}*${Q}`), TOTAL_FORMULA, ':KIND: formula\n') +
  head(3, 'Note', NOTE, ':MULTI: false\n') +
  head(3, 'Made', MADE, ':TYPE: date\n:MULTI: false\n:SET_BY: created\n')
