// The lists of entries a page shows, read by window (EA10,
// docs/plans/ea10-long-lists-by-window.md, §2): a tag's rows, a References
// section (Mentioned in, Appears as a field, Unlinked mentions), a named
// section pointing at a block. Each window is the list's entries from a
// place in its order, with the list's length: a page scrolls through every
// entry, and builds rows for those on screen alone.

import type { EntriesList, EntriesWindowRead, ListWindow, ReferenceEntry } from '@aleph/shared'
import { readTaggedWindow } from './blocks.js'
import type { Ctx } from './context.js'
import { madeHereWindows } from './place-pins.js'
import { placementEntries, readFieldWindows, readMentionsWindows, readNamedWindows, readUnlinkedWindows, type WindowAsked } from './placements.js'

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
