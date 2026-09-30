import { useCallback, useEffect, useState } from 'react'
import type { InheritedTagField, TagExtends } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { GRAPH_CHANGED_TOPIC } from '../services/data-version-bridge.js'
import { recordSetTagExtends } from '../services/history/record.js'

// Tag inheritance (T7, docs/plans/t7-tag-inheritance.md), for the tag's page.
// Both reads refresh on `GRAPH_CHANGED_TOPIC`, which every main-process write
// bumps: a rename, a delete, a binding and undo all change them.

const NO_EXTENDS: TagExtends = { parents: [], below: [] }

/** Bumped by nothing. */
const IDLE_TOPIC = 'tag-extends-idle'

/**
 * A fetch that re-runs on every write and keeps the previous value when the
 * new one has the same JSON, so a row that reads it doesn't re-render for a
 * write that changed nothing here.
 */
export function useWriteFresh<T>(key: string | null, empty: T, load: (key: string) => Promise<T>): T {
  // With no key there is nothing to refresh. Every outline row calls
  // `useInheritedTagFields`, and only a `Fields` row passes a tag, so the
  // others listen on a topic nothing bumps: the write topic would re-render
  // every row at every saved keystroke.
  const version = useTopicVersion(key === null ? IDLE_TOPIC : GRAPH_CHANGED_TOPIC)
  const [value, setValue] = useState<T>(empty)
  useEffect(() => {
    if (key === null) {
      setValue(empty)
      return
    }
    let cancelled = false
    load(key)
      .then((next) => {
        if (cancelled) return
        setValue(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
      })
      .catch(() => {})
    return () => { cancelled = true }
    // `empty` and `load` are module constants at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version])
  return value
}

/**
 * The tags `tagId` extends and the tags below it, and the Extends row's
 * write, recorded as one undo step.
 */
export function useTagExtends(tagId: string | null): TagExtends & {
  setParents: (next: string[]) => Promise<void>
} {
  const info = useWriteFresh(tagId, NO_EXTENDS, id => localDataService.getTagExtends(id))
  const setParents = useCallback(
    async (next: string[]) => {
      if (tagId !== null) await recordSetTagExtends(tagId, next)
    },
    [tagId],
  )
  return { ...info, setParents }
}

const NO_FIELDS: InheritedTagField[] = []

/** The fields `tag` has through the tags it extends, in its page's order. */
export function useInheritedTagFields(tag: string | null): InheritedTagField[] {
  return useWriteFresh(tag, NO_FIELDS, t => localDataService.getInheritedTagFields(t))
}
