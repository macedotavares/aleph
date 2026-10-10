import type { ContextType } from 'react'
import type { LayoutGroupContext } from 'motion/react'

// The outline's rows share one motion layout group, which the shell provides
// through `LayoutGroupContext`, so an edit can take every row's layout
// snapshot before React commits it (`snapshotRowLayouts`, called by the
// bump that travels, `contexts/DataVersion.tsx`).
//
// Why: a row that moves keeps its `layoutId` and morphs from where it was.
// Left to itself, motion measures a row as it unmounts, and React removes
// deleted siblings one at a time, so the second of two rows Tab moved
// together measured itself after the first was gone, one row too high, and
// started its morph over its neighbour (your "dois filhos" jump,
// 2026-10-10). motion's own `LayoutGroup` snapshots every member on any
// member's unmount, a scroll of a windowed page included, and re-renders
// every member when a collapse ends (`forceRender`); this group does
// neither. It only keeps the rows, and measures them when asked.

type Group = NonNullable<ContextType<typeof LayoutGroupContext>['group']>
type ProjectionNode = Parameters<Group['add']>[0]

const nodes = new Set<ProjectionNode>()

/** Every mounted row (and section) with a layout animation takes its snapshot now, before the DOM changes. */
export function snapshotRowLayouts(): void {
  for (const node of nodes) {
    if (!node.isLayoutDirty) node.willUpdate(false)
  }
}

const rowLayoutGroup: Group = {
  add: (node) => { nodes.add(node) },
  remove: (node) => { nodes.delete(node) },
  dirty: snapshotRowLayouts,
}

/** The value the shell provides: the group, and no `forceRender`, which `AnimatePresence` would call at every collapse's end. */
export const ROW_LAYOUT_GROUP: ContextType<typeof LayoutGroupContext> = { group: rowLayoutGroup }
