// What the window holds of other people's nodes (docs/plans/n5-remote-nodes.md,
// step 8): the head of each reference a row shows, and the rows under each
// node a row has open, read with `useSyncExternalStore` as `link-tags.ts`
// keeps its snapshot. Each entry counts who shows it and goes when the last
// one leaves, so the window's memory follows what is on screen. The main
// process keeps the copies; this only holds its answers. The asking is the
// hooks' (`hooks/useRemoteNode.ts`), so this file reads nothing itself.

import { remoteRowId, type RemoteHead, type RemoteReference, type RemoteRow, type RemoteUnder } from '@aleph/shared'

/** The rows under one node, as far as the window has asked for them. */
export interface HeldUnder extends RemoteUnder {
  reference: RemoteReference
  parentId: string
}

interface Held<T> {
  count: number
  value: T | null
}

const heads = new Map<string, Held<RemoteHead>>()
const unders = new Map<string, Held<HeldUnder>>()
const listeners = new Set<() => void>()
let headList: readonly RemoteHead[] | null = null
let rowIndex: Map<string, RemoteRow> | null = null

function changed(): void {
  headList = null
  rowIndex = null
  for (const listener of listeners) listener()
}

/** The key of the rows under `parentId`, read for `reference`. A space is in no domain, key or id. */
const underKey = (reference: RemoteReference, parentId: string): string => `${remoteRowId(reference)} ${parentId}`

/** Counts one more user of `key`, and returns the release, which drops the entry when its last user leaves. */
function hold<T>(entries: Map<string, Held<T>>, key: string): () => void {
  const entry = entries.get(key)
  if (entry === undefined) entries.set(key, { count: 1, value: null })
  else entry.count += 1
  let released = false
  return () => {
    if (released) return
    released = true
    const now = entries.get(key)
    if (now === undefined) return
    now.count -= 1
    if (now.count > 0) return
    entries.delete(key)
    if (now.value !== null) changed()
  }
}

/** Whether a row shows the head of `reference` now. */
export const holdsHead = (reference: RemoteReference): boolean => heads.has(remoteRowId(reference))

/** Holds the head of `reference` while a row shows it. Returns the release. */
export const holdHead = (reference: RemoteReference): (() => void) => hold(heads, remoteRowId(reference))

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

/** Whether a row has the rows under `parentId` open now. */
export const holdsUnder = (reference: RemoteReference, parentId: string): boolean => unders.has(underKey(reference, parentId))

/** Holds the rows under `parentId` while a row has them open. Returns the release. */
export const holdUnder = (reference: RemoteReference, parentId: string): (() => void) => hold(unders, underKey(reference, parentId))

/**
 * Keeps a page of the rows under `parentId`, asked from `from`: the first
 * page replaces what was held, and a later one adds to it when it starts
 * where the held rows end. A page nobody holds, or one that no longer fits,
 * is dropped.
 */
export function putUnder(reference: RemoteReference, parentId: string, from: number, page: RemoteUnder): void {
  const entry = unders.get(underKey(reference, parentId))
  if (entry === undefined) return
  if (from === 0) entry.value = { ...page, reference, parentId }
  else if (entry.value !== null && entry.value.rows.length === from) entry.value = { ...page, reference, parentId, rows: [...entry.value.rows, ...page.rows] }
  else return
  changed()
}

/** The rows under `parentId` as far as they were asked for, or null before the first page or when nobody holds them. */
export const underOf = (reference: RemoteReference, parentId: string): HeldUnder | null => unders.get(underKey(reference, parentId))?.value ?? null

/** The nodes whose rows are open under `reference`, to read again when its copy changes. */
export function heldParents(reference: RemoteReference): string[] {
  const out: string[] = []
  for (const entry of unders.values()) {
    const under = entry.value
    if (under !== null && remoteRowId(under.reference) === remoteRowId(reference)) out.push(under.parentId)
  }
  return out
}

/** A row drawn for another person's node, by its `remoteRowId`: a head's node, or one of the rows held under a node. */
export function rowOf(rowId: string): RemoteRow | null {
  if (rowIndex === null) {
    const index = new Map<string, RemoteRow>()
    for (const entry of unders.values()) {
      const under = entry.value
      if (under === null) continue
      for (const row of under.rows) index.set(remoteRowId({ ...under.reference, id: row.id }), row)
    }
    for (const entry of heads.values()) {
      const head = entry.value
      if (head?.row != null) index.set(remoteRowId(head.reference), head.row)
    }
    rowIndex = index
  }
  return rowIndex.get(rowId) ?? null
}

export function subscribeRemoteNodes(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
