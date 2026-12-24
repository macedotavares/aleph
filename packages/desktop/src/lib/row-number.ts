import { viewLayout, type Block, type BlockView, type BlockWithPlacement } from '@aleph/shared'
import { indexed, type HeldList } from './held-list.js'
import type { ViewEntry } from './view-rows.js'

// A numbered list's numbers (docs/plans/numbered-rows.md): the view's
// Numbers shows each row's place in what its list shows, and the rows under
// those carry on from it, 2.1. Worked out here, in the window: nothing holds
// a number. The functions are pure; `RowNumberContext` hands a row's number
// to the list under it.

/** How a list's rows are numbered. */
export interface NumberRule {
  /** Under a numbered row, they carry on from its number. */
  inherit: boolean
  /** The list's own view numbers it: from 1 where nothing is carried on. */
  own: boolean
}

/**
 * The rule of the list under `block`, or null for a list that shows no
 * number: one laid out as tabs or cards, or a document's (its headings are
 * counted apart). A search node's results are numbered by its own view
 * alone, and start at 1: they stand nowhere under the rows above.
 */
export function numberRule(block: Pick<Block, 'kind' | 'view'> | null | undefined, inDocument: boolean): NumberRule | null {
  const layout = viewLayout(block?.view)
  if (layout === 'tabs' || layout === 'cards' || inDocument) return null
  return { inherit: block?.kind !== 'search', own: block?.view?.numbered === true }
}

/**
 * Whether a node's rows show numbers when its view asks, so View… offers the
 * switch and the chip says it: in the outline. Tabs and cards show none, and a
 * document's headings none yet, nor do the rows inside one.
 */
export function numbersOffered(view: BlockView, inDocument: boolean): boolean {
  return !inDocument && viewLayout(view) === 'outline'
}

/** Each row's place in a list held whole, by its placement: in the order shown, again from 1 under each group's head. */
export function placesOf(entries: readonly ViewEntry[]): Map<string, number> {
  const places = new Map<string, number>()
  let at = 0
  for (const entry of entries) {
    if (entry.kind === 'group') at = 0
    else places.set(entry.item.placement.id, ++at)
  }
  return places
}

/**
 * Each held row's place in a long list held in part (EA10): its index in the
 * list, past the `ahead` rows drawn before it, or its place in its group
 * where the list groups. `entries` are the rows the list draws: those no
 * window holds are the drawn ones, counted first.
 */
export function placesOfPart(held: HeldList, entries: readonly ViewEntry[], ahead: number): Map<string, number> {
  const places = new Map<string, number>()
  let grouped = 0
  for (const [index, row] of indexed(held)) {
    grouped = placeInGroup(row, grouped)
    places.set(row.placement.id, grouped > 0 ? grouped : ahead + index + 1)
  }
  let drawn = 0
  for (const entry of entries) {
    if (entry.kind === 'row' && !places.has(entry.item.placement.id)) places.set(entry.item.placement.id, ++drawn)
  }
  return places
}

/**
 * A held row's place in its group, from 1, or 0 where the list groups none:
 * `above` is the row before's. A row an edit made in a group, not read again
 * yet, follows the one above it.
 */
function placeInGroup(row: BlockWithPlacement, above: number): number {
  if (row.view?.groupAt !== undefined) return row.view.groupAt + 1
  if (row.view?.headed === true) return 1
  return above === 0 ? 0 : above + 1
}

/** How many rows a list's numbers count up to: the width of the widest, so 9 and 10 line up. */
export function placesDigits(entries: readonly ViewEntry[], held: HeldList | null, ahead: number): number {
  const length = held === null ? entries.reduce((n, e) => (e.kind === 'row' ? n + 1 : n), 0) : ahead + held.length
  return String(Math.max(1, length)).length
}

/** A row's place with `under`, the number it carries on from. */
export function numberText(under: string | null, place: number): string {
  return under === null ? String(place) : `${under}.${place}`
}

/** A list's numbers, as its rows are drawn (`NumberedRow`). */
export interface ListNumbers {
  rule: NumberRule
  /** The placement of the row the list is under; null for a page's own list, which carries nothing on. */
  under: string | null
  places: () => ReadonlyMap<string, number>
  digits: number
}

/** `placesOf` or `placesOfPart`, worked out once and only if a number is drawn. */
export function listNumbers(
  rule: NumberRule | null,
  under: string | null,
  entries: readonly ViewEntry[],
  held: HeldList | null,
  ahead: number,
): ListNumbers | null {
  if (rule === null) return null
  let places: Map<string, number> | null = null
  return {
    rule,
    under,
    places: () => (places ??= held === null ? placesOf(entries) : placesOfPart(held, entries, ahead)),
    digits: placesDigits(entries, held, ahead),
  }
}

/** The rows a list holds in its own order, as entries: for the lists drawn without a view (a calendar row's). */
export function plainEntries(rows: readonly BlockWithPlacement[]): ViewEntry[] {
  return rows.map((item, index) => ({ kind: 'row', item, index }))
}

/** The list under a calendar's row, drawn in its own order (a day's rows, a month's days). */
export function calendarListNumbers(
  item: { block: Pick<Block, 'kind' | 'view'>; placement: { id: string } | null },
  children: readonly BlockWithPlacement[],
  { moreChildren, childrenHeld, drawnHere }: { moreChildren: number; childrenHeld: HeldList; drawnHere: number },
): ListNumbers | null {
  return listNumbers(numberRule(item.block, false), item.placement?.id ?? null, plainEntries(children), moreChildren > 0 ? childrenHeld : null, drawnHere)
}
