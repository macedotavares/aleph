import type { BlockReferences, BlockWithPlacement, ClonedInEntry, PropertyReferenceGroup, ReferenceEntry } from '@aleph/shared'
import { present } from '@aleph/shared'

// A list fetched again after an edit comes back as new objects, one per
// row, though almost every row is as it was. The rows are told apart by
// identity (`OutlineItem` is memoized on its props), so a row equal to the
// one the list had keeps that object, and renders nothing again. The typed
// row's save re-rendered every row of a 5,000-row page before this (VZ1,
// stage 1, docs/plans/virtualization.md). A list of entries keeps its
// entries the same way (EA6): a write under a day read its References
// again, and every entry rendered when one had changed.

const texts = new WeakMap<object, string>()

/** The item as text, once per object. */
function textOf(item: object): string {
  let s = texts.get(item)
  if (s === undefined) {
    s = JSON.stringify(item)
    texts.set(item, s)
  }
  return s
}

/**
 * `next` with every item equal to the one `prev` had under its key replaced
 * by that object; `prev` itself when every item is as it was, in the same
 * order.
 */
export function keepUnchanged<T extends object>(prev: readonly T[], next: readonly T[], keyOf: (item: T) => string): T[] {
  if (prev === next) return next as T[]
  if (prev.length === 0) return next as T[]
  const had = new Map(prev.map((item) => [keyOf(item), item]))
  let same = prev.length === next.length
  const out = next.map((item, i) => {
    const old = had.get(keyOf(item))
    if (old === undefined || textOf(old) !== textOf(item)) {
      same = false
      return item
    }
    if (prev[i] !== old) same = false
    return old
  })
  return same ? (prev as T[]) : out
}

/** `keepUnchanged` for rows, each by its placement. */
export function keepUnchangedRows<T extends BlockWithPlacement>(prev: readonly T[], next: readonly T[]): T[] {
  return keepUnchanged(prev, next, (row) => row.placement.id)
}

/**
 * A References read with every entry as it was kept, each section and the
 * read itself kept whole when nothing in them changed.
 */
export function keepUnchangedReferences(prev: BlockReferences, next: BlockReferences): BlockReferences {
  const mentionedIn = keepUnchangedRows<ReferenceEntry>(prev.mentionedIn, next.mentionedIn)
  const clonedIn = keepUnchanged<ClonedInEntry>(prev.clonedIn, next.clonedIn, (entry) => entry.parent.placement.id)
  const appearsAsProperty = keepUnchanged<PropertyReferenceGroup>(prev.appearsAsProperty, next.appearsAsProperty, (group) => group.propertyId).map(
    (group) => {
      const old = prev.appearsAsProperty.find((g) => g.propertyId === group.propertyId)
      if (old === undefined || old === group) return group
      const entries = keepUnchangedRows(old.entries, group.entries)
      return entries === group.entries ? group : { ...group, entries }
    },
  )
  const usedByTags = keepUnchangedRows(prev.usedByTags, next.usedByTags)
  const heldBy = keepUnchangedRows(prev.heldBy, next.heldBy)
  const extendedBy = keepUnchangedRows(prev.extendedBy, next.extendedBy)
  const clippings = keepUnchangedRows(prev.clippings, next.clippings)
  const clippedFrom = keepUnchangedRows(prev.clippedFrom, next.clippedFrom)
  const otherClippings = keepUnchangedRows(prev.otherClippings, next.otherClippings)
  const kept: BlockReferences = { ...next, mentionedIn, clonedIn, appearsAsProperty, usedByTags, heldBy, extendedBy, clippings, clippedFrom, otherClippings }
  return textOf(kept) === textOf(prev) ? prev : kept
}

/**
 * Whether two lists hold the same rows at the same places, whatever else
 * changed in them: what a row's keys and moves read of its siblings.
 */
export function samePlaces(a: readonly BlockWithPlacement[], b: readonly BlockWithPlacement[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = present(a[i])
    const y = present(b[i])
    if (x === y) continue
    if (x.block.id !== y.block.id || x.placement.id !== y.placement.id || x.placement.position !== y.placement.position) return false
  }
  return true
}
