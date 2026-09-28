import { createContext, useCallback, useContext, useRef } from 'react'
import { setCursorAt } from '../lib/cursor.js'
import { setCursorAtEnd } from '../lib/editor-dom.js'

export interface EditorInfo {
  el: HTMLDivElement
  blockId: string
}

interface OutlinerContextValue {
  // focusFn receives an optional caret column. When provided (and the
  // target is an editor) the caret lands at that visible offset; otherwise
  // it falls back to the existing caret-at-end behavior.
  registerBlock: (blockId: string, focusFn: (col?: number) => void) => void
  unregisterBlock: (blockId: string) => void
  // col: if the target is mounted, fires the focusFn immediately with col.
  // If not yet mounted, the col is stashed and applied when registerBlock
  // matches the pending request (during the wrapper's first mount post-reify).
  requestFocus: (blockId: string, col?: number) => void
  // For structural moves (Tab/Shift+Tab): the block unmounts from one parent and
  // remounts under another, so the current focusMap entry is stale. This bypasses
  // the focusMap check and sets pendingFocus unconditionally so the newly-mounted
  // component picks it up in registerBlock.
  forcePendingFocus: (blockId: string, col?: number) => void
  // Returns true if the given block is in the middle of a structural move
  // (Tab/Shift+Tab). Used by handleBlur to suppress auto-trash — the per-instance
  // isProcessing ref doesn't survive unmount/remount, but this context-level set does.
  isBlockMoving: (blockId: string) => boolean
  // While a marquee-action (multi-move / multi-delete) is in flight, blocks may
  // briefly blur as React reconciles the new DOM. Without this gate, handleBlur
  // would auto-trash empty blocks or convert sole-link blocks to clones —
  // duplicating placements on every action. Wrap the action in
  // runWithBlurSuppressed and handleBlur returns early.
  isBlurSuppressed: () => boolean
  runWithBlurSuppressed: <T>(fn: () => Promise<T>) => Promise<T>
  // col: optional character offset to restore after navigating. Spec §11.3.
  focusPrev: (col?: number) => void
  focusNext: (col?: number) => void
  // The row `focusNext` would land on, without moving: null when there is
  // none below.
  peekNext: () => HTMLDivElement | null
  // Land at the end of the nearest row of `blockId` above `from`, in document
  // order: the row whose Properties hold `from`. The required-field prompt's
  // Escape uses it (Stage 6). A row's editor, a clone's pill and a hoisted
  // title are all rows here.
  focusRowBefore: (blockId: string, from: Element) => void
  // Look up adjacent editors by DOM order — used by merge operations.
  getPrevEditorInfo: (blockId: string) => EditorInfo | null
  getNextEditorInfo: (blockId: string) => EditorInfo | null
  // The outline's canvas. A hoisted search node holds its results while
  // the user works anywhere on it (`useSearchResults`).
  containerRef: React.RefObject<HTMLDivElement | null>
}

const OutlinerContext = createContext<OutlinerContextValue>({
  registerBlock: () => {},
  unregisterBlock: () => {},
  requestFocus: () => {},
  forcePendingFocus: () => {},
  isBlockMoving: () => false,
  isBlurSuppressed: () => false,
  runWithBlurSuppressed: async (fn) => fn(),
  focusPrev: () => {},
  focusNext: () => {},
  peekNext: () => null,
  focusRowBefore: () => {},
  getPrevEditorInfo: () => null,
  getNextEditorInfo: () => null,
  containerRef: { current: null },
})

export function useOutlinerContext() {
  return useContext(OutlinerContext)
}

// Focusable rows for keyboard navigation: contentEditable editors AND
// non-editable pill widgets (resting clone / sole-link rows). Both carry
// `data-block-id`; the widget additionally carries `data-pill-widget`. The
// hoisted title is one too (`data-title-row`), first in document order, so
// ArrowUp from the first row reaches it. So is the + of an empty outline
// (`data-row-stop`), so ArrowDown from a childless title has somewhere to go.
const FOCUSABLE = '[contenteditable="true"][data-block-id], [data-pill-widget][data-block-id], [data-row-stop]'

function getFocusables(container: HTMLDivElement): HTMLDivElement[] {
  return Array.from(container.querySelectorAll<HTMLDivElement>(FOCUSABLE))
}

/**
 * The rows either side of focus, as indexes into `focusables`. Focus is
 * usually on a row; it can also be on something in the outline that is not
 * one — the + row of a field whose last value was just removed — and then its
 * neighbours are the rows around it in document order. Null when focus is
 * outside the outline.
 */
function rowsAround(container: HTMLElement, focusables: HTMLDivElement[]): { prev: number; next: number } | null {
  const active = document.activeElement
  if (!active || !container.contains(active)) return null
  const at = focusables.findIndex((el) => el === active || el.contains(active))
  if (at >= 0) return { prev: at - 1, next: at + 1 }
  const after = focusables.findIndex(
    (el) => (el.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING) !== 0,
  )
  const next = after < 0 ? focusables.length : after
  return { prev: next - 1, next }
}

/** The editor or pill widget of one row, given the row element. */
export function rowFocusable(row: Element): HTMLDivElement | null {
  return row.querySelector<HTMLDivElement>(FOCUSABLE)
}

/**
 * Land on a row's editor or pill from one side: an editor takes the caret at
 * that edge, a pill the matching drawn-caret slot. For a caller that holds
 * the element itself, where `focusPrev` / `focusNext` only know a direction
 * of travel from whatever has focus now.
 */
export function focusRowEdge(target: HTMLDivElement, side: 'left' | 'right'): void {
  if (target.isContentEditable) {
    target.focus()
    if (side === 'right') setCursorAtEnd(target)
    else setCursorAt(target, 0)
  } else {
    target.dataset.enterSlot = side
    target.focus()
  }
}

export function OutlinerProvider({
  children,
  containerRef,
}: {
  children: React.ReactNode
  containerRef: React.RefObject<HTMLDivElement | null>
}) {
  const focusMap = useRef<Map<string, (col?: number) => void>>(new Map())
  const pendingFocus = useRef<string | null>(null)
  // Paired with pendingFocus: a caret column to apply when the pending
  // block finally registers. Used by reify-on-type to land the caret at a
  // known offset (e.g. right after the typed prepend char) atomically with
  // the focusFn invocation — replacing the brittle double-rAF dance.
  const pendingFocusCol = useRef<number | null>(null)
  // Tracks blocks currently in a structural move (Tab/Shift+Tab). Persists
  // across instance unmount/remount so handleBlur on either old or new instance
  // can suppress auto-trash.
  const movingBlocks = useRef<Set<string>>(new Set())

  const registerBlock = useCallback((blockId: string, focusFn: (col?: number) => void) => {
    focusMap.current.set(blockId, focusFn)
    if (pendingFocus.current === blockId) {
      pendingFocus.current = null
      const col = pendingFocusCol.current ?? undefined
      pendingFocusCol.current = null
      // Use the closure directly rather than a focusMap lookup so that a
      // subsequent unregisterBlock call (from the old instance's cleanup
      // running after this registration) cannot delete this entry and
      // prevent focus from being set on the newly-mounted instance.
      setTimeout(() => {
        focusFn(col)
        // Clear the moving flag after focus is restored — the block has
        // successfully remounted and received focus.
        movingBlocks.current.delete(blockId)
      }, 0)
    }
  }, [])

  const unregisterBlock = useCallback((blockId: string) => {
    focusMap.current.delete(blockId)
  }, [])

  const requestFocus = useCallback((blockId: string, col?: number) => {
    const fn = focusMap.current.get(blockId)
    if (fn) {
      requestAnimationFrame(() => fn(col))
    } else {
      pendingFocus.current = blockId
      pendingFocusCol.current = col ?? null
    }
  }, [])

  const forcePendingFocus = useCallback((blockId: string, col?: number) => {
    pendingFocus.current = blockId
    pendingFocusCol.current = col ?? null
    movingBlocks.current.add(blockId)
  }, [])

  const isBlockMoving = useCallback((blockId: string) => {
    return movingBlocks.current.has(blockId)
  }, [])

  const blurSuppressDepth = useRef(0)

  const isBlurSuppressed = useCallback(() => blurSuppressDepth.current > 0, [])

  const runWithBlurSuppressed = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    blurSuppressDepth.current += 1
    try {
      return await fn()
    } finally {
      blurSuppressDepth.current -= 1
    }
  }, [])

  // Focus a navigation target. Editors get the caret positioned via
  // setCursorAt; pill widgets get a `data-enter-slot` hint (set BEFORE
  // focus so their onFocus reads it) telling them which side we arrived
  // from, then land in the matching caret slot.
  const focusTarget = (target: HTMLDivElement, col: number | undefined, enterSlot: 'left' | 'right') => {
    if (target.isContentEditable) {
      target.focus()
      if (col !== undefined) requestAnimationFrame(() => setCursorAt(target, col))
    } else {
      target.dataset.enterSlot = enterSlot
      target.focus()
    }
  }

  const focusPrev = useCallback(
    (col?: number) => {
      if (!containerRef.current) return
      const focusables = getFocusables(containerRef.current)
      const around = rowsAround(containerRef.current, focusables)
      const target = around ? focusables[around.prev] : undefined
      // Moving UP — we enter the target from below → its right edge.
      if (target) focusTarget(target, col, 'right')
    },
    [containerRef],
  )

  const focusNext = useCallback(
    (col?: number) => {
      if (!containerRef.current) return
      const focusables = getFocusables(containerRef.current)
      const around = rowsAround(containerRef.current, focusables)
      const target = around ? focusables[around.next] : undefined
      // Moving DOWN — we enter the target from above → its left edge.
      if (target) focusTarget(target, col, 'left')
    },
    [containerRef],
  )

  const peekNext = useCallback((): HTMLDivElement | null => {
    if (!containerRef.current) return null
    const focusables = getFocusables(containerRef.current)
    const around = rowsAround(containerRef.current, focusables)
    return (around ? focusables[around.next] : undefined) ?? null
  }, [containerRef])

  const focusRowBefore = useCallback(
    (blockId: string, from: Element) => {
      if (!containerRef.current) return
      const focusables = getFocusables(containerRef.current)
      for (let i = focusables.length - 1; i >= 0; i--) {
        const el = focusables[i]!
        if (el.dataset.blockId !== blockId) continue
        if ((el.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING) === 0) continue
        focusRowEdge(el, 'right')
        return
      }
    },
    [containerRef],
  )

  // Adjacent editor for text-merge. We walk the full focusables list so a
  // pill widget between two editors is the true neighbor — and merging text
  // INTO a clone would mutate canonical content for every rendering, so a
  // widget neighbor returns null (the merge no-ops at the pill boundary).
  // The hoisted title is a neighbour for arrows but never for a merge: the
  // first row's text does not belong in the block it sits under.
  const getPrevEditorInfo = useCallback(
    (blockId: string): EditorInfo | null => {
      if (!containerRef.current) return null
      const focusables = getFocusables(containerRef.current)
      const idx = focusables.findIndex((el) => el.dataset.blockId === blockId && el.dataset.titleRow === undefined)
      if (idx <= 0) return null
      const el = focusables[idx - 1]
      if (!el || !el.isContentEditable || el.dataset.titleRow !== undefined) return null
      return { el, blockId: el.dataset.blockId! }
    },
    [containerRef],
  )

  const getNextEditorInfo = useCallback(
    (blockId: string): EditorInfo | null => {
      if (!containerRef.current) return null
      const focusables = getFocusables(containerRef.current)
      const idx = focusables.findIndex((el) => el.dataset.blockId === blockId && el.dataset.titleRow === undefined)
      if (idx < 0 || idx >= focusables.length - 1) return null
      const el = focusables[idx + 1]
      if (!el || !el.isContentEditable || el.dataset.titleRow !== undefined) return null
      return { el, blockId: el.dataset.blockId! }
    },
    [containerRef],
  )

  return (
    <OutlinerContext.Provider
      value={{
        registerBlock,
        unregisterBlock,
        requestFocus,
        forcePendingFocus,
        isBlockMoving,
        isBlurSuppressed,
        runWithBlurSuppressed,
        focusPrev,
        focusNext,
        peekNext,
        focusRowBefore,
        getPrevEditorInfo,
        getNextEditorInfo,
        containerRef,
      }}
    >
      {children}
    </OutlinerContext.Provider>
  )
}
