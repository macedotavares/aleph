import type { BlockWithPlacement } from '@aleph/shared'

// Which rows an edit brings and takes away (docs/plans/u3b-rows-undo-views.md,
// item 2). A structural edit fetches the lists it touched before React shows
// them (U3a); comparing them with what those lists showed tells which rows
// arrive, to fade in, and which leave, to close (`lib/row-leave.ts`).
//
// - **Arriving**: a placement now in a list that was on screen, and on
//   screen nowhere before. A row Tab moved keeps its placement, and morphs.
//   The rows of a list that wasn't on screen (a host Tab just opened) appear
//   silent: motion rule 3, the container appears at full size.
// - **Leaving**: a placement that was in a list the edit refetched, and is
//   in no list after it. A row moved elsewhere on screen is in a list after,
//   and morphs there.
// - **Swapped**: a placement replaced by another in its slot, which is one
//   row to the user: a sole-link wrapper that becomes a placement of its
//   node on blur (`convertToClone` inserts a new placement at the slot and
//   trashes the wrapper). Neither leaves nor arrives. Left to the rules
//   above, the old row left a stand-in and a fading picture while the new
//   row mounted under it and was pushed up as the stand-in closed: your
//   "jump down and then up again" after a pill-only row (2026-10-10).

export interface RowPresence {
  arriving: Set<string>
  leaving: Set<string>
}

/** A placement replaced by another in its slot: `[from, to]`. */
export type SwappedPlacement = readonly [from: string, to: string]

/**
 * `before`: the placements each list on screen showed, by parent key.
 * `keys` and `lists`: the lists the edit fetched, in order.
 * `still`: blocks whose new rows arrive without a fade, since their text was
 * on screen already (a split's tail).
 * `swapped`: placements replaced in their slot, one row to the user.
 */
export function rowPresence(
  before: ReadonlyMap<string, readonly string[]>,
  keys: readonly string[],
  lists: readonly BlockWithPlacement[][],
  still: ReadonlySet<string> = new Set(),
  swapped: readonly SwappedPlacement[] = [],
): RowPresence {
  const shownBefore = new Set<string>()
  for (const ids of before.values()) for (const id of ids) shownBefore.add(id)

  const after = new Map(before)
  keys.forEach((key, i) => after.set(key, (lists[i] ?? []).map((row) => row.placement.id)))
  const shownAfter = new Set<string>()
  for (const ids of after.values()) for (const id of ids) shownAfter.add(id)

  // The new placement stood where the old one was shown, and the old one
  // stands on where the new one is.
  for (const [from, to] of swapped) {
    if (shownBefore.has(from)) shownBefore.add(to)
    if (shownAfter.has(to)) shownAfter.add(from)
  }

  const arriving = new Set<string>()
  const leaving = new Set<string>()
  keys.forEach((key, i) => {
    const was = before.get(key)
    if (was === undefined) return
    for (const row of lists[i] ?? []) {
      const id = row.placement.id
      if (!shownBefore.has(id) && !still.has(row.block.id)) arriving.add(id)
    }
    for (const id of was) if (!shownAfter.has(id)) leaving.add(id)
  })
  return { arriving, leaving }
}
