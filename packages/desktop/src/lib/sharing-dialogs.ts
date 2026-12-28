// Which of the sharing windows is open (docs/plans/shared-node.md, step 9): a
// row's menu and the palette open Share…, the palette and an aleph://join link
// open Join. One at a time, drawn by `components/SharingDialogs.tsx`, which is
// mounted once, so a row that scrolls away takes no window with it.

import { useSyncExternalStore } from 'react'

export type SharingDialog = { kind: 'share'; node: string } | { kind: 'join'; link: string }

let current: SharingDialog | null = null
const listeners = new Set<() => void>()

function show(next: SharingDialog | null): void {
  current = next
  for (const listener of listeners) listener()
}

export const openShare = (node: string): void => {
  show({ kind: 'share', node })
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
