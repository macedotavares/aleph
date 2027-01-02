// Which of the sharing windows is open (docs/plans/shared-node.md, step 9): a
// row's menu and the palette open Share…, the palette and a link to a shared
// node open Join, and a question stands before a node's sharing ends. One at a time, drawn by `components/SharingDialogs.tsx`, which is
// mounted once, so a row that scrolls away takes no window with it.

import { useSyncExternalStore } from 'react'
import { parsePrivateLink, type PublicKeyHex } from '@aleph/shared'
import { identityAvailable } from '../services/identity-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { openPublish } from './publish-open.js'
import { shareIpc } from './shared-ipc.js'

/** A question before a node's sharing ends, in part or whole (`components/EndSharingDialog.tsx`). */
export type EndingAsked =
  | { how: 'stop' | 'leave'; node: string }
  /** `done` runs once the node is deleted: what the surface that asked does after any delete. */
  | { how: 'delete'; node: string; done?: () => void }
  /** `name` is the person's as the Share window showed it. */
  | { how: 'remove'; node: string; person: PublicKeyHex; name: string }

export type SharingDialog = { kind: 'share'; node: string } | { kind: 'join'; link: string } | ({ kind: 'end' } & EndingAsked)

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
 * `domain` is the instance the node is public on, where the opener knows it.
 */
export const openShare = (node: string, domain?: string): void => {
  const shared = windowSharedNodes().detailsOf(node)
  if (shared !== undefined && shared.owner !== shared.you) showShare(node)
  else openPublish(node, 'share', domain === undefined ? {} : { domain })
}

/** Opens Join, its field holding `link` when the person opened one. The link is a secret: nothing logs or keeps it. */
export const openJoin = (link = ''): void => {
  show({ kind: 'join', link })
}

let goTo: ((node: string) => void) | null = null

/** `components/SharingDialogs.tsx` says how this window goes to a node. Returns the way to take that back. */
export const provideNodeOpener = (open: (node: string) => void): (() => void) => {
  goTo = open
  return () => {
    goTo = null
  }
}

/**
 * A link to a shared node that came to this window, from a page, a paste or a drop. A private link to a node that is
 * here goes to it. Any other opens Join with the link in its field: a link can come from a page nobody meant to open,
 * so the person joins with their own press.
 */
export async function arriveByLink(link: string): Promise<void> {
  const privately = parsePrivateLink(link)
  if (privately !== null) {
    const here = await shareIpc.network({ do: 'open-link', link, here: true }).catch((): null => {
      // why: Join opens with the link in its field, and says there what is wrong once the person presses it.
      return null
    })
    if (here?.ok === true && here.node !== undefined && goTo !== null) {
      show(null)
      goTo(here.node)
      return
    }
  }
  // The field shows the address a person would know, whatever the page wrapped it in.
  openJoin(privately?.address ?? link)
}

/** Whether this window draws the Join window: sharing is on, and `SharingDialogs` is mounted (quick capture mounts none). */
export const joinCanOpen = (): boolean => identityAvailable() && listeners.size > 0

/** Asks before a node's sharing ends: a person taken out, the node left, its sharing stopped, or the node deleted by its owner. */
export const openEnding = (asked: EndingAsked): void => {
  show({ kind: 'end', ...asked })
}

export const closeSharingDialog = (): void => {
  show(null)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useSharingDialog = (): SharingDialog | null => useSyncExternalStore(subscribe, () => current)
