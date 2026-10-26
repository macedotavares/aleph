// A row's gesture as the window makes it (P4,
// docs/plans/p4-instant-row-move.md): the window lands it in the lists it
// shows at the key, from what it holds, and the main process applies the
// same edit to the index in one transaction (`apply_outline_edit`). The
// main process refuses the edit whole when a row it names isn't where the
// edit found it, or when a write would break an invariant, and the window
// puts its lists back.

/** Where a placement stands: its parent (null for the roots) and its position there. */
export interface OutlineSlot {
  parentId: string | null
  position: string
}

/** A placement moved, from where the window found it to where it goes. */
export interface MoveOp {
  kind: 'move'
  placementId: string
  blockId: string
  from: OutlineSlot
  to: OutlineSlot
}

/**
 * A clone made a wrapper (the clone rule, docs/plans/library-home-clones.md,
 * D4): its placement points at a new block, `wrapperId`, whose text is one
 * link to the node, `content`, so rows Tabbed under it stay local. The
 * window makes the wrapper's id and its time, `at`.
 */
export interface ReifyOp {
  kind: 'reify'
  placementId: string
  canonicalId: string
  wrapperId: string
  content: string
  at: number
  /** Whether the place was a reference placement: its undo puts it back as it was. */
  wasReference: boolean
}

export type OutlineOp = MoveOp | ReifyOp

/** One gesture's ops, applied in order and as one. */
export interface OutlineEdit {
  ops: OutlineOp[]
}
