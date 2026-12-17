import { createContext, useContext } from 'react'
import { cardPictureOf, viewLayout, type Block } from '@aleph/shared'

// The tabs or the cards a row stands in (docs/plans/page-layouts.md): the
// node whose view lays its children out as tabs or as cards, a page's or a
// row's own. Each child of that node takes the layout's dress, a decoration
// of its own row (rule §10): a card, closed, on a raised surface in a grid;
// or the open tab's heading, open whatever its fold. The rows under a card
// or under the open tab are ordinary rows again: the row provides null
// for what it draws below it.
export interface ListLayout {
  /** The node whose children are laid out. */
  rootId: string
  layout: 'tabs' | 'cards'
  /** Cards show their pictures whole rather than cropped (`:CARD_PICTURE:`'s `fit`). */
  fit: boolean
}

/** The dress a child takes: a card, or the open tab's heading. */
export type ListDress = 'card' | 'tab'

export const ListLayoutContext = createContext<ListLayout | null>(null)

/** The tabs or cards the rows here stand in, or null. */
export function useListLayout(): ListLayout | null {
  return useContext(ListLayoutContext)
}

const layouts = new Map<string, ListLayout>()

/**
 * The layout a node gives its children: its view's tabs or cards, else
 * null. One object a node and layout, so the rows under it render again
 * only when it changes.
 */
export function rowListLayout(block: Pick<Block, 'id' | 'view'> | null | undefined): ListLayout | null {
  if (block == null) return null
  const layout = viewLayout(block.view)
  if (layout !== 'tabs' && layout !== 'cards') return null
  const fit = layout === 'cards' && cardPictureOf(block.view).fit
  const key = `${block.id}:${layout}:${String(fit)}`
  let found = layouts.get(key)
  if (found === undefined) layouts.set(key, (found = { rootId: block.id, layout, fit }))
  return found
}

/** A row's dress: the layout's, when the row is a child of the node laid out; `ancestorIds` ends at its parent. */
export function listDress(layout: ListLayout | null, ancestorIds: readonly string[]): ListDress | null {
  if (layout === null || ancestorIds[ancestorIds.length - 1] !== layout.rootId) return null
  return layout.layout === 'cards' ? 'card' : 'tab'
}
