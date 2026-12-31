// A list's place on screen (backlog #1828, docs/plans/list-filter-chain.md):
// the lists from its page's own down to it. A read names its list's places, and
// the main process picks the filter from them, so a filter set or cleared
// changes no read, at any depth. `list-path.test.ts` holds the rule.

/** A list's place on screen: the lists from its page's own down to it, their ids joined by '/'; '' for none. */
export type ListPath = string

/** The lists of a place, the page's own first. */
export const listsOf = (path: ListPath): string[] => (path === '' ? [] : path.split('/'))

/**
 * The place of a row's own list, given the place of the list that draws
 * the row. It goes on from that place when the row is one of that list's
 * own rows. Any other row starts a place of its own: a search result, a
 * peek's target, a reference's entry and a field's value show a node from
 * elsewhere, which no filter above them covers (#1828).
 */
export function pathUnder(above: ListPath, row: { block: { id: string }; placement?: { parentId: string | null } | null }): ListPath {
  const lists = listsOf(above)
  const last = lists[lists.length - 1]
  return last !== undefined && row.placement != null && (row.placement.parentId ?? 'null') === last ? `${above}/${row.block.id}` : row.block.id
}
