// Cmd/Ctrl+Up and Cmd/Ctrl+Down: swap the row with its neighbour in the list.
// Split out of useRowGestures.tsx (code health, CH3 step 4): the code is moved as it was.
import { useCallback } from 'react'
import { LIBRARY_BLOCK_ID, swapEdit, swapNeighbours } from '@aleph/shared'
import { editAtKey } from '../../services/outline-edit.js'
import { recordMovePlacement } from '../../services/history/index.js'
import { keyAt } from '../../lib/new-row.js'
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

  // A4: Cmd/Ctrl+↑ and Cmd/Ctrl+↓ — swap with the previous or the next
  // sibling. No-op at the first or the last — the block stays at its nesting
  // level (Workflowy semantics).
  const moveBy = useCallback(
    async (dir: 'up' | 'down') => {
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
      // Past the row drawn above or below, stepping over any drawn elsewhere or hidden.
      const next = swapNeighbours({ ...item, placement }, siblings, dir, drawnSiblings)
      // Nowhere to move at this level (the first or last row drawn here), or the
      // Library, which keeps its pages in the order they were made (EA12).
      if (next === null || parentBlockId === LIBRARY_BLOCK_ID) {
        ringBell()
        return
      }
      // At the key, from what the window shows (P4): past the row beside it.
      const edit = atKeyRow ? swapEdit({ ...item, placement }, siblings, dir, hiddenIn, drawnSiblings) : null
      if (edit !== null && editAtKey({ label: `move-${dir}`, ...edit, primaryBlockId: item.block.id })) {
        ctx.forcePendingFocus(item.block.id)
        return
      }
      // A sorted list can't show the move: it asks to turn the sort off.
      if (item.view?.sorted === true && !(await moveIntoSortedList(parentBlockId))) return
      isProcessing.current = true
      try {
        const newPos = await keyAt(parentBlockId, dir === 'up' ? { before: next.target.placement.id } : { after: next.target.placement.id })
        await recordMovePlacement(rowKey, parentBlockId, placement.position, parentBlockId, newPos)
        ctx.forcePendingFocus(item.block.id)
        bump()
      } catch {
        // why: the main process refused the move; the bell tells the person.
        ringBell()
      } finally {
        isProcessing.current = false
      }
    },
    [siblings, drawnSiblings, rowKey, item, parentBlockId, ctx, bump, decoration.structural, atKeyRow, ringBell, isProcessing, hiddenIn],
  )
  const handleMoveUp = useCallback(() => moveBy('up'), [moveBy])
  const handleMoveDown = useCallback(() => moveBy('down'), [moveBy])

  return { handleMoveDown, handleMoveUp }
}
