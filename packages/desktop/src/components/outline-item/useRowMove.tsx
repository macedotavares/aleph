// Cmd/Ctrl+Up and Cmd/Ctrl+Down: swap the row with its neighbour in the list.
// Split out of useRowGestures.tsx (code health, CH3 step 4): the code is moved as it was.
import { useCallback } from 'react'
import { LIBRARY_BLOCK_ID, generateKeyBetween, swapEdit, swapNeighbours } from '@aleph/shared'
import { editAtKey } from '../../services/outline-edit.js'
import { recordMovePlacement } from '../../services/history/index.js'
import { moveIntoSortedList } from '../../lib/sort-off.js'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import type { OutlineItemProps } from './row-shared'
import type { useRowShape } from './useRowShape'
import type { useRowStructure } from './useRowStructure'

export function useRowMove(props: OutlineItemProps, fromShape: ReturnType<typeof useRowShape>, fromStructure: ReturnType<typeof useRowStructure>) {
  const { drawnSiblings, item, parentBlockId, siblings } = props
  const { atKeyRow, decoration, isProcessing, ringBell, rowKey } = fromShape
  const ctx = useOutlinerContext()
  const { bump, hiddenIn } = fromStructure

  // A4: Cmd/Ctrl+↑ — swap with previous sibling. No-op at first sibling
  // — the block stays at its nesting level (Workflowy semantics).
  const handleMoveUp = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    // No placement, or a listing row (not a tree position; a key cell in the
    // Properties table lists a definition placed in the anchor): no move
    // here, the bell (your third look, 2026-10-09).
    if (placement === null || !decoration.structural) {
      ringBell()
      return
    }
    if (isProcessing.current) return
    // Past the row drawn above, stepping over any drawn elsewhere or hidden.
    const above = swapNeighbours({ ...item, placement }, siblings, 'up', drawnSiblings)
    if (above === null) {
      ringBell()
      return
    } // first row drawn here — nowhere to move at this level
    // The Library keeps its pages in the order they were made (EA12).
    if (parentBlockId === LIBRARY_BLOCK_ID) {
      ringBell()
      return
    }
    // At the key, from what the window shows (P4): above the row above.
    const up = atKeyRow ? swapEdit({ ...item, placement }, siblings, 'up', hiddenIn, drawnSiblings) : null
    if (up !== null && editAtKey({ label: 'move-up', ...up, primaryBlockId: item.block.id })) {
      ctx.forcePendingFocus(item.block.id)
      return
    }
    // A sorted list can't show the move: it asks to turn the sort off.
    if (item.view?.sorted === true && !(await moveIntoSortedList(parentBlockId))) return
    isProcessing.current = true
    try {
      const newPos = generateKeyBetween(above.low?.placement.position ?? null, above.high?.placement.position ?? null)
      await recordMovePlacement(rowKey, parentBlockId, placement.position, parentBlockId, newPos)
      ctx.forcePendingFocus(item.block.id)
      bump()
    } catch {
      ringBell() // refused by the main process
    } finally {
      isProcessing.current = false
    }
  }, [siblings, drawnSiblings, rowKey, item, parentBlockId, ctx, bump, decoration.structural, atKeyRow, ringBell, isProcessing])

  // A4: Cmd/Ctrl+↓ — swap with next sibling. No-op at last sibling.
  const handleMoveDown = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null || !decoration.structural) {
      ringBell()
      return
    } // see handleMoveUp
    if (isProcessing.current) return
    // Past the row drawn below, stepping over any drawn elsewhere or hidden.
    const below = swapNeighbours({ ...item, placement }, siblings, 'down', drawnSiblings)
    if (below === null) {
      ringBell()
      return
    } // last row drawn here — nowhere to move at this level
    if (parentBlockId === LIBRARY_BLOCK_ID) {
      ringBell()
      return
    } // see handleMoveUp
    // At the key, from what the window shows (P4): below the row below.
    const down = atKeyRow ? swapEdit({ ...item, placement }, siblings, 'down', hiddenIn, drawnSiblings) : null
    if (down !== null && editAtKey({ label: 'move-down', ...down, primaryBlockId: item.block.id })) {
      ctx.forcePendingFocus(item.block.id)
      return
    }
    if (item.view?.sorted === true && !(await moveIntoSortedList(parentBlockId))) return
    isProcessing.current = true
    try {
      const newPos = generateKeyBetween(below.low?.placement.position ?? null, below.high?.placement.position ?? null)
      await recordMovePlacement(rowKey, parentBlockId, placement.position, parentBlockId, newPos)
      ctx.forcePendingFocus(item.block.id)
      bump()
    } catch {
      ringBell() // refused by the main process
    } finally {
      isProcessing.current = false
    }
  }, [siblings, drawnSiblings, rowKey, item, parentBlockId, ctx, bump, decoration.structural, atKeyRow, ringBell, isProcessing])

  return { handleMoveDown, handleMoveUp }
}
