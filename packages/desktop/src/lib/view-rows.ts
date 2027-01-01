import type { BlockWithPlacement, PrivateRowPlace, ViewGroup } from '@aleph/shared'
import { privateEntries, privatesAfter, type PrivateEntry } from './private-rows.js'

// A list as its view shows it (V1, docs/plans/views.md). Each row brings its
// place in the view; this lays them out in the view's order, with a group's
// head before its first row. The row shown beside another is rarely its
// neighbour in the file, so an edit reads a row's neighbours there by their
// positions (`@aleph/shared`'s outline-keys.ts), or names the row for the
// main process to work the key out beside it (`lib/new-row.ts`).

export type ViewEntry =
  | {
      kind: 'row'
      item: BlockWithPlacement
      /** Its index among the rows given: what `siblings` and `selfIndex` mean. */
      index: number
      /**
       * The row shown above it in its group, where Tab puts it; null at a
       * group's top. Undefined when the list has no view, and the row
       * above is the one before it in `siblings`.
       */
      prev?: BlockWithPlacement | null
    }
  | { kind: 'group'; group: ViewGroup }
  /** A node the list keeps a place for and this person doesn't have, or the count of those past the first of a run (`lib/private-rows.ts`). */
  | PrivateEntry

/** The row shown right above `row` in its group that isn't one of `skipped`, among `list`'s rows; undefined at the top. */
export function shownAbove(list: readonly BlockWithPlacement[], row: BlockWithPlacement, skipped: ReadonlySet<string>): BlockWithPlacement | undefined {
  const shown = viewEntries(list).flatMap((entry) => (entry.kind === 'row' && entry.item.view?.group?.key === row.view?.group?.key ? [entry.item] : []))
  return shown
    .slice(0, shown.indexOf(row))
    .reverse()
    .find((r) => !skipped.has(r.placement.id))
}

/**
 * The row keys a list's entries render, in order, for the visible-rows
 * model (`lib/visible-rows.ts`): a row's placement id, and a group head's
 * own key (`GroupHead`); a group with no node draws a label, not a row. A
 * private node is no row: no gesture reaches it.
 */
export function entryRowKeys(entries: readonly ViewEntry[], parentBlockId: string): string[] {
  const out: string[] = []
  for (const entry of entries) {
    if (entry.kind === 'row') out.push(entry.item.placement.id)
    else if (entry.kind === 'group' && entry.group.nodeId !== null) out.push(`group:${parentBlockId}:${entry.group.nodeId}`)
  }
  return out
}

/** A list's entries as its view lays them out, `privates` among them (`lib/private-rows.ts`). */
export function viewEntries(items: readonly BlockWithPlacement[], privates: readonly PrivateRowPlace[] = []): ViewEntry[] {
  const rows = rowEntries(items)
  if (privates.length === 0) return rows
  const after = privatesAfter(items, privates)
  return [
    ...privateEntries(after.get(null)),
    ...rows.flatMap((entry): ViewEntry[] => (entry.kind === 'row' ? [entry, ...privateEntries(after.get(entry.item.placement.id))] : [entry])),
  ]
}

function rowEntries(items: readonly BlockWithPlacement[]): ViewEntry[] {
  if (!items.some((i) => i.view !== undefined)) return items.map((item, index) => ({ kind: 'row', item, index }))
  const placed = items.map((item, index) => ({ item, index })).sort((a, b) => (a.item.view?.rank ?? a.index) - (b.item.view?.rank ?? b.index))
  const out: ViewEntry[] = []
  let group: string | null = null
  let prev: BlockWithPlacement | null = null
  // A group's head before its first row: marked by the main process, so a
  // window of a long list that starts inside a group draws none (EA10);
  // rows read without the marks head a group the row before isn't in.
  const marked = placed.some((p) => p.item.view?.headed === true)
  for (const { item, index } of placed) {
    const g = item.view?.group ?? null
    const heads = marked ? item.view?.headed === true : g !== null && g.key !== group
    if (g !== null && heads) {
      out.push({ kind: 'group', group: g })
      group = g.key
      prev = null
    }
    out.push({ kind: 'row', item, index, prev })
    prev = item
  }
  return out
}
