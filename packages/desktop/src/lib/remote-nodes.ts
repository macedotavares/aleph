// What the window holds of other people's nodes (docs/plans/n5-remote-nodes.md,
// step 8): the head of each reference a row shows, read with
// `useSyncExternalStore` as `link-tags.ts` keeps its snapshot. Each entry
// counts who shows it and goes when the last one leaves, so the window's
// memory follows what is on screen. The main process keeps the copies; this
// only holds its answers. The asking is the hooks' (`hooks/useRemoteNode.ts`),
// so this file reads nothing itself. The rows under a node are read as any
// row's are (`useChildren`), by their ids.

import { remoteRowId, type RemoteHead, type RemoteReference } from '@aleph/shared'

interface Held {
  count: number
  value: RemoteHead | null
}

const heads = new Map<string, Held>()
const listeners = new Set<() => void>()
let headList: readonly RemoteHead[] | null = null

function changed(): void {
  headList = null
  for (const listener of listeners) listener()
}

/** Counts one more user of `key`, and returns the release, which drops the entry when its last user leaves. */
function hold(key: string): () => void {
  const entry = heads.get(key)
  if (entry === undefined) heads.set(key, { count: 1, value: null })
  else entry.count += 1
  let released = false
  return () => {
    if (released) return
    released = true
    const now = heads.get(key)
    if (now === undefined) return
    now.count -= 1
    if (now.count > 0) return
    heads.delete(key)
    if (now.value !== null) changed()
  }
}

/** Whether a row shows the head of `reference` now. */
export const holdsHead = (reference: RemoteReference): boolean => heads.has(remoteRowId(reference))

/** Holds the head of `reference` while a row shows it. Returns the release. */
export const holdHead = (reference: RemoteReference): (() => void) => hold(remoteRowId(reference))

/** Keeps an answer for a head someone holds. An answer for a head nobody holds any more is dropped. */
export function putHead(head: RemoteHead): void {
  const entry = heads.get(remoteRowId(head.reference))
  if (entry === undefined) return
  entry.value = head
  changed()
}

/** The head of `reference`, or null before its first answer or when nobody holds it. */
export const headOf = (reference: RemoteReference): RemoteHead | null => heads.get(remoteRowId(reference))?.value ?? null

/** The references whose heads are held, to ask again as the window takes focus. */
export function heldReferences(): RemoteReference[] {
  const out: RemoteReference[] = []
  for (const entry of heads.values()) if (entry.value !== null) out.push(entry.value.reference)
  return out
}

/** Every head held that has an answer. Stable between changes, for the stylesheet of names. */
export function headsSnapshot(): readonly RemoteHead[] {
  if (headList === null) {
    const all: RemoteHead[] = []
    for (const entry of heads.values()) if (entry.value !== null) all.push(entry.value)
    headList = all
  }
  return headList
}

export function subscribeRemoteNodes(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
