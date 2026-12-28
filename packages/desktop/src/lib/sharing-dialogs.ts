// Which of the sharing windows is open (docs/plans/shared-node.md, step 9): a
// row's menu and the palette open Share…, the palette and an aleph://join link
// open Join. One at a time, drawn by `components/SharingDialogs.tsx`, which is
// mounted once, so a row that scrolls away takes no window with it.

import { useSyncExternalStore } from 'react'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { openPublish } from './publish-open.js'

export type SharingDialog = { kind: 'share'; node: string } | { kind: 'join'; link: string }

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

/**
 * Share…: the set-up first, where any of it is left (the identity, its sheet's
 * check, a handle at an instance: docs/plans/network.md, rule 26), then the
 * Share window. Someone else's node needs none of it to show who is in it.
 */
export const openShare = (node: string): void => {
  const shared = windowSharedNodes().detailsOf(node)
  if (shared !== undefined && shared.owner !== shared.you) showShare(node)
  else openPublish(node, 'share')
}

/** Opens Join, its field holding `link` when the person opened one. The link is a secret: nothing logs or keeps it. */
export const openJoin = (link = ''): void => {
  show({ kind: 'join', link })
}

export const closeSharingDialog = (): void => {
  show(null)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useSharingDialog = (): SharingDialog | null => useSyncExternalStore(subscribe, () => current)
