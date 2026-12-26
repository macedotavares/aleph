// Whether a block sits inside a shared node (docs/plans/shared-node.md, step
// 9): its menu and the palette offer "Share…" on any node but one of those,
// since a shared node's rows are shared already. Read as `useGraphMembership`
// reads: the row's menu reads its block's as it opens, and a caret that
// settles in a row reads it for the palette and `/`. An unread block counts
// as outside, and the service refuses to share one that isn't.
//
// The shared nodes are asked for once and again at each change of sharing, so
// with none shared a settled caret asks nothing.

import { useEffect } from 'react'
import { shareIpc } from '../lib/shared-ipc.js'
import { localDataService } from '../services/local-data-service.js'
import { rowBlockOf, watchSettledRow } from './useGraphMembership.js'

/** The shared nodes' block ids, null until asked. */
let roots: Set<string> | null = null
const inside = new Map<string, boolean>()

async function readRoots(): Promise<Set<string>> {
  const next = new Set((await shareIpc.details()).map((node) => node.node))
  roots = next
  inside.clear()
  return next
}

/** Reads whether each of `ids` sits inside a shared node; resolves once read. */
export async function refreshShareState(ids: readonly string[]): Promise<void> {
  try {
    const shared = roots ?? (await readRoots())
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

/** Keeps what was read in step while `on`. Mounted once, by `SharingDialogs`. */
export function useShareStateUpkeep(on: boolean): void {
  useEffect(() => {
    if (!on) return
    // A read from before identity was known answered with none shared.
    roots = null
    const stopSettled = watchSettledRow((row) => void refreshShareState([row]))
    const stopChanged = shareIpc.onChanged(() => {
      roots = null
      const row = rowBlockOf()
      void refreshShareState(row === null ? [] : [row])
    })
    return () => {
      stopChanged()
      stopSettled()
      roots = null
      inside.clear()
    }
  }, [on])
}
