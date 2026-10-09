import type { BlockWithPlacement, ViewGroup } from '@aleph/shared'

// A list as its view shows it (V1, docs/plans/views.md). The rows arrive in
// your order, each with its place in the view; this lays them out in the
// view's order, with a group's head before its first row. Every edit still
// reads the list in your order (`siblings`), so a new row's position is
// always between two rows that are neighbours in the file.

export type ViewEntry =
  | {
      kind: 'row'
      item: BlockWithPlacement
      /** Its index in your order: what `siblings` and `selfIndex` mean. */
      index: number
      /**
       * The row shown above it in its group, where Tab puts it; null at a
       * group's top. Undefined when the list has no view, and the row
       * above is the one before it in your order.
       */
      prev?: BlockWithPlacement | null
    }
  | { kind: 'group'; group: ViewGroup }

export function viewEntries(items: readonly BlockWithPlacement[]): ViewEntry[] {
  if (!items.some(i => i.view !== undefined)) return items.map((item, index) => ({ kind: 'row', item, index }))
  const placed = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (a.item.view?.rank ?? a.index) - (b.item.view?.rank ?? b.index))
  const out: ViewEntry[] = []
  let group: string | null = null
  let prev: BlockWithPlacement | null = null
  for (const { item, index } of placed) {
    const g = item.view?.group ?? null
    if (g !== null && g.key !== group) {
      out.push({ kind: 'group', group: g })
      group = g.key
      prev = null
    }
    out.push({ kind: 'row', item, index, prev })
    prev = item
  }
  return out
}
