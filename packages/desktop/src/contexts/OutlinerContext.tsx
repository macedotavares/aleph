import { createContext, useCallback, useContext, useRef } from 'react'
import { setCursorAt } from '../lib/cursor.js'

export interface EditorInfo {
  el: HTMLDivElement
  blockId: string
}

interface OutlinerContextValue {
  registerBlock: (blockId: string, focusFn: () => void) => void
  unregisterBlock: (blockId: string) => void
  requestFocus: (blockId: string) => void
  // For structural moves (Tab/Shift+Tab): the block unmounts from one parent and
  // remounts under another, so the current focusMap entry is stale. This bypasses
  // the focusMap check and sets pendingFocus unconditionally so the newly-mounted
  // component picks it up in registerBlock.
  forcePendingFocus: (blockId: string) => void
  // Returns true if the given block is in the middle of a structural move
  // (Tab/Shift+Tab). Used by handleBlur to suppress auto-trash — the per-instance
  // isProcessing ref doesn't survive unmount/remount, but this context-level set does.
  isBlockMoving: (blockId: string) => boolean
  // col: optional character offset to restore after navigating. Spec §11.3.
  focusPrev: (col?: number) => void
  focusNext: (col?: number) => void
  // Look up adjacent editors by DOM order — used by merge operations.
  getPrevEditorInfo: (blockId: string) => EditorInfo | null
  getNextEditorInfo: (blockId: string) => EditorInfo | null
}

const OutlinerContext = createContext<OutlinerContextValue>({
  registerBlock: () => {},
  unregisterBlock: () => {},
  requestFocus: () => {},
  forcePendingFocus: () => {},
  isBlockMoving: () => false,
  focusPrev: () => {},
  focusNext: () => {},
  getPrevEditorInfo: () => null,
  getNextEditorInfo: () => null,
})

export function useOutlinerContext() {
  return useContext(OutlinerContext)
}

function getEditors(container: HTMLDivElement): HTMLDivElement[] {
  return Array.from(
    container.querySelectorAll<HTMLDivElement>('[contenteditable="true"][data-block-id]'),
  )
}

export function OutlinerProvider({
  children,
  containerRef,
}: {
  children: React.ReactNode
  containerRef: React.RefObject<HTMLDivElement | null>
}) {
  const focusMap = useRef<Map<string, () => void>>(new Map())
  const pendingFocus = useRef<string | null>(null)
  // Tracks blocks currently in a structural move (Tab/Shift+Tab). Persists
  // across instance unmount/remount so handleBlur on either old or new instance
  // can suppress auto-trash.
  const movingBlocks = useRef<Set<string>>(new Set())

  const registerBlock = useCallback((blockId: string, focusFn: () => void) => {
    focusMap.current.set(blockId, focusFn)
    if (pendingFocus.current === blockId) {
      pendingFocus.current = null
      // Use the closure directly rather than a focusMap lookup so that a
      // subsequent unregisterBlock call (from the old instance's cleanup
      // running after this registration) cannot delete this entry and
      // prevent focus from being set on the newly-mounted instance.
      setTimeout(() => {
        focusFn()
        // Clear the moving flag after focus is restored — the block has
        // successfully remounted and received focus.
        movingBlocks.current.delete(blockId)
      }, 0)
    }
  }, [])

  const unregisterBlock = useCallback((blockId: string) => {
    focusMap.current.delete(blockId)
  }, [])

  const requestFocus = useCallback((blockId: string) => {
    const fn = focusMap.current.get(blockId)
    if (fn) {
      requestAnimationFrame(() => fn())
    } else {
      pendingFocus.current = blockId
    }
  }, [])

  const forcePendingFocus = useCallback((blockId: string) => {
    pendingFocus.current = blockId
    movingBlocks.current.add(blockId)
  }, [])

  const isBlockMoving = useCallback((blockId: string) => {
    return movingBlocks.current.has(blockId)
  }, [])

  const focusPrev = useCallback(
    (col?: number) => {
      if (!containerRef.current) return
      const editors = getEditors(containerRef.current)
      const current = editors.findIndex(
        (el) => el === document.activeElement || el.contains(document.activeElement),
      )
      if (current > 0) {
        const target = editors[current - 1]
        if (!target) return
        target.focus()
        if (col !== undefined) requestAnimationFrame(() => setCursorAt(target, col))
      }
    },
    [containerRef],
  )

  const focusNext = useCallback(
    (col?: number) => {
      if (!containerRef.current) return
      const editors = getEditors(containerRef.current)
      const current = editors.findIndex(
        (el) => el === document.activeElement || el.contains(document.activeElement),
      )
      if (current >= 0 && current < editors.length - 1) {
        const target = editors[current + 1]
        if (!target) return
        target.focus()
        if (col !== undefined) requestAnimationFrame(() => setCursorAt(target, col))
      }
    },
    [containerRef],
  )

  const getPrevEditorInfo = useCallback(
    (blockId: string): EditorInfo | null => {
      if (!containerRef.current) return null
      const editors = getEditors(containerRef.current)
      const idx = editors.findIndex((el) => el.dataset.blockId === blockId)
      if (idx <= 0) return null
      const el = editors[idx - 1]
      if (!el) return null
      return { el, blockId: el.dataset.blockId! }
    },
    [containerRef],
  )

  const getNextEditorInfo = useCallback(
    (blockId: string): EditorInfo | null => {
      if (!containerRef.current) return null
      const editors = getEditors(containerRef.current)
      const idx = editors.findIndex((el) => el.dataset.blockId === blockId)
      if (idx < 0 || idx >= editors.length - 1) return null
      const el = editors[idx + 1]
      if (!el) return null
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
        focusPrev,
        focusNext,
        getPrevEditorInfo,
        getNextEditorInfo,
      }}
    >
      {children}
    </OutlinerContext.Provider>
  )
}
