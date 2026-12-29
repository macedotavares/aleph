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
import { isRemoteRowId, parseRemoteRowId } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { rowBlockOf, watchSettledRow } from './useGraphMembership.js'

const inside = new Map<string, boolean>()

/** Reads whether each of `ids` sits inside a shared node; resolves once read. */
export async function refreshShareState(ids: readonly string[]): Promise<void> {
  try {
    const shared = windowSharedNodes().roles()
    if (shared.size === 0) return
    await Promise.all(
      ids.map(async (id) => {
        inside.set(
          id,
          (await localDataService.getBlockAncestors(id)).some((ancestor) => shared.has(ancestor)),
        )
      }),
    )
  } catch {
    // why: unread, the entry stays offered, and the service refuses a node inside a shared one.
  }
}

/** Whether `id` sits inside a shared node, as last read. The shared node itself doesn't. */
export const insideSharedNode = (id: string): boolean => inside.get(id) === true

/** What the menu of another person's public node offers: ways to open it, and its address. */
const OPENS: ReadonlySet<string> = new Set(['open-in-new-tab', 'open-to-side', 'open-in-main-view', 'copy-link'])

/** Whether the menu's `entry` has something to do on the block `id`: another person's node is opened and read, and nothing of it is this person's to change. */
export function menuKeeps(id: string, entry: string): boolean {
  if (!isRemoteRowId(id)) return true
  // A property of theirs has a page here and no address.
  if (entry === 'copy-link') return parseRemoteRowId(id) !== null
  return OPENS.has(entry) || entry.startsWith('link-') || entry.startsWith('extra-')
}

/**
 * Whether what publishing was asked of node `id` is the Share window's to do. Taking a public node down is a question of
 * its own, unless others are in the node. A day can't be shared, nor can a row of a shared node, so theirs stays N4's.
 */
export async function changedInShare(id: string, asked: 'unpublish' | 'share' | undefined): Promise<boolean> {
  if (asked === 'unpublish') return windowSharedNodes().detailsOf(id)?.audience === 'everyone'
  if (asked === 'share') return true
  if (insideSharedNode(id)) return false
  try {
    return !(await localDataService.isCalendarBlock(id))
  } catch {
    // why: with no answer the node keeps publishing's own window, which works for any node.
    return false
  }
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
