import type { ClipboardEvent } from 'react'

// The gestures a row performs, when the surface owns them instead of the tree.
//
// `OutlineItem` expresses Enter, Backspace, move up/down and delete in
// PLACEMENT terms: split this placement, create a sibling after it, swap
// positions with the one above. That is right for a row that IS a position in
// the tree, and meaningless for one that is not.
//
// A property value is not. It is one entry in a field, ordered by
// `siblingValues` and reordered through `onReorderValues`; its block is orphan
// by design. The same keystrokes still have obvious meanings there — Enter
// adds the next value, Backspace on an empty cell removes this one — but they
// are operations on the FIELD, and only the surface knows how to do them.
//
// So the surface hands them over. Anything left unset keeps the tree
// behaviour, which on a placement-less row is already a guarded no-op. This
// is the "specializations are wrappers, not replacements" half of CLAUDE.md
// §10: the value cell supplies five callbacks and a content cell, and gets
// the bullet, the pill, the tags, the popups, the references panel, the
// context menu and the child outline from the primitive.
export interface RowGestures {
  /** Enter mid-content. `head` is before the caret, `tail` after it. */
  onEnter?: (head: string, tail: string) => void | Promise<void>
  /** Enter on an empty row. */
  onEnterEmpty?: () => void | Promise<void>
  /** Shift+Enter — a child on a tree row; the surface decides otherwise. */
  onShiftEnter?: () => void | Promise<void>
  /** Backspace at offset 0 of an empty row. */
  onBackspaceEmpty?: () => void | Promise<void>
  onMoveUp?: () => void | Promise<void>
  onMoveDown?: () => void | Promise<void>
  /**
   * "Remove this rendering" — the context menu's Delete, and
   * Cmd/Ctrl+Backspace inside the editor. On a tree row this detaches the
   * placement or trashes the block; a value row removes the VALUE and leaves
   * the block it points at.
   */
  onDelete?: () => void
  /** Replaces the editor's paste handling. A single-cell surface collapses newlines. */
  onPaste?: (e: ClipboardEvent<HTMLDivElement>) => void
  /**
   * Keys this surface claims before the editor sees them. Return true when
   * the event was consumed. Composes with `useMentionTagPopups.handlePopupKeys`
   * — the value cell's saved-value suggestion popup is the caller.
   */
  onEditorKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => boolean
  /** Runs after the editor's own focus handling. */
  onEditorFocus?: () => void
  /** Runs after the editor's own input handling. */
  onEditorInput?: () => void
}
