import type { ViewEntry } from './view-rows.js'

// A page's cards through the window (docs/plans/page-layouts.md, At every
// size): the window lays out entries one under another, so a long list of
// cards goes through it as lines of cards, as many to a line as the page's
// width holds. A group's head stands on a line of its own; its cards start
// a new line.

/** A card's narrowest width, and the gap between cards, in CSS pixels (`.card-grid`). */
export const CARD_MIN_PX = 220
export const CARD_GAP_PX = 12

/** How many cards a line of `width` holds: as CSS's `repeat(auto-fill, minmax(min, 1fr))` lays them out. */
export function cardColumns(width: number, min = CARD_MIN_PX, gap = CARD_GAP_PX): number {
  return Math.max(1, Math.floor((width + gap) / (min + gap)))
}

/** What a line is made of: a row, a card, or a group's head. A private node is neither: a list laid out as cards is given none. */
type Entry = Pick<ViewEntry, 'kind'>
type Row<E extends Entry> = Extract<E, { kind: 'row' }>
type Head<E extends Entry> = Extract<E, { kind: 'group' }>

export type CardLine<E extends Entry = ViewEntry> = { kind: 'group'; entry: Head<E> } | { kind: 'cards'; entries: Array<Row<E>> }

/** A list's entries as lines of `columns` cards, each group's head on a line before its cards. */
export function cardLines<E extends Entry = ViewEntry>(entries: readonly E[], columns: number): Array<CardLine<E>> {
  const isHead = (e: E): e is Head<E> => e.kind === 'group'
  const isRow = (e: E): e is Row<E> => e.kind === 'row'
  const lines: Array<CardLine<E>> = []
  let line: Array<Row<E>> = []
  const close = () => {
    if (line.length > 0) lines.push({ kind: 'cards', entries: line })
    line = []
  }
  for (const entry of entries) {
    if (isHead(entry)) {
      close()
      lines.push({ kind: 'group', entry })
    } else if (isRow(entry)) {
      line.push(entry)
      if (line.length === columns) close()
    }
  }
  close()
  return lines
}
