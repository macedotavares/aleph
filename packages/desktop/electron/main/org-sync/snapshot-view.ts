// A list's view as the phone's snapshot carries it (docs/plans/views.md): its
// layout on any node, and on a search node what its results show and what its
// view chip names (backlog #1778). The Mac has already sorted, grouped and
// filtered a search node's results, so the phone takes the view for the
// chip's words and for what each result draws besides its text: its path,
// which the phone works out from the rows that hold it, and the fields the
// view shows, from the values the result's node carries.
//
// Read from the view the build already reads for each list's order: nothing
// more is read, a node at a time or otherwise.

import type { BlockKind, BlockView, SnapshotNode, SnapshotView } from '@aleph/shared'

/**
 * What a node's view gives its snapshot node: its layout when it is not the
 * outline, and on a search node the `view`, when the view sets any of it.
 * A field the snapshot doesn't list (`fields`, the definitions it holds, one
 * in the trash left out) is named nowhere, as the Mac shows nothing for it.
 */
export function snapshotView(view: BlockView | null, kind: BlockKind | undefined, fields: { has(id: string): boolean }): Pick<SnapshotNode, 'layout' | 'view'> {
  if (view === null) return {}
  const out: Pick<SnapshotNode, 'layout' | 'view'> = {}
  if (view.layout !== undefined && view.layout !== 'outline') out.layout = view.layout
  if (kind !== 'search') return out
  const listed = (id: string | null): id is string => id !== null && fields.has(id)
  const shown: SnapshotView = {}
  if (view.sort !== null) {
    const field = view.sort.by === 'field' && listed(view.sort.propertyId) ? { field: view.sort.propertyId } : {}
    shown.sort = { by: view.sort.by, ...field, ...(view.sort.desc ? { desc: true as const } : {}) }
  }
  if (listed(view.groupPropertyId)) shown.group = view.groupPropertyId
  if (view.hideDone) shown.hideDone = true
  if (view.showFields !== null) shown.show = view.showFields.filter(listed)
  if (view.showPath) shown.paths = true
  if (Object.keys(shown).length > 0) out.view = shown
  return out
}
