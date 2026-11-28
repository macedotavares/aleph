// The lists of entries a page shows, read by window (EA10,
// docs/plans/ea10-long-lists-by-window.md, §2): a tag's rows, a References
// section (Mentioned in, Appears as a field, Unlinked mentions), a named
// section pointing at a block. Each window is the list's entries from a
// place in its order, with the list's length: a page scrolls through every
// entry, and builds rows for those on screen alone.

import type { BlockReferences, EntriesList, EntriesWindowRead, InverseRelation, ListWindow, ReferenceEntry } from '@aleph/shared'
import { readTaggedWindow } from './blocks.js'
import type { Ctx } from './context.js'
import { holdersReady } from './holders-kept.js'
import { madeHereWindows } from './place-pins.js'
import {
  getBlockReferences,
  getInverseRelations,
  placementEntries,
  readFieldWindows,
  readMentionsWindows,
  readNamedWindows,
  readUnlinkedWindows,
  type WindowAsked,
} from './placements.js'

/**
 * The reads of a node's holders a window asks for, once a node many values
 * name has its holders kept (`holders-kept.ts`, EA15b part 9): the IPC calls
 * wait for the keeper's sort, on the search thread, then read the kept
 * list. A call inside the main process reads the kept list when there is
 * one, and reads whole otherwise.
 */
export async function readEntriesWindowsKept(ctx: Ctx, reads: readonly EntriesWindowRead[]): Promise<Array<ListWindow<ReferenceEntry>>> {
  await holdersReady(
    ctx,
    reads.flatMap((r) => (r.list.kind === 'field' || r.list.kind === 'named' ? [r.list.blockId] : [])),
  )
  return readEntriesWindows(ctx, reads)
}

/** `getBlockReferences`, its node's holders kept first. */
export async function readBlockReferencesKept(
  ctx: Ctx,
  blockId: string,
  mentionsLimit: number,
  mentionsOffset: number,
  clonesLimit: number,
  clonesOffset: number,
  propertyLimit: number,
  propertyOffset: number,
  currentParentId: string | null,
): Promise<BlockReferences> {
  await holdersReady(ctx, [blockId])
  return getBlockReferences(ctx, blockId, mentionsLimit, mentionsOffset, clonesLimit, clonesOffset, propertyLimit, propertyOffset, currentParentId)
}

/** `getInverseRelations`, its node's holders kept first. */
export async function readInverseRelationsKept(ctx: Ctx, blockId: string, limit: number | undefined, withMade: boolean): Promise<InverseRelation[]> {
  await holdersReady(ctx, [blockId])
  return getInverseRelations(ctx, blockId, limit, withMade)
}

/**
 * Several lists' windows in one call, in the order asked: each list read
 * once for all its windows, its length or its entries' places with them.
 */
export function readEntriesWindows(ctx: Ctx, reads: readonly EntriesWindowRead[]): Array<ListWindow<ReferenceEntry>> {
  const out: Array<ListWindow<ReferenceEntry>> = new Array(reads.length)
  const byList = new Map<string, { list: EntriesList; at: number[] }>()
  reads.forEach((read, i) => {
    const key = JSON.stringify(read.list)
    const own = byList.get(key)
    if (own === undefined) byList.set(key, { list: read.list, at: [i] })
    else own.at.push(i)
  })
  for (const { list, at } of byList.values()) {
    const windows: WindowAsked[] = at.map((i) => [reads[i]!.start, reads[i]!.count])
    const read = windowsOf(ctx, list, windows)
    at.forEach((i, w) => {
      out[i] = read[w]!
    })
  }
  return out
}

function windowsOf(ctx: Ctx, list: EntriesList, windows: readonly WindowAsked[]): Array<ListWindow<ReferenceEntry>> {
  switch (list.kind) {
    case 'tagged':
      return windows.map(([start, count]) => readTaggedWindow(ctx, list.tag, start, count))
    case 'mentions':
      return readMentionsWindows(ctx, list.blockId, windows)
    case 'field':
      return readFieldWindows(ctx, list.blockId, list.name, windows)
    case 'named':
      return readNamedWindows(ctx, list.blockId, list.name, windows)
    case 'unlinked':
      return readUnlinkedWindows(ctx, list.blockId, windows)
    case 'made':
      return madeHereWindows(ctx, list, windows, (placements) => placementEntries(ctx, placements))
  }
}
