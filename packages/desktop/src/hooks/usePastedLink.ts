// What a row a shared node's link was pasted on waits for, and the requests
// Network lists (docs/plans/network.md, rule 16), for the components that
// draw them. The rows are `services/pasted-links.ts`'s, the requests the
// window's store's.

import { useEffect, useState, useSyncExternalStore } from 'react'
import type { SharedJoin, SharedNodeDetails } from '@aleph/shared'
import { shareIpc } from '../lib/shared-ipc.js'
import { joinLine } from '../lib/sharing-words.js'
import { joinOf, leaveRow, pastedLinkAt, rowsWaitingFor, subscribePastedLinks, type PastedLink } from '../services/pasted-links.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

/** The line to a relay takes a moment to come up, so a new request says it can't reach it only after this. */
const REACH_MS = 3000

/** The link pasted on the row `blockId`, whose node hasn't come; null for any other row. */
export const usePastedLink = (blockId: string): PastedLink | null => useSyncExternalStore(subscribePastedLinks, () => pastedLinkAt(blockId))

/** The requests this person made that no node has answered. */
export function useSharedJoins(): readonly SharedJoin[] {
  const store = windowSharedNodes()
  useSyncExternalStore(store.subscribe, store.changes)
  return store.joins()
}

/** The shared nodes this person has, with their names: the same list until the main process says something new of sharing. */
export function useSharedTitles(): readonly SharedNodeDetails[] {
  const store = windowSharedNodes()
  useSyncExternalStore(store.subscribe, store.changes)
  return store.nodes()
}

/** What `link`'s row says it waits for, or why it stays as it is; null once there is nothing to say. */
export function useWaitingWords(link: PastedLink): string | null {
  useSharedJoins()
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(true)
    }, REACH_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  if (link.refused !== null) return link.refused
  const join = joinOf(link.room)
  if (join === undefined) return null
  return joinLine(settled ? join : { ...join, online: true })
}

/** The request goes, and the rows that waited for it wait no longer. */
export function dropJoin({ room }: SharedJoin): void {
  for (const { blockId } of rowsWaitingFor(room)) leaveRow(blockId)
  void shareIpc.dismissJoin(room)
}
