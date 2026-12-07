// The lists of entries a page shows, read by window (EA10,
// docs/plans/ea10-long-lists-by-window.md, §2): a tag's rows, a References
// section (Mentioned in, Appears as a field, Unlinked mentions), a named
// section pointing at a block. Each window is the list's entries from a
// place in its order, with the list's length: a page scrolls through every
// entry, and builds rows for those on screen alone.

import type { BlockReferences, EntriesList, EntriesWindowRead, InverseRelation, ListWindow, ReferenceEntry, UnlinkedMentions } from '@aleph/shared'
import { readTaggedWindow } from './tagged-window.js'
import type { Ctx } from './context.js'
import { holdersReady } from './holders-kept.js'
import { unlinkedReady } from './unlinked-kept.js'
import { inLine } from './write-line.js'
import { madeHereWindows } from './place-pins.js'
import {
  getUnlinkedMentions,
  readUnlinkedWindows,
} from './unlinked-mentions.js'
import { getBlockReferences, getInverseRelations, placementEntries, readFieldWindows, readMentionsWindows, readNamedWindows, type WindowAsked } from './references.js'
import { present } from '@aleph/shared'

/**
 * The reads of a node's holders a window asks for, once a node many values
 * name has its holders kept (`holders-kept.ts`, EA15b part 9): the IPC calls
 * wait for the keeper's sort, on the search thread, then read the kept
 * list, in the write line's turn (`inLine`, EA15b part 11): the sort can
 * answer while a large write of your own is in its slices. A call inside the main process reads the kept list when there is
 * one, and reads whole otherwise.
 */
export async function readEntriesWindowsKept(ctx: Ctx, reads: readonly EntriesWindowRead[]): Promise<Array<ListWindow<ReferenceEntry>>> {
  const holdersOf = (read: EntriesWindowRead) => (read.list.kind === 'field' || read.list.kind === 'named' ? [read.list.blockId] : [])
  // A page's Unlinked mentions, kept once the index matches its names in
  // many rows (EA15b part 10): read on the search thread first.
  await unlinkedReady(ctx, reads.flatMap((read) => (read.list.kind === 'unlinked' ? [read.list.blockId] : [])))
  if (reads.length <= 1) {
    await holdersReady(ctx, reads.flatMap(holdersOf))
    return inLine(ctx, () => readEntriesWindows(ctx, reads))
  }
  // A scroll through a long list asks for several windows in one call, and
  // their rows' paths and facts cost about 10 ms per 100 rows at 500k
  // blocks: ten windows of a node's holders held the main process 157 ms
  // (EA15b part 9, the probe). So the main process is let go between two
  // windows of a node's holders, each read from the kept list, its node's
  // holders asked for again (a write between two may have let them go),
  // and between two lists. Another list's windows are read together, its
  // list once for all of them, as `readEntriesWindows` reads them.
  const out: Array<ListWindow<ReferenceEntry>> = new Array(reads.length)
  const byList = new Map<string, number[]>()
  reads.forEach((read, i) => {
    const key = JSON.stringify(read.list)
    byList.set(key, [...(byList.get(key) ?? []), i])
  })
  let first = true
  const turn = async () => {
    if (!first) await new Promise((resolve) => setImmediate(resolve))
    first = false
  }
  for (const at of byList.values()) {
    const list = present(reads[present(at[0])]).list
    if (list.kind === 'field' || list.kind === 'named') {
      for (const i of at) {
        await turn()
        await holdersReady(ctx, [list.blockId])
        out[i] = present((await inLine(ctx, () => readEntriesWindows(ctx, [present(reads[i])])))[0])
      }
    } else {
      await turn()
      const read = await inLine(ctx, () => readEntriesWindows(ctx, at.map((i) => present(reads[i]))))
      at.forEach((i, w) => {
        out[i] = present(read[w])
      })
    }
  }
  return out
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
  return inLine(ctx, () => getBlockReferences(ctx, blockId, mentionsLimit, mentionsOffset, clonesLimit, clonesOffset, propertyLimit, propertyOffset, currentParentId))
}

/** `getUnlinkedMentions`, the page's list kept first when the index matches its names in many rows (EA15b part 10). */
export async function readUnlinkedMentionsKept(ctx: Ctx, blockId: string, limit: number, offset: number): Promise<UnlinkedMentions> {
  await unlinkedReady(ctx, [blockId])
  return inLine(ctx, () => getUnlinkedMentions(ctx, blockId, limit, offset))
}

/** `getInverseRelations`, its node's holders kept first. */
export async function readInverseRelationsKept(ctx: Ctx, blockId: string, limit: number | undefined, withMade: boolean): Promise<InverseRelation[]> {
  await holdersReady(ctx, [blockId])
  return inLine(ctx, () => getInverseRelations(ctx, blockId, limit, withMade))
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
    const windows: WindowAsked[] = at.map((i) => [present(reads[i]).start, present(reads[i]).count])
    const read = windowsOf(ctx, list, windows)
    at.forEach((i, w) => {
      out[i] = present(read[w])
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
