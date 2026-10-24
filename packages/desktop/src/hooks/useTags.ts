import { useCallback, useEffect, useState } from 'react'
import { canonicalTagName } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'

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
    localDataService.getBlockTags(blockId).then((ts) => {
      setTags(ts.map((t) => t.tag))
      setTagsLoaded(true)
    })
    // initialTags is only consulted on the first effect run; subsequent
    // mounts of the same hook for a different blockId will hit the fetch
    // path, which is correct.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockId, version])

  // Resolves to the tag as applied, after sanitising, or null when the name
  // sanitised to nothing.
  const addTag = useCallback(
    async (raw: string): Promise<string | null> => {
      const tag = canonicalTagName(raw)
      if (!tag || blockId === null) return null
      await localDataService.addTag(blockId, tag)
      setTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]))
      // `children:` covers Stage 2's template-seeding side-effect (the
      // tag's default-content tree gets deep-copied onto this block
      // when the target was empty); without it, the new children only
      // appear after a full reload. `properties:` covers the fields the
      // tag gives the block, read from its schema.
      bump([
        `children:${blockId}`,
        `properties:${blockId}`,
        // Refresh the tag's "Tagged blocks" listing so the freshly
        // tagged block appears there without a manual reload.
        `blocks-by-tag:${tag}`,
      ])
      return tag
    },
    [blockId, bump],
  )

  const removeTag = useCallback(
    async (tag: string) => {
      if (blockId === null) return
      await localDataService.removeTag(blockId, tag)
      setTags((prev) => prev.filter((t) => t !== tag))
      bump([`properties:${blockId}`, `blocks-by-tag:${tag}`])
    },
    [blockId, bump],
  )

  useShownCheck(
    blockId !== null && tagsLoaded ? `the tags of ${blockId}` : null,
    () => localDataService.getBlockTags(blockId!).then((ts) => ts.map((t) => t.tag)),
    tags,
  )
  return { tags, tagsLoaded, addTag, removeTag }
}
