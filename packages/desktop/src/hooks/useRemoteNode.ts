// Other people's nodes as a row reads them (docs/plans/n5-remote-nodes.md,
// step 8). A row that shows a reference holds its head in the window's store
// (`lib/remote-nodes.ts`) while it shows; the first row to hold one asks the
// main process for it, and every head held is asked again when the window
// takes focus, and at each `remote:changed`. The main process decides whether
// an ask reaches the instance (D15), so an ask here costs one message between
// the window and the main process. With reading off, nothing is held or asked,
// and the hook answers null. The rows under a node are read as any row's are.

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { parseRemoteRowId, referencesIn, remoteRowId, type RemoteHead, type RemoteReference, type RemoteView } from '@aleph/shared'
import { headOf, headsSnapshot, heldReferences, holdHead, holdsHead, putHead, subscribeRemoteNodes } from '../lib/remote-nodes.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedDataService as service } from '../services/published-data-service.js'

/** The newest ask for each entry, so an older answer that arrives later is dropped. */
const asks = new Map<string, number>()
let lastAsk = 0
const nextAsk = (key: string): number => {
  lastAsk += 1
  asks.set(key, lastAsk)
  return lastAsk
}

async function askHead(reference: RemoteReference): Promise<void> {
  const key = remoteRowId(reference)
  const ask = nextAsk(key)
  try {
    const head = await service.remoteHead(reference)
    if (asks.get(key) === ask) putHead(head)
  } catch {
    // why: a window with no reading bridge, or a closed workspace, keeps what it shows.
  }
}

/** Resolves once the main process holds the rows under the node `rowId`, or can't have them now: a list opened then shows them at once. */
export async function rowsRead(rowId: string): Promise<void> {
  try {
    await localDataService.getChildren(rowId)
  } catch {
    // why: the list opened next says why it shows nothing.
  }
}

/** Asks again for the head of `reference`, where a row shows it. */
function askAgain(reference: RemoteReference): void {
  if (holdsHead(reference)) void askHead(reference)
}

let following = false
/** Starts, once, asking again at focus, at each change the main process tells of, and at each yes or no given to an instance. */
function follow(): void {
  if (following) return
  following = true
  window.addEventListener('focus', () => {
    for (const reference of heldReferences()) void askHead(reference)
  })
  service.onRemoteChanged(askAgain)
  // A yes given by Read as a node or a switch, or taken back, changes what each reference of that instance shows.
  let yes = service.remoteView().instances
  service.subscribeRemote(() => {
    const before = yes
    yes = service.remoteView().instances
    for (const reference of heldReferences()) if (yes[reference.domain] !== before[reference.domain]) askAgain(reference)
  })
}

/** A subscription to nothing, for a row with nothing to follow. */
const NO_SUBSCRIPTION = (): (() => void) => () => undefined

/**
 * Whether reading other people's nodes is on in this window, followed as it
 * changes. With `wanted` false the answer is false and nothing is followed,
 * so a row with no reference in its text subscribes to nothing.
 */
export const useReadingOn = (wanted = true): boolean =>
  useSyncExternalStore(wanted ? service.subscribeRemote : NO_SUBSCRIPTION, () => wanted && service.remoteView().on)

/** Whether reading is on and each instance's yes or no, followed as they change. */
export const useRemoteView = (): RemoteView => useSyncExternalStore(service.subscribeRemote, service.remoteView)

/** A yes or a no for an instance, as Settings' switches and Cmd+K say it. */
export const allowInstance = (domain: string, yes: boolean): void => void service.allowInstance(domain, yes)

/** Holds the head of `reference`, and asks for it when this row is the first to hold it. Returns the release. */
function takeHead(reference: RemoteReference): () => void {
  const first = !holdsHead(reference)
  const release = holdHead(reference)
  if (first) void askHead(reference)
  return release
}

/**
 * The head of a reference a row shows, held in the store while the row shows,
 * or null with reading off, with no reference or before the first answer. The
 * reference is read back from its row id, so a new object for the same one at
 * each render changes nothing.
 */
export function useRemoteHead(reference: RemoteReference | null): RemoteHead | null {
  const on = useReadingOn(reference !== null)
  const key = on && reference !== null ? remoteRowId(reference) : null
  useEffect(() => {
    const held = key === null ? null : parseRemoteRowId(key)
    if (held === null) return undefined
    follow()
    return takeHead(held)
  }, [key])
  const get = useCallback(() => {
    const held = key === null ? null : parseRemoteRowId(key)
    return held === null ? null : headOf(held)
  }, [key])
  return useSyncExternalStore(key === null ? NO_SUBSCRIPTION : subscribeRemoteNodes, get)
}

/**
 * Holds the head of every reference a row's text links to while the row's
 * editor shows, so the stylesheet of names has each one's current name (D30).
 * A text with no reference holds nothing and asks nothing.
 */
export function useRemoteHeadsIn(content: string): void {
  const found = referencesIn(content)
  const on = useReadingOn(found.length > 0)
  const keys = on ? found.map(remoteRowId).join('\n') : ''
  useEffect(() => {
    if (keys === '') return undefined
    follow()
    const releases: Array<() => void> = []
    for (const key of keys.split('\n')) {
      const held = parseRemoteRowId(key)
      if (held !== null) releases.push(takeHead(held))
    }
    return () => {
      for (const release of releases) release()
    }
  }, [keys])
}

/** Every head the window holds with an answer, for the stylesheet of names. */
export function useRemoteHeads(): readonly RemoteHead[] {
  return useSyncExternalStore(subscribeRemoteNodes, headsSnapshot)
}
