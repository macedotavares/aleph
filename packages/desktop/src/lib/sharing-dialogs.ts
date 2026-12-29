// Which of the sharing windows is open (docs/plans/shared-node.md, step 9): a
// row's menu and the palette open Share…; a node's link that was clicked, opened
// outside the app or pasted by someone who can't ask yet opens Join. One at a time, drawn by `components/SharingDialogs.tsx`, which is
// mounted once, so a row that scrolls away takes no window with it.

import { useSyncExternalStore } from 'react'
import { openPublish } from './publish-open.js'

export type SharingDialog = { kind: 'share'; node: string } | { kind: 'join'; link: string; row: string | null } | { kind: 'following' }

let current: SharingDialog | null = null
const listeners = new Set<() => void>()

function show(next: SharingDialog | null): void {
  current = next
  for (const listener of listeners) listener()
}

/** The Share window itself, once this person can share. */
export const showShare = (node: string): void => {
  show({ kind: 'share', node })
}

/** Share…: the set-up first, where there is any left (a name, an instance, a handle and the recovery sheet), then the Share window. */
export const openShare = (node: string): void => {
  openPublish(node, 'share')
}

/** Opens Join on `link`, for the row `row` it was pasted on, or for a page of its own. The link is a secret: nothing logs or keeps it. */
export const openJoin = (link: string, row: string | null = null): void => {
  show({ kind: 'join', link, row })
}

/** The people this person follows, and the field that follows someone. */
export const openFollowing = (): void => {
  show({ kind: 'following' })
}

export const closeSharingDialog = (): void => {
  show(null)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useSharingDialog = (): SharingDialog | null => useSyncExternalStore(subscribe, () => current)
