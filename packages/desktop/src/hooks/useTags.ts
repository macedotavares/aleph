import { useCallback, useEffect, useState } from 'react'
import { canonicalTagName, present } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'
import { rememberAction } from '../lib/last-action.js'

// `initialTags` lets the caller seed the tag list synchronously when it's
// already known (e.g. from `useChildren`, which now fetches tags inline so
// rows arrive with them at first paint). When provided, the initial fetch
// is skipped — only refetches triggered by topic-version bumps run. This
// kills a class of layout-animation flicker where the row reflowed once
// useTags resolved async, and motion auto-animated the width change.
//
// A null `blockId` asks for nothing: no tags, no fetch. A row calls it that
// way for a second block it only sometimes stands for.
export function useTags(blockId: string | null, initialTags?: string[]) {
  const version = useTopicVersion(`tags:${blockId ?? ''}`)
  const { bump } = useDataVersion()
  const [tags, setTags] = useState<string[]>(() => initialTags ?? [])
  const [tagsLoaded, setTagsLoaded] = useState(initialTags !== undefined)
  // Track the version at which we last fetched/seeded so that a subsequent
  // bump still re-fetches — only the *initial* mount short-circuits.
  const hydratedAtVersion = useState<number | null>(
    initialTags !== undefined ? version : null,
  )[0]

  useEffect(() => {
    if (blockId === null) {
      setTags([])
      setTagsLoaded(true)
      return
    }
    if (initialTags !== undefined && version === hydratedAtVersion) {
      return
    }
    setTagsLoaded(false)
    localDataService.getBlockTags(blockId).then(
      (ts) => {
        setTags(ts.map((t) => t.tag))
        setTagsLoaded(true)
      },
      (e: unknown) => {
        // Still not loaded, on purpose: a row whose tags are unknown skips
        // its blur's cleanup (useRowPointer), so it is never trashed as an
        // empty row it may not be.
        console.error(`[tags] reading the tags of ${blockId} failed`, e)
      },
    )
    // initialTags is only consulted on the first effect run; subsequent
    // mounts of the same hook for a different blockId will hit the fetch
    // path, which is correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialTags is read on the first run only
  }, [blockId, version])

  // Resolves to the tag as applied, after sanitising, or null when the name
  // sanitised to nothing.
  const addTag = useCallback(
    async (raw: string): Promise<string | null> => {
      const tag = canonicalTagName(raw)
      if (!tag || blockId === null) return null
      await localDataService.addTag(blockId, tag)
      rememberAction({ kind: 'tag', tag })
      setTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]))
      // Its change set lands the rest: the tag's template copied onto the
      // block, the fields the tag gives it, the tag's page.
      bump()
      return tag
    },
    [blockId, bump],
  )

  const removeTag = useCallback(
    async (tag: string) => {
      if (blockId === null) return
      await localDataService.removeTag(blockId, tag)
      rememberAction({ kind: 'untag', tag })
      setTags((prev) => prev.filter((t) => t !== tag))
      bump()
    },
    [blockId, bump],
  )

  useShownCheck(
    blockId !== null && tagsLoaded ? `the tags of ${blockId}` : null,
    () => localDataService.getBlockTags(present(blockId)).then((ts) => ts.map((t) => t.tag)),
    tags,
  )
  return { tags, tagsLoaded, addTag, removeTag }
}
