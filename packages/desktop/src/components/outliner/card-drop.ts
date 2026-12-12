import { CARD_GAP_PX } from '../../lib/card-lines.js'
import type { VisibleRow } from '../../lib/visible-rows.js'

// Where a dragged row lands over a grid of cards (docs/plans/page-layouts.md,
// Dragging a card): in reading order, before the card under the pointer on
// its left half and after it on its right, the line standing upright in the
// gap between two cards. `useOutlinerDnD` turns it into a drop.

/** Whether a point lies in a box; false for none. */
function inBox(box: DOMRect | undefined, x: number, y: number): boolean {
  return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

/**
 * The card nearest the pointer on the line it is over, in the grid under the
 * pointer, with its box; null away from a grid. `itemOf` gives a row's whole
 * item, which is the card.
 */
function cardUnder(
  rows: readonly VisibleRow[],
  itemOf: (row: VisibleRow) => HTMLElement,
  clientX: number,
  clientY: number,
): { row: VisibleRow; box: DOMRect } | null {
  let best: { row: VisibleRow; box: DOMRect; distance: number } | null = null
  for (const row of rows) {
    const item = itemOf(row)
    if (!item.classList.contains('card-row') || !inBox(item.closest('.card-grid')?.getBoundingClientRect(), clientX, clientY)) continue
    const box = item.getBoundingClientRect()
    if (clientY < box.top - CARD_GAP_PX || clientY > box.bottom + CARD_GAP_PX) continue
    const distance = Math.abs(clientX - (box.left + box.width / 2))
    if (best === null || distance < best.distance) best = { row, box, distance }
  }
  return best
}

/** The upright line a drop over a card shows, in the shape of a drop target's indicator. */
interface CardLine {
  indicatorY: number
  indicatorLeft: number
  indicatorWidth: number
  indicatorHeight: number
}

/** Where a drop over a grid of cards lands: before or after which card, and its line; null away from a grid. */
export function cardDropAt(
  rows: readonly VisibleRow[],
  itemOf: (row: VisibleRow) => HTMLElement,
  clientX: number,
  clientY: number,
): { row: VisibleRow; before: boolean; line: CardLine } | null {
  const under = cardUnder(rows, itemOf, clientX, clientY)
  if (under === null) return null
  const { row, box } = under
  const before = clientX < box.left + box.width / 2
  const left = before ? box.left - CARD_GAP_PX / 2 : box.right + CARD_GAP_PX / 2
  return { row, before, line: { indicatorY: box.top, indicatorLeft: left - 1, indicatorWidth: 2, indicatorHeight: box.height } }
}
