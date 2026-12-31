import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { parseSoleFileLink, renderLinksHTML } from '../lib/render-links.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useKeyboardRowSelection } from '../hooks/useKeyboardRowSelection.js'
import { useShownLinks } from '../hooks/useShownText.js'
import { useInlineFormulas } from '../hooks/useInlineFormulas.js'
import { isModKey, typesCharacter } from '../lib/keys.js'
import { keepVerticalGoal, verticalGoalX } from '../lib/caret-lines.js'
import { pillCaretSlot } from '../lib/drawn-caret.js'
import { hasFigure, present } from '@aleph/shared'

// A clone-pill / sole-link row, when it is NOT being edited, renders as
// this discrete, non-editable widget instead of a contentEditable div.
// The interaction is discrete: there are three meaningful positions, so we
// model them explicitly and draw our own caret. The caret's column across
// rows on ↑/↓ (`keepVerticalGoal`) reads those positions.
//
//   caretLeft  — drawn caret at line start, a visual gap, then the pill
//   selected   — the pill selected whole, no caret: a fill, or a row's box
//   caretRight — the pill, a visual gap, then a drawn caret
//
// The gap is purely visual (CSS). No real space character exists until the
// user types — typing hands off to the real editor via onAddText, which
// materializes the space in stored content.
type Slot = 'caretLeft' | 'selected' | 'caretRight'

type LineBox = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/**
 * The slot a press at (x, y) takes, from the pill's boxes, one per line. A
 * wrapped pill's bounding box is as wide as its widest line, so a press
 * right of a shorter last line fell inside it and selected the pill, and
 * only a press beside the first line put the caret there (TASKS.md,
 * Outliner, 2026-10-18). The press reads the line at its height, or the
 * nearest: left of the first line is the left slot, right of any line the
 * right one.
 */
export function slotAt(lines: readonly LineBox[], x: number, y: number): Slot {
  let at = -1
  let nearest = Infinity
  lines.forEach((line, i) => {
    const off = y < line.top ? line.top - y : y > line.bottom ? y - line.bottom : 0
    if (off < nearest) {
      nearest = off
      at = i
    }
  })
  const line = lines[at]
  if (line === undefined) return 'selected'
  if (at === 0 && x < line.left) return 'caretLeft'
  if (x > line.right) return 'caretRight'
  return 'selected'
}

/** The pill's boxes, one per line it runs over. */
const lineBoxes = (pill: HTMLElement): DOMRect[] => [...pill.getClientRects()].filter((r) => r.width > 0)

/**
 * A row's pill's lines without the room its first and last carry: it draws
 * no ring of its own (its row's cell does, D133), so a press in that room,
 * beside the text, places the caret there.
 */
function textBoxes(pill: HTMLElement): LineBox[] {
  const lines = lineBoxes(pill).map(({ left, right, top, bottom }) => ({ left, right, top, bottom }))
  const cs = getComputedStyle(pill)
  const first = lines[0]
  const last = lines[lines.length - 1]
  if (first) first.left += parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)
  if (last) last.right -= parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth)
  return lines
}

/**
 * Sent to a widget to take the slot its `data-enter-slot` names, as a focus
 * does: a press on its row's cell outside it (the blank after its tags) puts
 * the caret right of the pill, and a widget that has the focus already gets
 * no focus event.
 */
export const PILL_ENTER = 'pill-enter'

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
  onEditCanonical?: (at?: { x: number; y: number }) => void
  // Two-step Backspace/Delete on a selected pill, Cmd+Backspace from the
  // right of it, Cmd+Delete from the left, or Cmd+Shift+Backspace from any
  // slot → detach this rendering.
  onDetach: () => void
  // Enter at a caret slot → create a sibling. side 'right' → below, 'left' → above.
  // Omit to let Enter fall through to the surrounding context.
  onEnterSibling?: (side: 'left' | 'right') => void | Promise<void>
  // Tab / Shift+Tab → indent / outdent. Omit to let Tab move focus naturally.
  onIndent?: (outdent: boolean) => void | Promise<void>
  // → and Tab on a read-only pill that names a table row's first cell: go to
  // the cell beside it (a properties table's field name to its value).
  // Omit to let → move to the next row and Tab to the next tab stop.
  onNextCell?: (() => void) | undefined
  // ← from the pill's left, on a pill in a table cell: go back to the
  // previous cell (a properties table's value to its field's name).
  onPrevCell?: (() => void) | undefined
  // Cmd/Ctrl+Shift+↑/↓ → move this row among its siblings, the same chord
  // the editor uses. Omit on pills that have no order to change.
  onMove?: (direction: 'up' | 'down') => void | Promise<void>
  // Alt+Enter from any slot → the row's note (O6). Omit where the surface
  // shows no notes.
  onAltEnter?: () => void
  // Shift+Enter from any slot → the row's first child, as in the editor.
  onShiftEnter?: () => void
  // Cmd/Ctrl+Enter from any slot → the row's checkbox (O8), as in the editor.
  onToggleTask?: () => void
  // Mousedown on an `[[id:…]]` link rendered INSIDE the pill. A link has to
  // behave the same wherever it appears, and a clone's content is still
  // content: without this the pill treated a click on one as a click on
  // itself, filled solid with the accent, and went nowhere.
  onLinkMouseDown?: (e: ReactMouseEvent<HTMLElement>) => void | Promise<void>
  // A press with Cmd or Shift on the pill opens the node it stands for
  // elsewhere, a new tab or the side pane (`useOpenElsewhere`); true when
  // it did. A link inside the pill opens its own target instead.
  onOpenElsewhere?: ((e: ReactMouseEvent) => boolean) | undefined
  // The node's tag colour, as its bullet takes it (the blend for several
  // tags): the fill the pill takes while selected. Unset, the accent.
  tint?: string | undefined
  // A clone of a file node is the file's chip (docs/plans/clones-pills-links.md),
  // and its chip answers as a chip does anywhere: a click toggles its figure
  // (an image) or opens the file, once the double-click window has passed;
  // a double-click renames the file.
  onChipClick?: ((path: string) => void) | undefined
  onChipRename?: ((chip: HTMLElement) => void) | undefined
  // Whether that chip's figure shows: an open chip is tinted (design-system D40).
  chipOpen?: boolean | undefined
  // A control the pill carries after it, inside the widget: a Date value's
  // calendar trigger. The widget's empty room still places the caret, and
  // the control keeps its own press.
  after?: ReactNode
  // The row's own text, resting as a pill (a clone, a row that is one link):
  // selected, its row's cell draws a box around the text and its tags; with
  // the caret beside it, its text breathes (outliner.css, D133).
  row?: boolean
  // The row's cell takes a press on the widget's room beside the pill (a
  // card's click opens its page): the widget places no caret for it and
  // takes no focus. The pill's own press and the control after it stay its.
  yieldsBlank?: boolean
  // A plain press that took a slot, after it took it: a single field of
  // fixed options opens its list (your Inbox, 2026-11-18).
  onPress?: ((widget: HTMLElement) => void) | undefined
  // Keys the host claims before the pill's own; true when it took the key.
  // The list a press opened takes ↑, ↓, Enter and Escape.
  onKeyDownFirst?: ((e: ReactKeyboardEvent<HTMLElement>) => boolean) | undefined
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

export function PillWidget({
  content,
  blockId,
  onAddText,
  onEditCanonical,
  onDetach,
  onEnterSibling,
  onIndent,
  onNextCell,
  onPrevCell,
  onMove,
  onAltEnter,
  onShiftEnter,
  onToggleTask,
  onLinkMouseDown,
  onOpenElsewhere,
  tint,
  onChipClick,
  onChipRename,
  chipOpen = false,
  after,
  row = false,
  yieldsBlank = false,
  onPress,
  onKeyDownFirst,
}: PillWidgetProps) {
  const ctx = useOutlinerContext()
  const selectRowFrom = useKeyboardRowSelection()
  const rootRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  // A link to a row whose text holds a formula shows the formula's value (#1641).
  useShownLinks(pillRef, content)
  // A clone's own text: each formula in its sentence shows its value, as at the
  // row's first place (#1644). The pill paints its chips and never opens them.
  useInlineFormulas({ divRef: pillRef, blockId, content, facts: undefined, on: true, editable: false, assist: false })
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
  // ↑/↓ also stamp `data-enter-x`, the x the caret aims for: the caret takes
  // the side of the pill nearer it, as it keeps its column between text rows,
  // and the next ↑/↓ from there aims for the same x.
  const handleFocus = useCallback(() => {
    const el = rootRef.current
    if (!el) return
    let enter = el.dataset.enterSlot
    const enterX = el.dataset.enterX
    delete el.dataset.enterX
    const lines = pillRef.current ? lineBoxes(pillRef.current) : []
    const first = lines[0]
    const last = lines[lines.length - 1]
    if (!readOnly && enterX !== undefined && first && last && (enter === 'left' || enter === 'right')) {
      const x = Number(enterX)
      // A control after the pill is attached to it: the right caret stands
      // after both, at the end of the pill's last line.
      const right = el.querySelector('[data-pill-after]')?.getBoundingClientRect().right ?? last.right
      enter = Math.abs(x - first.left) <= Math.abs(x - right) ? 'left' : 'right'
      keepVerticalGoal({ node: el, offset: enter === 'left' ? 0 : 1 }, x)
    }
    if (readOnly) setSlot('selected')
    else if (enter === 'left') setSlot('caretLeft')
    else if (enter === 'right') setSlot('caretRight')
    else if (enter === 'select') setSlot('selected')
    if (enter) delete el.dataset.enterSlot
  }, [readOnly])
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    el.addEventListener(PILL_ENTER, handleFocus)
    return () => { el.removeEventListener(PILL_ENTER, handleFocus) }
  }, [handleFocus])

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

  // Click maps to a slot by comparing the click to the pill's line beside it (`slotAt`).
  const handleMouseDown = useCallback((e: ReactMouseEvent) => {
    // The control after the pill takes its own press.
    if ((e.target as HTMLElement).closest('[data-pill-after]')) return
    // The widget fills the cell, so its room beside the pill is the cell's.
    if (yieldsBlank && !(e.target as HTMLElement).closest('.clone-pill')) return
    // A file's chip, the pill of a clone of a file node: the press selects it;
    // a figure toggles on the press, and any other file opens once no second
    // press comes (U4 Step 28). A right-click is the row's menu.
    const chip = onChipClick ? (e.target as HTMLElement).closest<HTMLElement>('.file-chip[data-file-path]') : null
    if (chip && onChipClick) {
      if (e.button !== 0 || chip.dataset['renaming'] === 'true') return
      e.preventDefault()
      rootRef.current?.focus()
      setSlot('selected')
      cancelPendingLink()
      // The second press of a double-click: the rename takes it.
      if (e.detail > 1) return
      const path = present(chip.dataset['filePath'])
      if (hasFigure(path)) {
        onChipClick(path)
        return
      }
      pendingLink.current = window.setTimeout(() => {
        pendingLink.current = null
        onChipClick(path)
      }, DOUBLE_CLICK_GRACE_MS)
      return
    }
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
        void onLinkMouseDown(e as ReactMouseEvent<HTMLElement>)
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
          void onLinkMouseDown(e as ReactMouseEvent<HTMLElement>)
        }, DOUBLE_CLICK_GRACE_MS)
        return
      }
    }
    if (
      onOpenElsewhere &&
      e.button === 0 &&
      pillRef.current?.contains(e.target as Node) &&
      onOpenElsewhere(e)
    ) {
      e.preventDefault()
      return
    }
    if (readOnly) { setSlot('selected'); return }
    const pill = pillRef.current
    if (!pill) return
    setSlot(slotAt(row ? textBoxes(pill) : lineBoxes(pill), e.clientX, e.clientY))
    if (onPress && e.button === 0 && e.detail === 1 && rootRef.current) onPress(rootRef.current)
  }, [readOnly, onLinkMouseDown, onOpenElsewhere, onEditCanonical, cancelPendingLink, onChipClick, row, onPress, yieldsBlank])

  // The chip is drawn from the content's HTML, so its open mark is set on it
  // after each draw, as a row's editor marks its own chips.
  useEffect(() => {
    const chip = pillRef.current?.querySelector<HTMLElement>('.file-chip')
    if (!chip) return
    if (chipOpen) chip.dataset['open'] = 'true'
    else delete chip.dataset['open']
  }, [chipOpen, content])

  const handleDoubleClick = useCallback((e: ReactMouseEvent) => {
    // The control after the pill keeps its own presses, a double one too.
    if ((e.target as HTMLElement).closest('[data-pill-after]')) return
    const chip = onChipRename ? (e.target as HTMLElement).closest<HTMLElement>('.file-chip[data-file-path]') : null
    if (chip && onChipRename) {
      onChipRename(chip)
      return
    }
    onEditCanonical?.({ x: e.clientX, y: e.clientY })
  }, [onChipRename, onEditCanonical])

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>) => {
      if (onKeyDownFirst?.(e)) return
      const k = e.key

      // Structural keys available from any slot. Tab is intercepted only if
      // the host opted in to indent semantics — read-only pills (property
      // keys) let Tab move focus to the next tab stop.
      if (k === 'Tab') {
        if (onIndent) {
          e.preventDefault()
          void onIndent(e.shiftKey)
        } else if (onNextCell && !e.shiftKey) {
          e.preventDefault()
          onNextCell()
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
      // Cmd+A selects the pill, the whole of what the row holds, as it
      // selects a row's text in the editor. It did nothing, so a pill showed
      // nothing either (design-system D56).
      if (k.toLowerCase() === 'a' && isModKey(e) && !e.shiftKey && !e.altKey) {
        e.preventDefault()
        setSlot('selected')
        return
      }
      // A modified Enter is the row's, whichever slot: the checkbox, the
      // first child. They fell to the plain Enter below and made a sibling
      // (TASKS.md, 2026-09-29). Where the surface offers neither, they do
      // nothing.
      if (k === 'Enter' && isModKey(e)) {
        e.preventDefault()
        onToggleTask?.()
        return
      }
      if (k === 'Enter' && e.shiftKey) {
        e.preventDefault()
        onShiftEnter?.()
        return
      }
      // Cmd+Shift+Backspace removes this rendering from any slot, as it
      // removes a row from the editor. Plain Cmd+Backspace deletes to the
      // start of the line, as in text, so it takes the pill only when the
      // pill is to the left of the caret or selected; Cmd+Delete, to the
      // right.
      if ((k === 'Backspace' || k === 'Delete') && isModKey(e)) {
        e.preventDefault()
        const reaches = k === 'Backspace' ? slot !== 'caretLeft' : slot !== 'caretRight'
        if (e.shiftKey || reaches) onDetach()
        return
      }
      if ((k === 'ArrowUp' || k === 'ArrowDown') && isModKey(e) && e.shiftKey) {
        if (onMove) {
          e.preventDefault()
          void onMove(k === 'ArrowUp' ? 'up' : 'down')
        }
        return
      }
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const up = k === 'ArrowUp'
        // Cmd+↑/↓ collapse and expand at the outline's window listener.
        if (e.metaKey || e.ctrlKey) return
        e.preventDefault()
        // A pill has no text to select: Shift selects the row.
        if (e.shiftKey) {
          if (rootRef.current) selectRowFrom(rootRef.current, up ? 'up' : 'down', false)
          return
        }
        // Opt moves by paragraph: to the start of the row above, the end of
        // the row below.
        if (e.altKey) {
          if (up) ctx.focusPrev('start')
          else ctx.focusNext('end')
          return
        }
        // Plain ↑/↓ keep the caret's x, as they do from a text row: the
        // drawn caret's, or the pill's middle while it is selected.
        const root = rootRef.current
        const mark = root ? pillCaretSlot(root) : null
        const pill = pillRef.current?.getBoundingClientRect()
        const x = mark ? mark.getBoundingClientRect().left : pill ? pill.left + pill.width / 2 : null
        const spot = root && slot !== 'selected' ? { node: root, offset: slot === 'caretLeft' ? 0 : 1 } : null
        const landing = x === null ? undefined : { x: verticalGoalX(x, spot) }
        if (up) ctx.focusPrev(landing)
        else ctx.focusNext(landing)
        return
      }
      // Cmd or Opt+←/→ go to that side of the pill in one press, the ends of
      // its line. Cmd+Opt is the outline's progressive expand and collapse.
      if ((k === 'ArrowLeft' || k === 'ArrowRight') && isModKey(e) && e.altKey) return
      if ((k === 'ArrowLeft' || k === 'ArrowRight') && (isModKey(e) || e.altKey) && !e.shiftKey && !readOnly) {
        e.preventDefault()
        setSlot(k === 'ArrowLeft' ? 'caretLeft' : 'caretRight')
        return
      }

      if (slot === 'selected') {
        if (k === 'ArrowLeft') {
          e.preventDefault()
          if (readOnly) (onPrevCell ?? ctx.focusPrev)()
          else setSlot('caretLeft')
          return
        }
        if (k === 'ArrowRight') {
          e.preventDefault()
          if (readOnly) (onNextCell ?? ctx.focusNext)()
          else setSlot('caretRight')
          return
        }
        if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); onDetach(); return }
        if (k === 'Enter') {
          if (onEditCanonical) { e.preventDefault(); onEditCanonical() }
          return
        }
        // Typing while selected inserts after the pill (never destroys it).
        if (typesCharacter(e)) {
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
          if (onEnterSibling) { e.preventDefault(); void onEnterSibling('right') }
          return
        }
        if (typesCharacter(e)) {
          e.preventDefault()
          if (onAddText) onAddText(e.key, 'right')
          return
        }
        return
      }

      // caretLeft
      if (k === 'ArrowRight') { e.preventDefault(); setSlot('selected'); return }
      if (k === 'ArrowLeft') { e.preventDefault(); (onPrevCell ?? ctx.focusPrev)(); return }
      if (k === 'Delete') { e.preventDefault(); setSlot('selected'); return }
      if (k === 'Enter') {
        if (onEnterSibling) { e.preventDefault(); void onEnterSibling('left') }
        return
      }
      if (typesCharacter(e)) {
        e.preventDefault()
        if (onAddText) onAddText(e.key, 'left')
      }
    },
    [slot, ctx, selectRowFrom, onAddText, onDetach, onEditCanonical, onEnterSibling, onIndent, onNextCell, onPrevCell, onMove, onAltEnter, onShiftEnter, onToggleTask, readOnly, onKeyDownFirst],
  )

  const rightCaret = slot === 'caretRight' && !readOnly ? <span className="caret-slot" data-caret-slot="" aria-hidden /> : null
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
      onDoubleClick={handleDoubleClick}
      data-readonly={readOnly ? 'true' : undefined}
      data-has-after={after !== undefined ? '' : undefined}
      data-row-pill={row ? '' : undefined}
    >
      {slot === 'caretLeft' && !readOnly && <span className="caret-slot" data-caret-slot="" aria-hidden />}
      <span
        ref={pillRef}
        className="clone-pill"
        contentEditable={false}
        data-selected={slot === 'selected' ? 'true' : undefined}
        data-tinted={tint !== undefined ? '' : undefined}
        // A clone of a file node is the file's chip, with no pill around it
        // (docs/plans/clones-pills-links.md).
        data-chip={parseSoleFileLink(content) !== null ? '' : undefined}
        style={tint !== undefined ? ({ '--pill-tint': tint } as CSSProperties) : undefined}
        dangerouslySetInnerHTML={{ __html: renderLinksHTML(content) }}
      />
      {/* A control after the pill is attached to it, so the caret right of
          the pill stands after the control and never between the two. */}
      {after === undefined && rightCaret}
      {after !== undefined && <span className="pill-widget-after" data-pill-after="">{after}</span>}
      {after !== undefined && rightCaret}
    </div>
  )
}
