import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { renderEditorHtml, setEditorContent } from '../lib/editor-dom.js'

// Window between focus and the first input event during which we'll fire
// the "editing in N places" warning. Keeps it transient — the badge
// shows briefly, then disappears even if the user keeps typing.
const CLONE_WARNING_MS = 2500

// Owns the entire clone-pill editing contract for a single row's
// contentEditable div:
//
//   - Initial seed HTML (atomic `.clone-pill` span when `isPill`, plain
//     content otherwise) for `dangerouslySetInnerHTML` at mount.
//   - Re-seed effect when `isPill` / `isEditingPill` transition.
//   - Canonical-content sync (pill's inner HTML refreshes when canonical
//     content changes elsewhere — auto-rename, history replay, etc.).
//   - `isPillSelected` state + DOM mirror to `data-selected="true"` for CSS.
//   - Pill keydown handler (5 intercepts: select-pill detach, arrow/escape,
//     Cmd-detach, adjacent select, printable char → reify-on-type) +
//     Enter routed safely through `onEnter` to avoid splitting canonical.
//   - Double-click to enter edit mode + auto-refocus on transition.
//   - Auto-exit edit mode when the block stops being a pill.
//   - "Editing in N places" badge state (armed on focus, fires once per
//     focus on first input, clears after a short window).
//
// What the hook does NOT own (consumer wires these):
//   - The detach implementation (`onDetach`) — different per surface
//     (placement detach vs property-value unbind).
//   - Reify-on-type implementation (`onReifyOnType`) — surface-specific
//     and may be undefined for surfaces that don't support it yet.
//   - Enter-on-pill split semantics (`onEnter`).
//   - Non-pill keystrokes (`delegateKeyDown`) — typically the consumer's
//     `useBlockEditor` handler.
//   - The row's `pillMode` class on the outer shell — caller passes
//     `isPill` to `BlockRowShell` itself.
export interface UsePillModeEditorProps {
  divRef: RefObject<HTMLDivElement>
  // Current pill state. Caller derives from data (e.g. `placementCount
  // + propValueRefCount > 1 && !informational`). The hook reseeds the
  // editor DOM when this transitions, but never mutates the seed input.
  isPill: boolean
  // True when the row's content is a sole link to another block (a
  // "sole-link wrapper" — the block is data-wise a singleton wrapper,
  // not a real clone, but visually it represents the link target). The
  // hook treats it like a pill for keyboard gestures (atomic selection
  // via arrow keys, two-step Backspace/Delete) but does NOT re-seed
  // the DOM — the existing `.inline-link` span already IS the atomic
  // unit. CSS class on the row dresses the inline-link to look like a
  // real clone-pill. Transitions are purely visual and instant; no
  // data migration here (that runs on blur via the existing
  // convert_to_clone path in `handleBlur`).
  isVirtualPill?: boolean
  // Canonical block text — what the pill displays as its label and what
  // the editable mode opens with. The hook re-renders the pill's inner
  // HTML when this changes (and we're not currently in edit mode).
  blockContent: string
  // Count surfaced in the "editing in N places" badge. Caller chooses
  // — typically `placementCount` for outline rows and a derived
  // `renderingCount` for property-value rows.
  warningCount: number
  // Detach gesture: Cmd/Ctrl+Backspace on the pill, OR second-press
  // Backspace/Delete on a selected pill. Differs per surface — outline
  // rows detach the placement (potentially trashing the block);
  // property-value rows unbind the value from the property.
  onDetach: () => void | Promise<void>
  // Optional. Called when the user types a printable character with
  // caret-adjacent to the pill. The surface is responsible for the
  // reify gesture (create wrapper, insert char, refocus). When not
  // supplied, the typed character is swallowed — the user must
  // double-click to enter edit mode before typing.
  onReifyOnType?: (char: string, side: 'left' | 'right') => void | Promise<void>
  // Optional. Called when the user presses Enter on a pill row. The
  // (head, tail) pair lets the caller create a safe sibling without
  // splitting the canonical content. When not supplied, Enter falls
  // through to `delegateKeyDown`. The caller is responsible for
  // focusing the newly-created sibling — the hook only chooses the
  // head/tail split based on caret side.
  onEnter?: (head: string, tail: string) => void
  // Fallback for non-pill keystrokes (Tab, ArrowUp/Down, etc.) — and
  // for printable chars with modifier (Cmd+B, etc.). Typically the
  // consumer's `useBlockEditor` handler.
  delegateKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void
}

export interface UsePillModeEditorReturn {
  // True when the pill is showing as an atomic span (i.e. `isPill && !isEditingPill`).
  // Drives the keydown dispatch in the caller's JSX.
  pillModeActive: boolean
  // True while the user is editing the canonical content (after a
  // double-click on the pill). Caller can use this to suppress
  // navigation / decoration on the row, or expose an `is-pill-editing`
  // row class.
  isEditingPill: boolean
  // True when the pill is selected as a unit (between caret-adjacent
  // and the next gesture that consumes the selection). Caller may
  // want this for cursor / focus behavior; the hook already mirrors
  // it to the DOM via a `data-selected="true"` attribute on the pill.
  isPillSelected: boolean
  // Mount-time seed for `dangerouslySetInnerHTML`. Wrapped in an
  // atomic `.clone-pill` span when `isPill` at mount, otherwise the
  // normal `renderEditorHtml` output. The seed value is frozen at
  // mount; later `isPill` transitions are handled by the re-seed
  // effect — caller does NOT need to do anything special on transition.
  initialEditorHtml: { __html: string }
  // Wire to the editor's `onKeyDown` when `pillModeActive` is true.
  // Falls back to `delegateKeyDown` for keys the pill doesn't intercept.
  handlePillKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void
  // Wire to the editor's `onDoubleClick`. Enters edit mode when in
  // pill mode; no-op otherwise.
  handlePillDoubleClick: () => void
  // Wire on focus. Arms the warning badge for the *next* input event
  // — the badge appears once per focus session.
  armCloneWarning: () => void
  // Wire on input. Fires the warning badge if armed, then auto-clears
  // it after `CLONE_WARNING_MS`.
  tickCloneWarning: () => void
  // True while the badge should render. Caller renders the badge as
  // its own JSX so it can place it however the surface prefers.
  showCloneEditWarning: boolean
  // Clears `isEditingPill` + `isPillSelected`. Caller should call this
  // from its blur handler so a blurred clone never stays in edit /
  // selected state.
  resetOnBlur: () => void
}

export function usePillModeEditor({
  divRef,
  isPill,
  isVirtualPill = false,
  blockContent,
  warningCount,
  onDetach,
  onReifyOnType,
  onEnter,
  delegateKeyDown,
}: UsePillModeEditorProps): UsePillModeEditorReturn {
  const [isEditingPill, setIsEditingPill] = useState(false)
  // The clone-pill behaves as a single atomic object the caret can step
  // PAST, never INTO. Selection is the intermediate state between
  // "caret-left-of-pill" and "caret-right-of-pill" reached via arrow
  // keys (or by pressing Backspace/Delete adjacent to the pill, which
  // are treated as arrow movements on first press). Second press of
  // Backspace/Delete on a selected pill detaches the placement.
  const [isPillSelected, setIsPillSelected] = useState(false)
  // Pill mode applies to BOTH data-driven clone pills (`isPill`) AND
  // visual sole-link wrappers (`isVirtualPill`). Either way the editor
  // routes keyboard gestures through the pill handler — arrow keys
  // select the atomic unit, two-step Backspace/Delete detaches.
  const pillModeActive = (isPill || isVirtualPill) && !isEditingPill

  // Seed the contentEditable's HTML once on mount. The object identity
  // must stay stable across renders or React would re-apply
  // dangerouslySetInnerHTML on every render — that wipes the live DOM
  // mid-typing and resets the caret to the start.
  //
  // Pill rows wrap the canonical content in a `.clone-pill` atomic span.
  // The span is `contenteditable=false`, so the caret can never enter
  // it. Zero-width text nodes flank the pill on BOTH sides so the caret
  // can anchor on editable text immediately before or after the atomic
  // span. Without the leading ZWSP, WebKit renders the "caret-left"
  // cursor at the pill's first content character (visually inside the
  // outline); the leading ZWSP gives it a real text-node anchor to
  // land on. `serializeEditorDOM` strips ZWSPs, so canonical content
  // stays clean.
  const [initialEditorHtml] = useState(() => ({
    __html: isPill
      ? `​<span class="clone-pill" contenteditable="false">${renderEditorHtml(blockContent)}</span>​`
      : renderEditorHtml(blockContent),
  }))

  // When the row stops being any kind of pill (rendering count dropped
  // back to 1, or content stopped being a sole link), exit any open
  // edit-mode silently and clear pill selection.
  useEffect(() => {
    const isAnyPill = isPill || isVirtualPill
    if (!isAnyPill && isEditingPill) setIsEditingPill(false)
    if (!isAnyPill || isEditingPill) setIsPillSelected(false)
  }, [isPill, isVirtualPill, isEditingPill])

  // Mirror isPillSelected onto the DOM as a data attribute so CSS can
  // light up the selected state. Effect runs whenever isPillSelected
  // changes or the pill span swap (re-seed) happens. Real clone pills
  // wrap content in `.clone-pill`; virtual pills are dressed-up
  // `.inline-link` spans. Either way the dataset selector works.
  useEffect(() => {
    const root = divRef.current
    if (!root) return
    const pill = root.querySelector(
      isVirtualPill ? '.inline-link[data-link-id]' : '.clone-pill'
    ) as HTMLSpanElement | null
    if (!pill) return
    if (isPillSelected) pill.dataset.selected = 'true'
    else delete pill.dataset.selected
  }, [isPillSelected, isPill, isVirtualPill, isEditingPill, blockContent, divRef])

  // After the user double-clicks a pill, React swaps contentEditable=true
  // on next render — refocus so the editor receives subsequent keystrokes.
  useEffect(() => {
    if (isEditingPill && divRef.current) divRef.current.focus()
  }, [isEditingPill, divRef])

  // Re-seed the editor's DOM on pill-state transitions post-mount. Initial
  // mount is handled by dangerouslySetInnerHTML (initialEditorHtml above);
  // this effect catches later transitions:
  //   - clone demoted to singleton (renderingCount drops to 1) → unwrap.
  //   - singleton promoted to clone → wrap.
  //   - edit mode entered (double-click on pill) → unwrap so the canonical
  //     content is freely editable.
  //   - edit mode exited (blur) → wrap again.
  // Skip the initial render (the seed already populated the DOM) via a ref.
  // Deliberately excludes `blockContent` from deps: in edit mode the
  // canonical content updates as the user types, and re-seeding mid-typing
  // would wipe their in-progress edits. The clone-pill content sync
  // effect below handles canonical-changed-elsewhere updates in pill
  // non-edit mode.
  const isFirstSeedRender = useRef(true)
  useEffect(() => {
    if (isFirstSeedRender.current) {
      isFirstSeedRender.current = false
      return
    }
    const el = divRef.current
    if (!el) return
    if (isPill && !isEditingPill) {
      el.innerHTML = `​<span class="clone-pill" contenteditable="false">${renderEditorHtml(blockContent)}</span>​`
    } else {
      setEditorContent(el, blockContent)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPill, isEditingPill])

  // When the canonical's content changes elsewhere (auto-rename from
  // another clone, user edited the canonical in its hoisted view, …),
  // the clone-pill's inner HTML needs to refresh so this row reflects
  // the new label. Skip in edit mode — typing in this row mutates
  // block.content via the autosave path, and re-seeding mid-edit would
  // wipe the user's in-progress edits.
  useEffect(() => {
    if (!isPill) return
    if (isEditingPill) return
    const pillSpan = divRef.current?.querySelector('.clone-pill') as HTMLSpanElement | null
    if (!pillSpan) return
    const desired = renderEditorHtml(blockContent)
    if (pillSpan.innerHTML !== desired) pillSpan.innerHTML = desired
  }, [blockContent, isPill, isEditingPill, divRef])

  // Stable handler identity: stash callbacks in a ref so handlePillKeyDown's
  // identity stays stable across re-renders even when the consumer's
  // callbacks change. Same pattern useBlockEditor uses.
  const callbacksRef = useRef({ onDetach, onReifyOnType, onEnter, delegateKeyDown })
  useEffect(() => {
    callbacksRef.current = { onDetach, onReifyOnType, onEnter, delegateKeyDown }
  })

  const handlePillDoubleClick = useCallback(() => {
    if (!isPill) return
    setIsEditingPill(true)
  }, [isPill])

  const handlePillKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const el = divRef.current
      if (!el) return
      // Real clone pills are `.clone-pill` spans (wrapped at seed time).
      // Virtual pills (sole-link wrappers) are bare `.inline-link` spans
      // — the renderEditorHtml output for `[[id:X][label]]` content.
      // Prefer the real pill if both exist (defensive — shouldn't happen).
      const pill = el.querySelector('.clone-pill')
        ?? (isVirtualPill ? el.querySelector('.inline-link[data-link-id]') : null)
      const caretIsAtPillLeft = (): boolean => {
        if (!pill) return false
        const sel = window.getSelection()
        if (!sel || sel.rangeCount === 0) return false
        const range = sel.getRangeAt(0)
        if (!range.collapsed) return false
        const pillRange = document.createRange()
        pillRange.selectNode(pill)
        // cursor is left of pill iff its start position is ≤ pill's start.
        return range.compareBoundaryPoints(Range.START_TO_START, pillRange) <= 0
      }
      const setCaretAtPillSide = (side: 'left' | 'right'): void => {
        if (!pill) return
        const parent = pill.parentNode
        if (!parent) return
        const sel = window.getSelection()
        if (!sel) return
        // Caret-position rendering around an atomic inline element is
        // asymmetric in WebKit:
        //   - A caret "immediately AFTER" the pill renders past its right
        //     margin (in the gap) — fine.
        //   - A caret "immediately BEFORE" the pill (offset-after the
        //     leading text node, OR a child-boundary range) gets SNAPPED
        //     to the pill's content-start — visually INSIDE the outline.
        // So for the LEFT side we anchor at offset 0 of a ZWSP that sits
        // immediately before the pill: "before the ZWSP" is NOT
        // "immediately before the pill", so WebKit renders it at the
        // ZWSP's position (the left gap) instead of snapping inside.
        // ZWSPs are stripped by serializeEditorDOM, so canonical content
        // stays clean.
        const isZwspNode = (n: ChildNode | null): boolean =>
          n != null
          && n.nodeType === Node.TEXT_NODE
          && (n as Text).data.replace(/​/g, '').length === 0
          && (n as Text).data.length > 0
        const range = document.createRange()
        if (side === 'left') {
          let zwsp = pill.previousSibling
          if (!isZwspNode(zwsp)) {
            zwsp = document.createTextNode('​')
            parent.insertBefore(zwsp, pill)
          }
          range.setStart(zwsp as Text, 0)
        } else {
          let next = pill.nextSibling
          if (!next || next.nodeType !== Node.TEXT_NODE) {
            next = document.createTextNode('​')
            if (pill.nextSibling) parent.insertBefore(next, pill.nextSibling)
            else parent.appendChild(next)
          }
          range.setStart(next, 0)
        }
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
      }

      const { onDetach, onReifyOnType, onEnter, delegateKeyDown } = callbacksRef.current

      // 1 + 2: pill currently selected.
      if (isPillSelected) {
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          void onDetach()
          return
        }
        if (e.key === 'ArrowRight' || e.key === 'Escape') {
          e.preventDefault()
          setIsPillSelected(false)
          setCaretAtPillSide('right')
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          setIsPillSelected(false)
          setCaretAtPillSide('left')
          return
        }
        // Any other key (including printable): un-select and fall through.
        setIsPillSelected(false)
      }

      // 3: Cmd/Ctrl + Backspace/Delete → immediate detach.
      if ((e.key === 'Backspace' || e.key === 'Delete') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        void onDetach()
        return
      }

      // 4: arrow / backspace / delete adjacent to pill → select.
      if (e.key === 'Backspace' && !caretIsAtPillLeft()) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'Delete' && caretIsAtPillLeft()) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'ArrowRight' && caretIsAtPillLeft()) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'ArrowLeft' && !caretIsAtPillLeft()) {
        // Plain ArrowLeft at right of pill: select. (Not at left of pill —
        // that would move to prev row, handled below.)
        e.preventDefault()
        setIsPillSelected(true)
        return
      }

      // Enter on a pill row must NOT split the canonical content
      // (which would propagate to every other rendering of the block).
      // Route through the caller's `onEnter` with safe head/tail values
      // so it creates a sibling instead. The cursor's side determines
      // whether the sibling lands above or below.
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        onEnter
      ) {
        e.preventDefault()
        if (caretIsAtPillLeft()) {
          // Empty sibling above; consumer's onEnter focuses it (now
          // unified behavior across all row kinds — Enter at offset 0
          // always moves focus to the new empty row).
          onEnter('', blockContent)
        } else {
          // Empty sibling below; same — consumer focuses the new row.
          onEnter(blockContent, '')
        }
        return
      }

      if (e.key.length !== 1) {
        // Non-printable key we didn't intercept — delegate to the main
        // editor keydown handler so Tab/Arrow up-down/Cmd-arrow/etc.
        // still work. Without this, the browser's native handling kicks
        // in for unhandled keys (Enter inserts a <br>, Tab inserts a
        // tab character, …) and corrupts the pill row's DOM.
        delegateKeyDown(e)
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) {
        // Printable char with modifier — also delegate (e.g. Cmd+B).
        delegateKeyDown(e)
        return
      }
      // 5: Printable character. Branches by pill kind:
      //
      // - Virtual pill (sole-link wrapper): the wrapper W already
      //   exists; typing a char just inserts it inline via native
      //   contentEditable. After insertion, the row's content is no
      //   longer a sole link, so the caller flips `isVirtualPill` off
      //   on the next render → CSS class drops, the inline-link
      //   reverts to its regular look. No reify needed.
      // - Real clone pill: reify via the consumer-supplied callback
      //   (creates a wrapper W, retargets the placement). The typed
      //   char lands in W, not in the canonical.
      // - Real clone pill with NO reify callback: swallow the char so
      //   typing doesn't silently mutate canonical content. The user
      //   must double-click to enter edit mode first.
      if (isVirtualPill && !isPill) {
        // Controlled insertion with auto-space, mirroring the real-clone
        // reify path: the typed char detaches from the pill by a single
        // space, and the caret lands right after the char. The wrapper
        // already exists, so no reify — just splice a text node beside
        // the inline-link and re-run the input path so autosave +
        // virtual-pill recompute fire (content stops being a sole link
        // → row reverts to regular link+text on this keystroke).
        if (!pill || !pill.parentNode) {
          delegateKeyDown(e)
          return
        }
        e.preventDefault()
        const side: 'left' | 'right' = caretIsAtPillLeft() ? 'left' : 'right'
        const inserted = side === 'left' ? e.key + ' ' : ' ' + e.key
        const textNode = document.createTextNode(inserted)
        if (side === 'left') {
          pill.parentNode.insertBefore(textNode, pill)
        } else if (pill.nextSibling) {
          pill.parentNode.insertBefore(textNode, pill.nextSibling)
        } else {
          pill.parentNode.appendChild(textNode)
        }
        const sel = window.getSelection()
        if (sel) {
          const range = document.createRange()
          // left "x ": caret after the char (offset 1, before the space)
          // right " x": caret at the end (offset 2, after the char)
          range.setStart(textNode, side === 'left' ? 1 : 2)
          range.collapse(true)
          sel.removeAllRanges()
          sel.addRange(range)
        }
        el.dispatchEvent(new Event('input', { bubbles: true }))
        return
      }
      if (!onReifyOnType) {
        e.preventDefault()
        return
      }
      const side: 'left' | 'right' = caretIsAtPillLeft() ? 'left' : 'right'
      e.preventDefault()
      void onReifyOnType(e.key, side)
    },
    [divRef, isPillSelected, blockContent, isPill, isVirtualPill],
  )

  // "Editing in N places" hint shown briefly when the user starts typing
  // in a clone. Armed on focus, fires once on the first input event of
  // that editing session, and self-clears after a short window.
  const [showCloneEditWarning, setShowCloneEditWarning] = useState(false)
  const cloneWarningTimerRef = useRef<number | null>(null)
  const cloneWarningArmedRef = useRef(false)
  useEffect(() => () => {
    if (cloneWarningTimerRef.current !== null) {
      window.clearTimeout(cloneWarningTimerRef.current)
    }
  }, [])

  const armCloneWarning = useCallback(() => {
    cloneWarningArmedRef.current = warningCount > 1
  }, [warningCount])

  const tickCloneWarning = useCallback(() => {
    if (!cloneWarningArmedRef.current) return
    if (warningCount <= 1) return
    cloneWarningArmedRef.current = false
    setShowCloneEditWarning(true)
    if (cloneWarningTimerRef.current !== null) {
      window.clearTimeout(cloneWarningTimerRef.current)
    }
    cloneWarningTimerRef.current = window.setTimeout(() => {
      setShowCloneEditWarning(false)
      cloneWarningTimerRef.current = null
    }, CLONE_WARNING_MS)
  }, [warningCount])

  const resetOnBlur = useCallback(() => {
    setIsEditingPill(false)
    setIsPillSelected(false)
  }, [])

  return {
    pillModeActive,
    isEditingPill,
    isPillSelected,
    initialEditorHtml,
    handlePillKeyDown,
    handlePillDoubleClick,
    armCloneWarning,
    tickCloneWarning,
    showCloneEditWarning,
    resetOnBlur,
  }
}
