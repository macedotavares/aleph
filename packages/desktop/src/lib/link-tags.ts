// What a link draws from the node it links to: that node's tags, which tint
// the link (EA6, Question 3, docs/plans/ea6-every-write-says-what-it-changed.md).
//
// A list's read brings them for the links of its rows (`RowFacts.links`),
// and each row holds them here while it shows (`useHeldLinkTags`); the
// landing reads a list again when a node its rows link to is retagged, goes
// to the trash or comes back (`lib/land-changes.ts`), so what the rows hold
// is current. A link no row holds (a row past a long list's first, Recent, a
// search clause's target, what a paste or another window put in an editor)
// has its node's tags read once it shows (`LinkTints`), a moment late, and
// a pick in the @ menu brings its node's own. The stylesheet draws a rule
// for each node held or read, which is what the window shows: never every
// tagged node of the workspace.

import { useLayoutEffect } from 'react'

/** A node's tags, in the order it carries them; null for one in the trash or no block. */
export type LinkTags = readonly string[] | null

const held = new Map<string, { count: number; tags: LinkTags }>()
const read = new Map<string, LinkTags>()
const listeners = new Set<() => void>()
let snapshot: ReadonlyMap<string, LinkTags> | null = null

function changed(): void {
  snapshot = null
  for (const listener of listeners) listener()
}

/**
 * Hold the tags of the nodes a row's links point at while the row shows.
 * The newest read wins: the landing reads every list showing a node
 * together. Returns the release.
 */
export function holdLinkTags(links: Readonly<Record<string, LinkTags>>): () => void {
  const ids = Object.keys(links)
  if (ids.length === 0) return () => {}
  for (const id of ids) {
    const h = held.get(id)
    if (h === undefined) held.set(id, { count: 1, tags: links[id] ?? null })
    else {
      h.count += 1
      h.tags = links[id] ?? null
    }
    read.delete(id)
  }
  changed()
  return () => {
    for (const id of ids) {
      const h = held.get(id)
      if (h === undefined) continue
      h.count -= 1
      if (h.count === 0) held.delete(id)
    }
    changed()
  }
}

/** A row holds its links' tags while it shows, from the facts its list's read brought. */
export function useHeldLinkTags(links: Readonly<Record<string, LinkTags>> | undefined): void {
  useLayoutEffect(() => (links === undefined ? undefined : holdLinkTags(links)), [links])
}

/** Whether a node's tags are in hand, held by a row or read. */
export function knowsLinkTags(id: string): boolean {
  return held.has(id) || read.has(id)
}

/** Tags read for links no row holds (`get_link_tags`), or a pick's in the @ menu. */
export function noteLinkTags(tags: Readonly<Record<string, LinkTags>>): void {
  let any = false
  for (const [id, t] of Object.entries(tags)) {
    if (held.has(id)) continue
    read.set(id, t)
    any = true
  }
  if (any) changed()
}

/** The nodes whose tags were read, and no row holds. */
export function readLinkIds(): string[] {
  return [...read.keys()]
}

/** Let go of the tags read for links no longer on screen. */
export function forgetLinkTags(keep: ReadonlySet<string>): void {
  let any = false
  for (const id of [...read.keys()]) {
    if (keep.has(id)) continue
    read.delete(id)
    any = true
  }
  if (any) changed()
}

/** Every node's tags in hand: the rows' first, then those read. Stable between changes. */
export function linkTagsSnapshot(): ReadonlyMap<string, LinkTags> {
  if (snapshot === null) {
    const all = new Map<string, LinkTags>()
    for (const [id, h] of held) all.set(id, h.tags)
    for (const [id, t] of read) if (!all.has(id)) all.set(id, t)
    snapshot = all
  }
  return snapshot
}

export function subscribeLinkTags(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
