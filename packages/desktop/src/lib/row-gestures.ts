import type { ClipboardEvent } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import type { LineIcon } from './line-icon.js'

/** How the row menu's last entry reads where it is not "Delete block". */
export interface DeleteEntry {
  icon: LineIcon
  label: string
}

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
/**
 * What the row already knows, handed to the surface that owns a gesture.
 *
 * Without this a wrapper has to re-derive it, and `useChildren` / `useTags`
 * are per-call IPC with no shared cache — a property table of ten values
 * would have made twenty round trips to learn what the ten rows had just
 * fetched. The primitive knows; it says so.
 */
export interface RowContext {
  /** The block's children, in order. */
  children: BlockWithPlacement[]
  hasChildren: boolean
  /** Whether the row is currently collapsed, which changes what Enter means. */
  collapsed: boolean
  tags: string[]
  /** The block's content as the row currently has it. */
  content: string
  /**
   * Whether the `@`-mention or `#`-tag popup is open.
   *
   * A surface with a popup of its own has to stand down while one of these
   * is up — two autocompletes over one caret is not a layout, it is a bug.
   * The primitive owns this state, so it reports it.
   */
  mentionActive: boolean
  tagActive: boolean
}

export interface RowGestures {
  /** Enter mid-content. `head` is before the caret, `tail` after it. */
  onEnter?: (head: string, tail: string, row: RowContext) => void | Promise<void>
  /** Enter on an empty row. */
  onEnterEmpty?: () => void | Promise<void>
  /** Shift+Enter — a child on a tree row; the surface decides otherwise. */
  onShiftEnter?: (row: RowContext) => void | Promise<void>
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
  /**
   * What the context menu calls `onDelete` on this surface, with its icon.
   * Defaults to "Delete block" and the bin; a surface whose Delete leaves the
   * block alone says so ("Remove from search").
   */
  deleteAs?: DeleteEntry
  /**
   * False where the row has nothing to delete: the menu's Delete is shown
   * disabled. An inherited field (T7) is the tag's by another tag's binding,
   * and the tree default would trash the definition.
   */
  canDelete?: boolean
  /**
   * Which of the row menu's entries this surface offers, by id
   * (`BlockMenuEntry.id`), in the menu, the palette and `/` alike; unset
   * offers every one. Quick capture's window keeps what the row holds and
   * Delete: moving the row, its kind, and where else to see it belong to a
   * row on a page.
   */
  menuOffers?: (id: string) => boolean
  /**
   * → and Tab on the row's read-only pill, in a table whose row this pill
   * begins: go to the next cell. The properties table sends its field name
   * to the field's first value, or to its + row when it has none.
   */
  onNextCell?: () => void
  /**
   * ← at the start of the row: go back to the previous cell of the table
   * row. A properties table's value goes back to its field's name.
   */
  onPrevCell?: () => void
  /** Replaces the editor's paste handling. A single-cell surface collapses newlines. */
  onPaste?: (e: ClipboardEvent<HTMLDivElement>) => void
  /**
   * Keys this surface claims. Return true when the event was consumed.
   *
   * Runs AFTER the mention and tag popups and before the editor's own keys,
   * which is where the value cell's saved-value suggestions sat before the
   * fold: an open mention popup owns the arrows, and the suggestion list
   * only sees what it leaves behind.
   */
  onEditorKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>, row: RowContext) => boolean
  /**
   * A plain press on the row's pill, with the pill widget it landed on.
   * A single field of fixed options opens its list there (your Inbox,
   * 2026-11-18): a click shows what can replace the pick.
   */
  onPillPress?: (widget: HTMLElement) => void
  /**
   * Keys this surface claims while the row's pill has the focus, before the
   * pill's own. Return true when the event was consumed. The list a press
   * opened takes ↑, ↓, Enter and Escape this way, as `onEditorKeyDown`
   * gives them to it in the editor.
   */
  onPillKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => boolean
  /** Runs after the editor's own focus handling, with the editor's content. */
  onEditorFocus?: (content: string) => void
  /** Runs after the editor's own input handling, with the editor's live content. */
  onEditorInput?: (content: string) => void
  /**
   * The surface's blur policy, replacing the tree's.
   *
   * Runs AFTER the row has exited pill mode and flushed the editor's pending
   * save — those are unconditional cleanup, not policy. What it replaces is
   * what the tree does next: auto-trash an empty block, collapse a spent
   * wrapper, convert a sole link into a clone. A value cell removes the
   * empty VALUE and rebinds a sole link to the block it names, which is the
   * same two intentions expressed against a field.
   *
   * Receives the editor's live serialized content, so the surface does not
   * re-read the DOM.
   */
  onBlur?: (content: string, row: RowContext) => void | Promise<void>
  /**
   * Typing a character against a pill. The tree reifies by retargeting the
   * placement onto a new wrapper block; a value cell rebinds the value.
   */
  onReifyOnType?: (char: string, side: 'left' | 'right', row: RowContext) => void | Promise<void>
  /**
   * Bullet click, when this row's path to the block is not the canonical
   * one. A value row's view ancestors run through the property-holding
   * block, which would read as "Library > Invisible Cities >" for an
   * author's name; it resolves the block's real ancestors instead.
   *
   * Scoped to THIS row's bullet. Child rows and the references panel keep
   * the host's `onHoist`, because their paths are real.
   */
  onBulletHoist?: (id: string, ancestorIds: string[]) => void
}
