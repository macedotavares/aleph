import { useEffect, useRef, useState } from 'react'

/**
 * Drag-and-drop reorder of the search panel's clauses. Continuous-reorder
 * model: as the cursor crosses a row's midpoint during dragover, the list
 * updates in real time so rows physically shift to accommodate the dragged
 * row's new position. Releasing the drag is a commit no-op — the order is
 * already what it should be. `draggingId` drives the source row's dimmed
 * visual; the ref-mirror is what the dragover handler reads, because dragover
 * fires before React commits the state update from dragstart, leaving the
 * state-only closure stale.
 */
export function useClauseDrag(reorder: (sourceId: string, targetId: string, position: 'above' | 'below') => void) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const draggingIdRef = useRef<string | null>(null)
  const beginDragging = (id: string) => {
    draggingIdRef.current = id
    setDraggingId(id)
    // Body attribute lets CSS suppress drag-handle :hover styles on
    // every clause row while a drag is in flight — without it, rows
    // shifting under the cursor during continuous reorder light up
    // their handle's hover state spuriously.
    document.body.dataset.clauseDragging = 'true'
  }
  const endDragging = () => {
    draggingIdRef.current = null
    setDraggingId(null)
    delete document.body.dataset.clauseDragging
  }
  // Belt-and-suspenders cleanup: if the component unmounts mid-drag
  // the dragend handler never fires. Strip the body attribute so
  // it doesn't leak into other surfaces.
  useEffect(
    () => () => {
      delete document.body.dataset.clauseDragging
    },
    [],
  )

  // Window-level dragover catcher in the capture phase. This runs
  // before any element-specific handler — including the source row's
  // own onDragOver — so `dropEffect = 'move'` is already pinned by
  // the time the first dragover lands. Without this the OS shows its
  // default copy ("+") cursor for the brief window between dragstart
  // and the first row-level handler running. Only active while a
  // clause drag is in flight, so it doesn't interfere with anything
  // else that may use HTML5 DnD elsewhere in the app.
  useEffect(() => {
    if (!draggingId) return
    const handler = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    }
    window.addEventListener('dragover', handler, { capture: true })
    return () => {
      window.removeEventListener('dragover', handler, { capture: true })
    }
  }, [draggingId])

  // Panel-wide dragover (fallback for the gap-between-rows case kept
  // as React handler too — capture-phase window handler above is the
  // primary, but this is a safety net for any frame where the
  // window listener hasn't bound yet).
  const handlePanelDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggingIdRef.current) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }

  // Read the ref, not state — dragover fires between dragstart and the
  // state-update commit, so a state-only closure here would still see `null`.
  const dragOverClause = (clauseId: string, position: 'above' | 'below') => {
    const dragging = draggingIdRef.current
    if (!dragging || dragging === clauseId) return
    reorder(dragging, clauseId, position)
  }

  return { draggingId, beginDragging, endDragging, handlePanelDragOver, dragOverClause }
}
