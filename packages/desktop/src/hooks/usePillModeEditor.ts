import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { renderEditorHtml, serializeEditorDOM } from '../lib/editor-dom.js'
import { isModKey, typesCharacter } from '../lib/keys.js'
import { CLONE_WARNING_HOLD_MS, MOTION } from '../lib/motion.js'

// How long the "editing in N places" warning stays mounted: its hold, then
// its fade out, which the badge's CSS runs on the same numbers. Keeps it
// transient — the badge shows briefly, then disappears even if the user
// keeps typing.
const CLONE_WARNING_MS = CLONE_WARNING_HOLD_MS + MOTION.flow * 1000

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
  // + propValueRefCount > 1 && decoration.pillable`). The hook reseeds the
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
  // A code block's editor (C3): its seed is the code as text.
  code?: boolean
  // A formula row's editor (FX2) draws no formula in a sentence: its braces are its own (FX5 2.7).
  formulas?: boolean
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
  // Optional. `#` typed on a row that holds nothing but the pill. The user
  // means to tag the block the pill stands for, so this takes precedence
  // over reify (which would tag a new wrapper) and over native insertion
  // on a virtual pill (which would tag the link block itself).
  onTagKey?: () => void
  // Optional. Called when the user presses Enter on a pill row. The
  // (head, tail) pair lets the caller create a safe sibling without
  // splitting the canonical content. When not supplied, Enter falls
  // through to `delegateKeyDown`. The caller is responsible for
  // focusing the newly-created sibling — the hook only chooses the
  // head/tail split based on caret side.
  onEnter?: (head: string, tail: string) => void | Promise<void>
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
  // pill mode; no-op otherwise. A double-click's point puts the caret under
  // the pointer once the editor shows (your note, 2026-11-18).
  handlePillDoubleClick: (at?: { x: number; y: number }) => void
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
  code = false,
  formulas = true,
  warningCount,
  onDetach,
  onReifyOnType,
  onTagKey,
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

  // Seed the contentEditable's HTML each time the editor element is
  // created, and keep it stable while it lives: a changed seed would make
  // React re-apply dangerouslySetInnerHTML, which wipes the live DOM
  // mid-typing and resets the caret to the start.
  //
  // The editor is a new element each time it comes back from a resting
  // pill (a clone down to one rendering, or a double-click into edit mode),
  // and the text may have changed while it was a pill. A seed taken once,
  // at the row's first mount, brought that old text back: a row created
  // empty, tagged (a pill, filed in the Library) and untagged came back
  // blank, and its blur saved the blank and trashed the node.
  //
  // Always seed as plain renderEditorHtml. Real clones in their resting
  // state are rendered by PillWidget (not the editor), and clones in
  // edit mode want unwrapped canonical content — so the editor never
  // needs the .clone-pill wrap.
  const editorShown = !(isPill && !isEditingPill)
  const [seed, setSeed] = useState(() => ({
    shown: editorShown,
    html: { __html: renderEditorHtml(blockContent, { code, formulas }) },
  }))
  if (seed.shown !== editorShown) {
    setSeed({
      shown: editorShown,
      html: editorShown ? { __html: renderEditorHtml(blockContent, { code, formulas }) } : seed.html,
    })
  }
  const initialEditorHtml = seed.html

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
    const pill = root.querySelector<HTMLSpanElement>(
      isVirtualPill ? '.inline-link[data-link-id]' : '.clone-pill'
    )
    if (!pill) return
    if (isPillSelected) pill.dataset.selected = 'true'
    else delete pill.dataset.selected
  }, [isPillSelected, isPill, isVirtualPill, isEditingPill, blockContent, divRef])

  // After the user double-clicks a pill, React swaps contentEditable=true
  // on next render — refocus so the editor receives subsequent keystrokes.
  // The text stands where the pill drew it, so the point a double-click
  // pressed finds the same letter in the editor.
  useEffect(() => {
    const el = divRef.current
    if (!isEditingPill || !el) return
    el.focus()
    const at = caretAt.current
    caretAt.current = null
    const spot = at === null ? null : document.caretRangeFromPoint(at.x, at.y)
    if (spot === null || !el.contains(spot.startContainer)) return
    window.getSelection()?.collapse(spot.startContainer, spot.startOffset)
  }, [isEditingPill, divRef])

  // (Removed in phase 5) Two effects used to re-seed the editor DOM on
  // pill-state transitions and sync the .clone-pill span's innerHTML
  // when canonical content changed elsewhere. Both were tied to the
  // editor owning the resting-clone look (.clone-pill span inside the
  // contentEditable). PillWidget owns that now, so the editor only ever
  // mounts for: (a) non-pill rows, or (b) clones in edit mode — neither
  // of which wants a wrapped .clone-pill span. The dangerouslySetInnerHTML
  // seed (always plain renderEditorHtml) handles the mount; canonical
  // updates while the editor is open go through the autosave / typing
  // path, not a separate DOM sync.

// Stable handler identity: stash callbacks in a ref so handlePillKeyDown's
  // identity stays stable across re-renders even when the consumer's
  // callbacks change. Same pattern useBlockEditor uses.
  const callbacksRef = useRef({ onDetach, onReifyOnType, onTagKey, onEnter, delegateKeyDown })
  useEffect(() => {
    callbacksRef.current = { onDetach, onReifyOnType, onTagKey, onEnter, delegateKeyDown }
  })

  const caretAt = useRef<{ x: number; y: number } | null>(null)
  const handlePillDoubleClick = useCallback((at?: { x: number; y: number }) => {
    if (!isPill) return
    caretAt.current = at ?? null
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
      // The caret is on `side` of the pill with nothing between them but the
      // zero-width anchor that holds a caret beside a pill. A row that trims
      // to a sole link runs as a pill with spaces around it, and a space
      // between the caret and the pill is still text: the key takes it
      // first, as in any row.
      const caretBesidePill = (side: 'left' | 'right'): boolean => {
        const sel = window.getSelection()
        if (!pill || !sel || sel.rangeCount === 0 || !sel.isCollapsed) return false
        if (caretIsAtPillLeft() !== (side === 'left')) return false
        const range = sel.getRangeAt(0)
        const between = document.createRange()
        if (side === 'left') {
          between.setStart(range.startContainer, range.startOffset)
          between.setEndBefore(pill)
        } else {
          between.setStartAfter(pill)
          between.setEnd(range.startContainer, range.startOffset)
        }
        return between.toString().replaceAll('\u200B', '') === ''
      }
      const setCaretAtPillSide = (side: 'left' | 'right'): void => {
        if (!pill) return
        const sel = window.getSelection()
        if (!sel) return
        const range = document.createRange()
        if (side === 'left') range.setStartBefore(pill)
        else range.setStartAfter(pill)
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
      }

      const { onDetach, onReifyOnType, onTagKey, onEnter, delegateKeyDown } = callbacksRef.current

      // Cmd or Opt+←/→ move natively, with no stop on the pill: to the ends
      // of the line, or by a word, the pill counting as one. From a selected
      // pill, to its side. Cmd+Opt is the outline's progressive expand and
      // collapse, at the window.
      if (pill && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (isModKey(e) || e.altKey) && !e.shiftKey) {
        if (isModKey(e) && e.altKey) {
          e.preventDefault()
          return
        }
        if (isPillSelected) {
          e.preventDefault()
          setIsPillSelected(false)
          setCaretAtPillSide(e.key === 'ArrowLeft' ? 'left' : 'right')
        }
        return
      }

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

      // 3: Cmd+Shift+Backspace/Delete → detach, as it deletes a row from the
      // editor. Plain Cmd+Backspace deletes to the start of the line, as in
      // text: the pill, when the caret is to its right. Cmd+Delete, to the
      // end: the pill, from its left.
      if ((e.key === 'Backspace' || e.key === 'Delete') && isModKey(e)) {
        e.preventDefault()
        const left = caretIsAtPillLeft()
        if (e.shiftKey || (e.key === 'Backspace' ? !left : left)) void onDetach()
        return
      }

      // 4: arrow / backspace / delete right against the pill → select.
      // With text between, the key falls through to the editor below and
      // deletes or moves by a character.
      if (e.key === 'Backspace' && caretBesidePill('right')) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'Delete' && caretBesidePill('left')) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'ArrowRight' && caretBesidePill('left')) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'ArrowLeft' && caretBesidePill('right')) {
        // ArrowLeft right of the pill: select. (Left of it, the key moves to
        // the prev row, handled below.)
        e.preventDefault()
        setIsPillSelected(true)
        return
      }

      // Enter on a pill row must NOT split the canonical content
      // (which would propagate to every other rendering of the block).
      // Route through the caller's `onEnter` with safe head/tail values
      // so it creates a sibling instead. The cursor's side determines
      // whether the sibling lands above or below. A virtual pill's text is
      // its editor's: its list may not have been read since the link went in,
      // and the text from before would be written over it (backlog #2465).
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        onEnter
      ) {
        e.preventDefault()
        const text = isPill ? blockContent : serializeEditorDOM(el)
        if (caretIsAtPillLeft()) {
          // Empty sibling above; consumer's onEnter focuses it (now
          // unified behavior across all row kinds — Enter at offset 0
          // always moves focus to the new empty row).
          void onEnter('', text)
        } else {
          // Empty sibling below; same — consumer focuses the new row.
          void onEnter(text, '')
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
      if (!typesCharacter(e)) {
        // Printable char with modifier — also delegate (e.g. Cmd+B). Option
        // on the Mac makes characters (`@` on a Portuguese layout): typing.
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
        // Virtual pill = a sole-link wrapper dressed to look like a pill.
        // The wrapper already exists, so there's nothing to reify — let
        // the keystroke fall through to native insertion. As soon as the
        // content stops being a sole link the caller flips
        // `isVirtualPill` off and the row reverts to regular link+text.
        // `#` too: the editor's own tag query opens, and the caller tags
        // the link's target. Opening the pill's query here moved focus out
        // of the editor, and a lone mention left behind was converted on
        // that blur (a mention just made, 2026-09-27).
        delegateKeyDown(e)
        return
      }
      if (e.key === '#' && onTagKey) {
        e.preventDefault()
        onTagKey()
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
