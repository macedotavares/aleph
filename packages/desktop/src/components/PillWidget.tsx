import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react'
import { renderLinksHTML } from '../lib/render-links.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'

// A clone-pill / sole-link row, when it is NOT being edited, renders as
// this discrete, non-editable widget instead of a contentEditable div.
// The interaction is fundamentally discrete — there are three meaningful
// positions, not a free-form text caret — so we model them explicitly and
// draw our own caret. This sidesteps WebKit's "snap the native caret inside
// an atomic inline element" behavior that made the old contentEditable
// approach fragile.
//
//   caretLeft  — drawn caret at line start, a visual gap, then the pill
//   selected   — the pill with an accent fill, no caret
//   caretRight — the pill, a visual gap, then a drawn caret
//
// The gap is purely visual (CSS). No real space character exists until the
// user types — typing hands off to the real editor via onAddText, which
// materializes the space in stored content.
type Slot = 'caretLeft' | 'selected' | 'caretRight'

export interface PillWidgetProps {
  // Canonical content the pill displays (rendered via renderLinksHTML).
  content: string
  // The block id — exposed as data-block-id so row navigation finds this
  // widget alongside the contentEditable editors.
  blockId: string
  // Type a printable char at a caret slot (left/right of the pill). While
  // selected we treat it as caretRight. The consumer reifies + hands off to
  // the editor; the visual gap becomes a real separating space. Omit on
  // read-only pills (e.g. property-key pills) where typing must be inert.
  onAddText?: (char: string, side: 'left' | 'right') => void
  // Enter (while selected) or double-click → edit the pill's OWN canonical
  // content. Propagates to every clone (the consumer shows the warning).
  // Omit on read-only pills.
  onEditCanonical?: () => void
  // Two-step Backspace/Delete on a selected pill, or Cmd/Ctrl+Backspace from
  // any slot → detach this rendering.
  onDetach: () => void
  // Enter at a caret slot → create a sibling. side 'right' → below, 'left' → above.
  // Omit to let Enter fall through to the surrounding context.
  onEnterSibling?: (side: 'left' | 'right') => void
  // Tab / Shift+Tab → indent / outdent. Omit to let Tab move focus naturally.
  onIndent?: (outdent: boolean) => void
  // Cmd/Ctrl+Shift+↑/↓ → move this row among its siblings, the same chord
  // the editor uses. Omit on pills that have no order to change.
  onMove?: (direction: 'up' | 'down') => void
  // Alt+Enter from any slot → the row's note (O6). Omit where the surface
  // shows no notes.
  onAltEnter?: () => void
  // Mousedown on an `[[id:…]]` link rendered INSIDE the pill. A link has to
  // behave the same wherever it appears, and a clone's content is still
  // content: without this the pill treated a click on one as a click on
  // itself, filled solid with the accent, and went nowhere.
  onLinkMouseDown?: (e: ReactMouseEvent<HTMLElement>) => void
}

/**
 * How long a link inside a pill waits to see whether a second press is coming.
 *
 * Only a pill carries this cost, and only one that can edit its own canonical
 * text — which is the single place where following a link and double-clicking
 * it are the same opening gesture. Everywhere else a link still fires on the
 * press. There is no way to know a click is single until the double-click
 * window has passed, so the alternative was to navigate immediately and then
 * rewind the view when the second press landed, which flashes the destination
 * for a moment and leaves a stray step in history.
 */
const DOUBLE_CLICK_GRACE_MS = 250

function isPrintable(e: ReactKeyboardEvent): boolean {
  return e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey
}

export function PillWidget({
  content,
  blockId,
  onAddText,
  onEditCanonical,
  onDetach,
  onEnterSibling,
  onIndent,
  onMove,
  onAltEnter,
  onLinkMouseDown,
}: PillWidgetProps) {
  const ctx = useOutlinerContext()
  const rootRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const [slot, setSlot] = useState<Slot>('selected')
  // Read-only pills (no `onAddText`) have no typable slot — the caret
  // gaps before/after the pill would falsely advertise an insertion
  // point. Clicks always land on `selected`, the drawn caret never
  // renders, and arrow keys move focus to neighboring rows instead
  // of cycling through caret slots.
  const readOnly = !onAddText

  // When focused programmatically by row navigation, OutlinerContext stamps
  // `data-enter-slot` on the root before calling focus() to say which side we
  // entered from (ArrowDown from above → left; ArrowUp from below → right).
  const handleFocus = useCallback(() => {
    const el = rootRef.current
    if (!el) return
    const enter = el.dataset.enterSlot
    if (readOnly) setSlot('selected')
    else if (enter === 'left') setSlot('caretLeft')
    else if (enter === 'right') setSlot('caretRight')
    else if (enter === 'select') setSlot('selected')
    if (enter) delete el.dataset.enterSlot
  }, [readOnly])

  // A link follow that has been armed but not yet fired, so the second press
  // of a double-click can call it off.
  const pendingLink = useRef<number | null>(null)
  const cancelPendingLink = useCallback(() => {
    if (pendingLink.current !== null) {
      clearTimeout(pendingLink.current)
      pendingLink.current = null
    }
  }, [])
  useEffect(() => cancelPendingLink, [cancelPendingLink])

  // Click maps to a slot by comparing the click x to the pill's box.
  const handleMouseDown = useCallback((e: ReactMouseEvent) => {
    // A link inside the pill is a link first. The handler calls
    // preventDefault once it has claimed the gesture, which is also what
    // stops the browser painting a selection over the words.
    if (onLinkMouseDown && (e.target as HTMLElement).closest('.inline-link')) {
      // Second press of a double-click: the user is reaching for the pill's
      // own text, not the link. Call off the follow and leave the slot alone
      // so `onDoubleClick` opens the editor on the row they are looking at.
      if (e.detail > 1) {
        cancelPendingLink()
        return
      }
      // Alt-click peeks in place instead of navigating, and a pill that
      // cannot edit its canonical text has no competing gesture — neither
      // has a double-click to wait for, so neither should wait.
      if (e.altKey || onEditCanonical === undefined) {
        onLinkMouseDown(e as ReactMouseEvent<HTMLElement>)
        if (e.defaultPrevented) return
      } else {
        // Claim the gesture now — this is what stops the browser selecting
        // the words — and follow the link once the double-click window has
        // passed without a second press.
        e.preventDefault()
        e.stopPropagation()
        cancelPendingLink()
        pendingLink.current = window.setTimeout(() => {
          pendingLink.current = null
          onLinkMouseDown(e as ReactMouseEvent<HTMLElement>)
        }, DOUBLE_CLICK_GRACE_MS)
        return
      }
    }
    if (readOnly) { setSlot('selected'); return }
    const pill = pillRef.current
    if (!pill) return
    const rect = pill.getBoundingClientRect()
    if (e.clientX < rect.left) setSlot('caretLeft')
    else if (e.clientX > rect.right) setSlot('caretRight')
    else setSlot('selected')
  }, [readOnly, onLinkMouseDown, onEditCanonical, cancelPendingLink])

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent) => {
      const k = e.key

      // Structural keys available from any slot. Tab is intercepted only if
      // the host opted in to indent semantics — read-only pills (property
      // keys) let Tab move focus to the next tab stop.
      if (k === 'Tab') {
        if (onIndent) {
          e.preventDefault()
          onIndent(e.shiftKey)
        }
        return
      }
      if (k === 'Enter' && e.altKey) {
        if (onAltEnter) {
          e.preventDefault()
          onAltEnter()
        }
        return
      }
      // Cmd/Ctrl+Backspace is "remove this rendering" in the editor, from
      // wherever the caret is. The pill used to read it as a plain Backspace,
      // which from a caret slot only selected.
      if ((k === 'Backspace' || k === 'Delete') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        onDetach()
        return
      }
      if ((k === 'ArrowUp' || k === 'ArrowDown') && (e.metaKey || e.ctrlKey) && e.shiftKey) {
        if (onMove) {
          e.preventDefault()
          onMove(k === 'ArrowUp' ? 'up' : 'down')
        }
        return
      }
      if (k === 'ArrowUp' && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        ctx.focusPrev()
        return
      }
      if (k === 'ArrowDown' && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        ctx.focusNext()
        return
      }

      if (slot === 'selected') {
        if (k === 'ArrowLeft') {
          e.preventDefault()
          if (readOnly) ctx.focusPrev()
          else setSlot('caretLeft')
          return
        }
        if (k === 'ArrowRight') {
          e.preventDefault()
          if (readOnly) ctx.focusNext()
          else setSlot('caretRight')
          return
        }
        if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); onDetach(); return }
        if (k === 'Enter') {
          if (onEditCanonical) { e.preventDefault(); onEditCanonical() }
          return
        }
        // Typing while selected inserts after the pill (never destroys it).
        if (isPrintable(e)) {
          // Swallow on read-only pills so the keystroke can't reach a parent
          // editor and so nothing visibly happens.
          e.preventDefault()
          if (onAddText) onAddText(e.key, 'right')
          return
        }
        return
      }

      if (slot === 'caretRight') {
        if (k === 'ArrowLeft') { e.preventDefault(); setSlot('selected'); return }
        if (k === 'ArrowRight') { e.preventDefault(); ctx.focusNext(); return }
        if (k === 'Backspace') { e.preventDefault(); setSlot('selected'); return }
        if (k === 'Enter') {
          if (onEnterSibling) { e.preventDefault(); onEnterSibling('right') }
          return
        }
        if (isPrintable(e)) {
          e.preventDefault()
          if (onAddText) onAddText(e.key, 'right')
          return
        }
        return
      }

      // caretLeft
      if (k === 'ArrowRight') { e.preventDefault(); setSlot('selected'); return }
      if (k === 'ArrowLeft') { e.preventDefault(); ctx.focusPrev(); return }
      if (k === 'Delete') { e.preventDefault(); setSlot('selected'); return }
      if (k === 'Enter') {
        if (onEnterSibling) { e.preventDefault(); onEnterSibling('left') }
        return
      }
      if (isPrintable(e)) {
        e.preventDefault()
        if (onAddText) onAddText(e.key, 'left')
      }
    },
    [slot, ctx, onAddText, onDetach, onEditCanonical, onEnterSibling, onIndent, onMove, onAltEnter, readOnly],
  )

  return (
    <div
      ref={rootRef}
      data-block-id={blockId}
      data-pill-widget=""
      tabIndex={0}
      className="pill-widget"
      data-slot={slot}
      onMouseDown={handleMouseDown}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onDoubleClick={onEditCanonical}
      data-readonly={readOnly ? 'true' : undefined}
    >
      {slot === 'caretLeft' && <span className="pill-caret" aria-hidden />}
      <span
        ref={pillRef}
        className="clone-pill"
        contentEditable={false}
        data-selected={slot === 'selected' ? 'true' : undefined}
        dangerouslySetInnerHTML={{ __html: renderLinksHTML(content) }}
      />
      {slot === 'caretRight' && <span className="pill-caret" aria-hidden />}
    </div>
  )
}
