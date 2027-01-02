// The ids a change set names, for what follows nodes by the blocks they hold: the keeper of published nodes
// (`keeper.ts`), and who reads a shared node by its link (`../sharing/link-behind.ts`).

import type { ChangeSet } from '@aleph/shared'

/** The ids a change set names that the look-up reads : its blocks, lists, places, tags, fields and formulas. */
export function* namedIn(set: ChangeSet): Generator<string, void, void> {
  yield* set.blocks
  for (const list of set.lists) if (list !== null) yield list
  yield* set.places
  yield* set.tags
  yield* set.fields
  if (set.formulas !== undefined) yield* set.formulas
}
