// Other people's nodes as a row reads them (docs/plans/n5-remote-nodes.md,
// step 8). A row that shows a reference holds its head in the window's store
// (`lib/remote-nodes.ts`) while it shows; the first row to hold one asks the
// main process for it, and every head held is asked again when the window
// takes focus. A row that opens a node holds the rows under it, asks the
// first page as it mounts and the next at "Show 200 more". Each
// `remote:changed` asks again for the head and the open rows of that node.
// The main process decides whether an ask reaches the instance (D15), so an
// ask here costs one message between the window and the main process. With
// reading off, nothing is held or asked, and both hooks answer null.

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import {
  parseRemoteRowId,
  referencesIn,
  remoteRowId,
  UNDER_PAGE,
  type RemoteHead,
  type RemoteReference,
  type RemoteUnder,
  type RemoteView,
} from '@aleph/shared'
import {
  headOf,
  headsSnapshot,
  heldParents,
  heldReferences,
  holdHead,
  holdsHead,
  holdsUnder,
  holdUnder,
  putHead,
  putUnder,
  subscribeRemoteNodes,
  underOf,
  type HeldUnder,
} from '../lib/remote-nodes.js'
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

/**
 * Asks for the rows under `parentId` from `from`, or with `again` every page
 * already held, from the first, so a changed copy replaces them whole.
 */
async function askUnder(reference: RemoteReference, parentId: string, from: number, again = false): Promise<void> {
  const key = `${remoteRowId(reference)} ${parentId}`
  const ask = nextAsk(key)
  try {
    const held = again ? (underOf(reference, parentId)?.rows.length ?? 0) : 0
    let page: RemoteUnder = await service.remoteUnder(reference, parentId, from)
    // Each further page is a full one's follower, so a short page ends the reading.
    for (let last = page.rows.length; page.rows.length < held && last === UNDER_PAGE; ) {
      const next = await service.remoteUnder(reference, parentId, page.rows.length)
      last = next.rows.length
      page = { ...next, rows: [...page.rows, ...next.rows] }
    }
    if (asks.get(key) === ask) putUnder(reference, parentId, from, page)
  } catch {
    // why: as askHead's.
  }
}

/** Asks again for the head of `reference` and for the open rows of its node. */
function askAgain(reference: RemoteReference): void {
  if (holdsHead(reference)) void askHead(reference)
  for (const parentId of heldParents(reference)) void askUnder(reference, parentId, 0, true)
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

/** Holds the rows under `parentId`, and asks the first page when this row is the first to hold them. Returns the release. */
function takeUnder(reference: RemoteReference, parentId: string): () => void {
  const first = !holdsUnder(reference, parentId)
  const release = holdUnder(reference, parentId)
  if (first) void askUnder(reference, parentId, 0)
  return release
}

/**
 * What a row holds of `reference` while it shows, read from the store by
 * `read`: `take` holds it as the row mounts and lets go as it leaves. Both
 * are given the reference back from its row id, so a new object for the same
 * reference at each render changes nothing. Null with reading off or with no
 * reference.
 */
function useHeld<T>(reference: RemoteReference | null, take: (held: RemoteReference) => () => void, read: (held: RemoteReference) => T | null): T | null {
  const on = useReadingOn(reference !== null)
  const key = on && reference !== null ? remoteRowId(reference) : null
  useEffect(() => {
    const held = key === null ? null : parseRemoteRowId(key)
    if (held === null) return undefined
    follow()
    return take(held)
  }, [key, take])
  const get = useCallback(() => {
    const held = key === null ? null : parseRemoteRowId(key)
    return held === null ? null : read(held)
  }, [key, read])
  return useSyncExternalStore(key === null ? NO_SUBSCRIPTION : subscribeRemoteNodes, get)
}

/** The head of a reference a row shows, or null with reading off, with no reference or before the first answer. */
export function useRemoteHead(reference: RemoteReference | null): RemoteHead | null {
  return useHeld(reference, takeHead, headOf)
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

/** The rows under a node as far as asked, and the ask for the next page. */
export interface RemoteUnderView {
  under: HeldUnder | null
  /** Asks the next `UNDER_PAGE` rows, when some are left. */
  more: () => void
}

/** The rows under `parentId`, in the node `reference` names, while a row has them open; null with reading off or with no reference. */
export function useRemoteUnder(reference: RemoteReference | null, parentId: string): RemoteUnderView | null {
  const on = useReadingOn(reference !== null)
  const take = useCallback((held: RemoteReference) => takeUnder(held, parentId), [parentId])
  const read = useCallback((held: RemoteReference) => underOf(held, parentId), [parentId])
  const under = useHeld(reference, take, read)
  const more = useCallback(() => {
    if (under === null || under.rows.length >= under.total) return
    void askUnder(under.reference, parentId, under.rows.length)
  }, [under, parentId])
  return on && reference !== null ? { under, more } : null
}

/** Every head the window holds with an answer, for the stylesheet of names. */
export function useRemoteHeads(): readonly RemoteHead[] {
  return useSyncExternalStore(subscribeRemoteNodes, headsSnapshot)
}
