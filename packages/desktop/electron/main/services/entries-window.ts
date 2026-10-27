// The lists of entries a page shows, read by window (EA10,
// docs/plans/ea10-long-lists-by-window.md, §2): a tag's rows, a References
// section (Mentioned in, Appears as a field, Unlinked mentions), a named
// section pointing at a block. Each window is the list's entries from a
// place in its order, with the list's length: a page scrolls through every
// entry, and builds rows for those on screen alone.

import type { EntriesWindowRead, ListWindow, ReferenceEntry } from '@aleph/shared'
import { readTaggedWindow } from './blocks.js'
import type { Ctx } from './context.js'
import { readFieldWindow, readMentionsWindow, readNamedWindow, readUnlinkedWindow } from './placements.js'

/** Several lists' windows in one call, in the order asked. */
export function readEntriesWindows(ctx: Ctx, reads: readonly EntriesWindowRead[]): Array<ListWindow<ReferenceEntry>> {
  return reads.map(({ list, start, count }) => {
    switch (list.kind) {
      case 'tagged':
        return readTaggedWindow(ctx, list.tag, start, count)
      case 'mentions':
        return readMentionsWindow(ctx, list.blockId, start, count)
      case 'field':
        return readFieldWindow(ctx, list.blockId, list.name, start, count)
      case 'named':
        return readNamedWindow(ctx, list.blockId, list.name, start, count)
      case 'unlinked':
        return readUnlinkedWindow(ctx, list.blockId, start, count)
    }
  })
}
