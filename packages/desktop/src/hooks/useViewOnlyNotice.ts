// The line someone reads when a node's owner makes it view only for them
// while their caret is in it (backlog #2198): the row they type in becomes
// text they can read and copy, so the caret goes, and a toast says who changed
// it. What they wrote and hadn't sent stays with them (`unsentWords`). With the
// caret anywhere else, the line under the node's title says what they may do.

import { useEffect, useRef } from 'react'
import { OPEN, endedToast, viewOnlyNow } from '../lib/network-words.js'
import { showToast } from '../lib/toast.js'
import { sharedTextNode } from '../services/history/shared-text-step.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

/** Mounted once, by `SharingDialogs`. */
export function useViewOnlyNotice(): void {
  useEffect(() => {
    const store = windowSharedNodes()
    let before = store.roles()
    // Heard from the store, before the rows are drawn again: one that stops taking text loses the caret as it is drawn, and no row hears it go.
    return store.subscribe(() => {
      const [was, now] = [before, store.roles()]
      before = now
      if (was === now) return
      const held = document.activeElement
      const row = held instanceof HTMLElement ? held.dataset['blockId'] : undefined
      const node = row === undefined ? null : sharedTextNode(row)
      if (!(held instanceof HTMLElement) || node === null || was.get(node) !== 'edit' || now.get(node) !== 'view') return
      held.blur()
      const details = store.detailsOf(node)
      if (details !== undefined) showToast(viewOnlyNow(details))
    })
  }, [])
}

/** The nodes this person left from this window, whose ending they asked for. */
const leftByChoice = new Set<string>()

/** This person leaves `node` by their own choice: its ending isn't news to them. With `leaving` false, the leave didn't happen. */
export function leavingByChoice(node: string, leaving = true): void {
  if (leaving) leftByChoice.add(node)
  else leftByChoice.delete(node)
}

/**
 * The line someone reads when a node stops being shared with them while their Aleph runs (docs/plans/shared-node.md,
 * SN4 step 3): its owner took them out or stopped sharing it. One they left themselves says so in its own toast
 * (`components/EndSharingDialog.tsx`), and a copy the window finds at its start says nothing. Mounted once, by `SharingDialogs`.
 *
 * The news comes while they may be on another page or away from the window (backlog #2344), so the toast asks: its
 * Open shows them the copy through `open`, and it holds until they press Open, a key or anywhere else in the window
 * (`components/ToastLayer.tsx`).
 */
export function useEndedNotice(open: (node: string) => void): void {
  const opens = useRef(open)
  useEffect(() => {
    opens.current = open
  })
  useEffect(() => {
    const store = windowSharedNodes()
    let live = new Set(store.liveRoles().keys())
    return store.subscribe(() => {
      const was = live
      live = new Set(store.liveRoles().keys())
      for (const node of was) {
        const ended = store.endedOf(node)
        if (ended === undefined || leftByChoice.delete(node)) continue
        showToast(endedToast(ended.title), [
          {
            label: OPEN,
            run: () => {
              opens.current(node)
            },
          },
        ])
      }
    })
  }, [])
}
