// Where a row made or moved the main process's way goes in the file (backlog
// #2153). The window names the row it goes beside, since the rows it shows
// around it are its neighbours in the file only in a list in your order,
// held whole, that hides none: a new row's key is worked out by the main
// process, and a moved row's from every row the parent holds.

import { generateKeyBetween, generateNKeysBetween, present, type BlockWithPlacement, type NewRowPlace, type Placement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/** Where a new row goes: right after or before a row, or first or last under its parent. */
export type RowPlace = { after: Placement } | { before: Placement } | { end: 'first' | 'last' }

/** A key the main process reads and doesn't use: `NewRowPlace` says where the row goes. */
const UNUSED_KEY = generateKeyBetween(null, null)

function inFile(place: RowPlace): NewRowPlace {
  if ('after' in place) return { after: place.after.position }
  return 'before' in place ? { before: place.before.position } : place
}

/** A row under `parentId` at `place`, holding `content`, recorded in the open undo step. */
export function createRowAt(parentId: string, place: RowPlace, content = '', origin?: string): Promise<BlockWithPlacement> {
  return localDataService.createBlock(content, null, parentId, UNUSED_KEY, { ...inFile(place), ...(origin === undefined ? {} : { origin }) })
}

/** Keys for `count` rows moved into `parentId`: right after or right before the row at a placement, or first or last; last when that row is gone. */
export async function keysAt(parentId: string, place: NewRowPlace, count: number): Promise<string[]> {
  const all = await localDataService.childPlaces(parentId)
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
