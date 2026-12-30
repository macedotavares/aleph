// Where a row made or moved the main process's way goes in the file (backlog
// #2153). The window names the row it goes beside, since the rows it shows
// around it are its neighbours in the file only in a list in your order,
// held whole, that hides none: a new row's key is worked out by the main
// process, and a moved row's from every row the parent holds.

import {
  generateKeyBetween,
  generateNKeysBetween,
  listKey,
  present,
  type BlockView,
  type BlockWithPlacement,
  type KeyEdit,
  type MadeBeside,
  type NewRowPlace,
  type Placement,
} from '@aleph/shared'
import { drawnBeyond } from './drawn-rows.js'
import { dropBefore, inFile as fileList, madeBeside, type Beside } from './file-order.js'
import { bridgeShownList } from '../services/data-version-bridge.js'
import { heldRows } from '../services/held-rows.js'
import { historyStore } from '../services/history/history-store.js'
import { localDataService } from '../services/local-data-service.js'

/** Where a new row goes: right after or before a row, or first or last under its parent. */
export type RowPlace = { after: Placement } | { before: Placement } | { end: 'first' | 'last' }

/** A key the main process reads and doesn't use: `NewRowPlace` says where the row goes. */
const UNUSED_KEY = generateKeyBetween(null, null)

function inFile(place: RowPlace): NewRowPlace {
  if ('after' in place) return { after: place.after.position }
  return 'before' in place ? { before: place.before.position } : place
}

/** A row under `parentId` at `place`, holding `content`, recorded in the open undo step, or as one. */
export function createRowAt(parentId: string, place: RowPlace, content = '', origin?: string): Promise<BlockWithPlacement> {
  return historyStore.batch('createBlock', async () => {
    const made = await localDataService.createBlock(content, null, parentId, UNUSED_KEY, { ...inFile(place), ...(origin === undefined ? {} : { origin }) })
    await holdRowsAt(
      parentId,
      [made.block.id],
      'after' in place ? { after: place.after.blockId } : 'before' in place ? { before: place.before.blockId } : place,
    )
    return made
  })
}

/**
 * Rows a gesture put at a place you chose, by block, in a list a view sorts,
 * groups or filters: they stay there until their page is next opened
 * (`services/held-rows.ts`). In a list that groups them they take the value
 * of the group, in the open undo step. Said before the bump that lands them.
 */
export async function holdRowsAt(parentId: string | null, blockIds: readonly string[], beside: MadeBeside, view: BlockView | null = null): Promise<void> {
  // A closed list with a view (`view`) is read for its rows and their groups.
  const list = listKey(parentId)
  const shown = bridgeShownList(list) ?? (view === null || parentId === null ? undefined : await localDataService.getChildren(parentId))
  const taken = heldRows.hold({ list, beside, ids: blockIds, view }, shown)
  if (taken !== null) await localDataService.setFieldOnBlocks(taken)
}

/** Keys for `count` rows moved into `parentId`: right after or right before the row at a placement, or first or last; last when that row is gone. */
export async function keysAt(parentId: string, place: NewRowPlace, count: number): Promise<string[]> {
  const stored = await localDataService.childPlaces(parentId)
  const drawn = drawnBeyond(
    parentId,
    stored.map((c) => c.placementId),
  ).map((r) => ({ placementId: r.placement.id, position: r.placement.position }))
  const all = drawn.length === 0 ? stored : [...stored, ...drawn].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
  const beside = 'after' in place ? place.after : 'before' in place ? place.before : null
  const found = all.findIndex((c) => c.placementId === beside)
  let at = all.length
  if (found !== -1) at = 'after' in place ? found + 1 : found
  else if ('end' in place && place.end === 'first') at = 0
  return generateNKeysBetween(all[at - 1]?.position ?? null, all[at]?.position ?? null, count)
}

/** One row's key there (`keysAt`). */
export async function keyAt(parentId: string, place: NewRowPlace): Promise<string> {
  return present((await keysAt(parentId, place, 1))[0])
}

/** Where a drag dropped: the row it goes before (last when null), and the row its line stood under, when it stood under one. */
export interface DroppedAt {
  insertBeforePlacementId: string | null
  insertAfterPlacementId?: string | null
}

/**
 * Where dropped rows go in the file: before the row shown below the line. In
 * a list a view sorts or groups, right after the row the line stands under,
 * since the row shown below may stand anywhere in the file.
 */
export function placeOfDrop(at: DroppedAt, list: readonly BlockWithPlacement[], dragged: readonly string[]): NewRowPlace {
  const { insertAfterPlacementId: after = null, insertBeforePlacementId: before } = at
  const ordered = list.some((row) => row.view?.sorted === true || (row.view?.group ?? null) !== null)
  if (ordered && after !== null && !dragged.includes(after)) return { after }
  return before === null ? { end: 'last' } : { before }
}

/** A drop into a list as the window holds it (`shown`), for the rule that makes its edit: the list by the file, and the row the moves go before. */
export function dropInFile(
  at: DroppedAt & { newParentId: string },
  shown: readonly BlockWithPlacement[] | undefined,
  hidden: readonly string[] | undefined,
  dragged: readonly string[],
) {
  if (shown === undefined) return { list: null, before: at.insertBeforePlacementId }
  const list = fileList(
    [
      ...shown,
      ...drawnBeyond(
        at.newParentId,
        shown.map((r) => r.placement.id),
      ),
    ],
    hidden,
    at.newParentId,
  )
  return { list, before: dropBefore(list, placeOfDrop(at, shown, dragged)) }
}

/** The edit of a drop, its rows staying where they were dropped: by the line, or last in the wrapper it made. Null for none. */
export function madeByDrop(
  made: KeyEdit | null,
  at: DroppedAt & { newParentId: string },
  shown: readonly BlockWithPlacement[] | undefined,
  dragged: readonly string[],
): Beside<KeyEdit> | null {
  const into = made?.edit.ops.at(-1)
  if (made === null || into?.kind !== 'move') return null
  return madeBeside(made, into.to.parentId, into.to.parentId === at.newParentId ? besideDrop(at, shown ?? [], dragged) : { end: 'last' }, shown)
}

/** Rows dropped the main process's way, held where the line was. */
export function holdDropped(at: DroppedAt, parentId: string, blockIds: readonly string[], dragged: readonly string[]): Promise<void> {
  return holdRowsAt(parentId, blockIds, besideDrop(at, bridgeShownList(parentId) ?? [], dragged))
}

/** The row dropped rows stay beside, by block: the one above the line, or the one below it; the list's end when it stood by neither. */
export function besideDrop(at: DroppedAt, shown: readonly BlockWithPlacement[], dragged: readonly string[]): MadeBeside {
  const block = (placementId: string | null | undefined) =>
    placementId == null || dragged.includes(placementId) ? undefined : shown.find((row) => row.placement.id === placementId)?.block.id
  const [above, below] = [block(at.insertAfterPlacementId), block(at.insertBeforePlacementId)]
  if (above !== undefined) return { after: above }
  return below === undefined ? { end: 'last' } : { before: below }
}
