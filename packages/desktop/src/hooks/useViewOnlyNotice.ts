// The line someone reads when a node's owner makes it view only for them
// while their caret is in it (backlog #2198): the row they type in becomes
// text they can read and copy, so the caret goes, and a toast says who changed
// it. What they wrote and hadn't sent stays with them (`unsentWords`). With the
// caret anywhere else, the line under the node's title says what they may do.

import { useEffect } from 'react'
import { viewOnlyNow } from '../lib/network-words.js'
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
