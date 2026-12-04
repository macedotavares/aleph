// A whole row for a hook's test (RA8 of the test audit): a block with its
// place, every field there, so a hook that starts to read another field finds
// a value of the type's and no `undefined` a cast hid.

import type { BlockWithPlacement, RowFacts } from '@aleph/shared'

export interface RowOver {
  content?: string
  parentId?: string | null
  position?: string
  /** The facts the case sets; the rest are those of a row with nothing under it, one place, no fields. */
  facts?: Partial<RowFacts>
}

export function blockRow(id: string, over: RowOver = {}): BlockWithPlacement {
  return {
    block: { id, content: over.content ?? id, type: null, kind: null, createdAt: 0, updatedAt: 0 },
    placement: { id: `p-${id}`, blockId: id, parentId: over.parentId ?? null, position: over.position ?? 'a0', createdAt: 0, isReference: false },
    placementCount: 1,
    referenceCount: 1,
    ...(over.facts !== undefined ? { facts: { places: 1, children: 0, tasks: { done: 0, total: 0 }, fields: 'none', links: {}, ...over.facts } } : {}),
  }
}
