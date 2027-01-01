// Whether a block sits inside a shared node (docs/plans/shared-node.md, step
// 9): its menu and the palette offer "Share…" on any node but one of those,
// since a shared node's rows are shared already. Read as `useGraphMembership`
// reads: the row's menu reads its block's as it opens, and a caret that
// settles in a row reads it for the palette and `/`. An unread block counts
// as outside, and the service refuses to share one that isn't.
//
// The shared nodes come from the window's store, which asks nothing
// (`services/shared-nodes.ts`), so with none shared a settled caret asks
// nothing.

import { useEffect } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { sharedTakes } from '../lib/shared-lock.js'
import { rowBlockOf, watchSettledRow } from './useGraphMembership.js'

/** The shared node each block read sits inside, null for one inside none. */
const inside = new Map<string, string | null>()

/** Reads whether each of `ids` sits inside a shared node; resolves once read. */
export async function refreshShareState(ids: readonly string[]): Promise<void> {
  try {
    const shared = windowSharedNodes().roles()
    if (shared.size === 0) return
    await Promise.all(
      ids.map(async (id) => {
        inside.set(id, (await localDataService.getBlockAncestors(id)).find((ancestor) => shared.has(ancestor)) ?? null)
      }),
    )
  } catch {
    // why: unread, the entry stays offered, and the service refuses a node inside a shared one.
  }
}

/** Whether `id` sits inside a shared node, as last read. The shared node itself doesn't. */
export const insideSharedNode = (id: string): boolean => (inside.get(id) ?? null) !== null

/**
 * Whether the menu offers Delete on the block `id`: everywhere but on a row inside a shared node its reader can only view.
 * Someone who can edit deletes a row of a shared node, and it leaves the node for everyone (SN2). The shared node itself
 * keeps the entry: the main process answers for it, and a refusal rings and says why (backlog #2229).
 */
export function takesDelete(id: string): boolean {
  const node = inside.get(id) ?? null
  return node === null || windowSharedNodes().roles().get(node) === 'edit'
}

/** Whether what the menu's `entry` does to the block `id` is kept: in a shared node, which takes none of what SN3 brings yet, not every one is (backlog #2195). */
export function menuKeeps(id: string, entry: string): boolean {
  const inside = insideSharedNode(id)
  return !(inside || windowSharedNodes().roles().has(id)) || sharedTakes(entry, inside, takesDelete(id))
}

/** Keeps what was read in step while `on`. Mounted once, by `SharingDialogs`. */
export function useShareStateUpkeep(on: boolean): void {
  useEffect(() => {
    if (!on) return
    const store = windowSharedNodes()
    let shared = store.roles()
    const stopSettled = watchSettledRow((row) => void refreshShareState([row]))
    // A node shared or let go, and only then: what was read of each row may be wrong now.
    const stopChanged = store.subscribe(() => {
      if (store.roles() === shared) return
      shared = store.roles()
      inside.clear()
      const row = rowBlockOf()
      void refreshShareState(row === null ? [] : [row])
    })
    return () => {
      stopChanged()
      stopSettled()
      inside.clear()
    }
  }, [on])
}
