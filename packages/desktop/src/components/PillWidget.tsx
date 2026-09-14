import { useCallback, useRef, useState } from 'react'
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
  // Two-step Backspace/Delete on a selected pill → detach this rendering.
  onDetach: () => void
  // Enter at a caret slot → create a sibling. side 'right' → below, 'left' → above.
  // Omit to let Enter fall through to the surrounding context.
  onEnterSibling?: (side: 'left' | 'right') => void
  // Tab / Shift+Tab → indent / outdent. Omit to let Tab move focus naturally.
  onIndent?: (outdent: boolean) => void
  // Mousedown on an `[[id:…]]` link rendered INSIDE the pill. A link has to
  // behave the same wherever it appears, and a clone's content is still
  // content: without this the pill treated a click on one as a click on
  // itself, filled solid with the accent, and went nowhere.
  onLinkMouseDown?: (e: ReactMouseEvent<HTMLElement>) => void
}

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

  // Click maps to a slot by comparing the click x to the pill's box.
  const handleMouseDown = useCallback((e: ReactMouseEvent) => {
    // A link inside the pill is a link first. The handler calls
    // preventDefault once it has claimed the gesture, which is also what
    // stops the browser painting a selection over the words.
    if (onLinkMouseDown && (e.target as HTMLElement).closest('.inline-link')) {
      onLinkMouseDown(e as ReactMouseEvent<HTMLElement>)
      if (e.defaultPrevented) return
    }
    if (readOnly) { setSlot('selected'); return }
    const pill = pillRef.current
    if (!pill) return
    const rect = pill.getBoundingClientRect()
    if (e.clientX < rect.left) setSlot('caretLeft')
    else if (e.clientX > rect.right) setSlot('caretRight')
    else setSlot('selected')
  }, [readOnly, onLinkMouseDown])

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
    [slot, ctx, onAddText, onDetach, onEditCanonical, onEnterSibling, onIndent, readOnly],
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
