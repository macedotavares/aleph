import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { GraphNodeKind } from '@aleph/shared'
import { pointerTooltipAt } from '../lib/pointer-tooltip.js'

export interface TooltipState {
  kind: GraphNodeKind
  tag: string | null
  /** A block's every tag, in its row's order; the node keeps its first alone, for its colour. */
  tags: string[]
  label: string
  pageX: number
  pageY: number
}

/** The Graph's two cards at the pointer: the tooltip's position, and the Alt preview's timers and Escape. */
export function useGraphPointerCards() {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  // The tooltip's position while it's up is a raw pointermove — possibly
  // hundreds of events/sec — and re-rendering the whole GraphView for each
  // one is what made hover glitch and flicker (TASKS.md, 2026-09-30).
  // `tooltip` state only carries *content* and the position it mounted at;
  // every move after that writes straight to this ref's element, the same
  // "imperative tick" the layout already uses below.
  const tooltipElRef = useRef<HTMLDivElement>(null)
  const moveTooltip = useCallback((x: number, y: number) => {
    const el = tooltipElRef.current
    if (!el) return
    // On the side with room near the window's edges (lib/pointer-tooltip.ts).
    const at = pointerTooltipAt(x, y, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight })
    el.style.left = `${at.left}px`
    el.style.top = `${at.top}px`
  }, [])
  // Placed once it holds its words and has its size, before the frame paints.
  useLayoutEffect(() => {
    if (tooltip !== null) moveTooltip(tooltip.pageX, tooltip.pageY)
  }, [tooltip, moveTooltip])
  // Alt+hover preview of a block node's first level (GraphNodePreview). It
  // stays up while the pointer is on the node or on the preview itself, so
  // the user can let go of Alt and move into it.
  const [preview, setPreview] = useState<{ blockId: string; x: number; y: number } | null>(null)
  const previewHideTimer = useRef<number | null>(null)
  const cancelPreviewHide = useCallback(() => {
    if (previewHideTimer.current !== null) {
      window.clearTimeout(previewHideTimer.current)
      previewHideTimer.current = null
    }
  }, [])
  // Whether the pointer is on the preview. React raises its enter from the
  // pointer's `pointerout` on the canvas, before the canvas's own
  // `pointerleave` schedules a hide, so the enter's cancel is lost: the hide
  // that follows asks this when its time is up (#1357).
  const pointerOnPreview = useRef(false)
  const schedulePreviewHide = useCallback(() => {
    cancelPreviewHide()
    previewHideTimer.current = window.setTimeout(() => {
      previewHideTimer.current = null
      if (!pointerOnPreview.current) setPreview(null)
    }, 250)
  }, [cancelPreviewHide])
  const enterPreview = useCallback(() => {
    pointerOnPreview.current = true
    cancelPreviewHide()
  }, [cancelPreviewHide])
  const leavePreview = useCallback(() => {
    pointerOnPreview.current = false
    schedulePreviewHide()
  }, [schedulePreviewHide])
  const showPreview = useCallback(
    (blockId: string, x: number, y: number) => {
      cancelPreviewHide()
      setTooltip(null)
      setPreview((prev) => (prev?.blockId === blockId ? prev : { blockId, x, y }))
    },
    [cancelPreviewHide],
  )
  useEffect(() => {
    if (preview === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [preview])
  useEffect(() => cancelPreviewHide, [cancelPreviewHide])
  return { tooltip, setTooltip, tooltipElRef, moveTooltip, preview, setPreview, enterPreview, leavePreview, schedulePreviewHide, showPreview }
}
