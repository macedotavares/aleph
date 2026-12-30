import { useCallback } from 'react'
import { type Placement, nowDate } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { keyAt } from '../lib/new-row.js'
import { historyStore, recordMovePlacement } from '../services/history/index.js'
import { nameLastDestination, rememberAction } from '../lib/last-action.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { atSharedHome, homeRowsAlone, placeFromHome, placeRowsFromHome } from './place-shared.js'

/**
 * Repeat does a Move to… again (backlog #144): remembers the destination as
 * it was picked, and names it once it is read, for the palette's entry.
 */
export function rememberMoveTo(destinationId: string): void {
  rememberAction({ kind: 'move-to', destinationId, label: '' })
  void localDataService.getBlock(destinationId).then(
    (block) => { nameLastDestination(destinationId, formatBlockLabel(block.content)) },
    () => { /* why: the entry reads "Move to…" without the name. */ },
  )
}

/** Opens the page a node was placed in, for a toast's Show. */
function useShowPage(): (blockId: string) => void {
  const { jumpToBlock } = useNavigationContext()
  return useCallback((blockId) => { void jumpToBlock(blockId, 'link') }, [jumpToBlock])
}

/**
 * `move to…` (O2, [126]): send a row's placement to the end of another
 * block's children, as one undoable step. The main process refuses a
 * destination inside the block itself; the promise rejects with its error.
 * A row at a shared node's home stays there, and its node gets one more place
 * at the destination (docs/plans/network-1-people.md, 1b.2).
 */
export function useMoveTo(): (placement: Placement, destinationId: string) => Promise<void> {
  const { bump } = useDataVersion()
  const open = useShowPage()
  return useCallback(async (placement, destinationId) => {
    if (atSharedHome(placement.parentId)) await placeFromHome(placement.blockId, destinationId, open)
    else {
      const position = await keyAt(destinationId, { end: 'last' })
      await recordMovePlacement(
        placement.id,
        placement.parentId,
        placement.position,
        destinationId,
        position,
      )
    }
    rememberMoveTo(destinationId)
    bump()
  }, [bump, open])
}

/**
 * Move to… on a selection that holds a row at a shared node's home, as
 * Network's rows do: each such node is placed at the destination, as one undo
 * step, and no row is moved. False for any other selection, which the caller
 * moves.
 */
export function usePlaceSelection(): (
  rows: ReadonlyArray<{ blockId: string | null; parentBlockId: string | null }>,
  destinationId: string,
) => Promise<boolean> {
  const open = useShowPage()
  return useCallback(async (rows, destinationId) => {
    const homes = homeRowsAlone(rows)
    if (!homes.every((row) => atSharedHome(row.parentBlockId))) return false
    const nodes = homes.flatMap((row) => (row.blockId === null ? [] : [row.blockId]))
    await historyStore.batch('drop-clones', () => placeRowsFromHome(nodes, destinationId, open), nodes[0] ?? null)
    return true
  }, [open])
}

/**
 * Bring back on… (backlog #128): the block placed last on a day, the day made
 * if it has no page yet, as one undoable step. Nothing changes where the
 * block stands on that day already.
 */
export function useBringBackOn(): (blockId: string, year: number, month: number, day: number) => Promise<void> {
  const { bump } = useDataVersion()
  return useCallback(async (blockId, year, month, day) => {
    rememberAction({ kind: 'bring-back', year, month, day })
    const placed = await localDataService.placeOnDay(blockId, year, month, day)
    if (placed !== null) bump()
  }, [bump])
}

/** The days Bring back on… offers: today and every day after it, on this computer's clock. */
export function fromToday(year: number, month: number, day: number): boolean {
  const now = nowDate()
  return new Date(year, month - 1, day) >= new Date(now.getFullYear(), now.getMonth(), now.getDate())
}
