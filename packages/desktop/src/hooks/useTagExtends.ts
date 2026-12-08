import { useCallback, useEffect, useState } from 'react'
import type { InheritedTagField, TagExtends } from '@aleph/shared'
import { useTopicVersions } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { PROPERTY_DEFINITIONS_TOPIC, TAG_SETTINGS_TOPIC } from '../services/data-version-bridge.js'
import { recordSetTagExtends } from '../services/history/record.js'
import { useShownCheck } from '../lib/shown-check.js'
import { present } from '@aleph/shared'

// Tag inheritance (T7, docs/plans/t7-tag-inheritance.md), for the tag's page.
// Both reads refresh when a tag's settings or a definition change (EA6): a
// rename, a delete, a binding and undo all land them.

const NO_EXTENDS: TagExtends = { parents: [], below: [] }

/** Bumped by nothing. */
const IDLE_TOPIC = 'tag-extends-idle'

/** What a tag's settings read from: the tags' settings, and the definitions their fields are. */
const TAG_READ_TOPICS = [TAG_SETTINGS_TOPIC, PROPERTY_DEFINITIONS_TOPIC]
const IDLE = [IDLE_TOPIC]

/**
 * A fetch of a tag's settings that re-runs when they change, or `topics`,
 * and keeps the previous value when the new one has the same JSON, so a row
 * that reads it doesn't re-render for a write that changed nothing here.
 */
export function useWriteFresh<T>(key: string | null, empty: T, load: (key: string) => Promise<T>, topics?: readonly string[]): T {
  return useWriteFreshLoaded(key, empty, load, topics).value
}

/**
 * `useWriteFresh`, and whether the value is the one read for this key: until
 * the first read lands it is `empty`, which a caller may not take for "none".
 */
function useWriteFreshLoaded<T>(
  key: string | null,
  empty: T,
  load: (key: string) => Promise<T>,
  topics: readonly string[] = TAG_READ_TOPICS,
): { value: T; loaded: boolean } {
  // With no key there is nothing to refresh. Every outline row calls
  // `useInheritedTagFields`, and only a `Fields` row passes a tag, so the
  // others listen on a topic nothing bumps.
  const version = useTopicVersions(key === null ? IDLE : topics)
  const [value, setValue] = useState<T>(empty)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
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
        setLoadedFor(key)
      })
      .catch(() => { /* why: the value stays as it was. */ })
    return () => { cancelled = true }
    // `empty` and `load` are module constants at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- empty and load are module constants at every call site
  }, [key, version])
  useShownCheck(key !== null && loadedFor === key ? `${load.name || 'a tag read'} of ${key}` : null, () => load(present(key)), value)
  return { value, loaded: key === null || loadedFor === key }
}

/**
 * The tags `tagId` extends and the tags below it, and the Extends row's
 * write, recorded as one undo step.
 */
export function useTagExtends(tagId: string | null): TagExtends & {
  setParents: (next: string[]) => Promise<void>
} {
  const info = useWriteFresh(tagId, NO_EXTENDS, readExtends)
  const setParents = useCallback(
    async (next: string[]) => {
      if (tagId !== null) await recordSetTagExtends(tagId, next)
    },
    [tagId],
  )
  return { ...info, setParents }
}

const readExtends = (tagId: string) => localDataService.getTagExtends(tagId)

const NO_FIELDS: InheritedTagField[] = []

/** The fields `tag` has through the tags it extends, in its page's order. */
export function useInheritedTagFields(tag: string | null): InheritedTagField[] {
  return useInheritedTagFieldsLoaded(tag).value
}

/** `useInheritedTagFields`, and whether they have been read for this tag. */
export function useInheritedTagFieldsLoaded(tag: string | null): { value: InheritedTagField[]; loaded: boolean } {
  return useWriteFreshLoaded(tag, NO_FIELDS, loadInheritedFields)
}

const loadInheritedFields = (tag: string) => localDataService.getInheritedTagFields(tag)
