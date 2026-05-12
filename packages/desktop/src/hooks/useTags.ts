import { useCallback, useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { useRequiredFieldsContext } from '../contexts/RequiredFieldsContext.js'

function sanitizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

// `initialTags` lets the caller seed the tag list synchronously when it's
// already known (e.g. from `useChildren`, which now fetches tags inline so
// rows arrive with them at first paint). When provided, the initial fetch
// is skipped — only refetches triggered by topic-version bumps run. This
// kills a class of layout-animation flicker where the row reflowed once
// useTags resolved async, and motion auto-animated the width change.
export function useTags(blockId: string, initialTags?: string[]) {
  const version = useTopicVersion(`tags:${blockId}`)
  const { bump } = useDataVersion()
  const requiredFields = useRequiredFieldsContext()
  const [tags, setTags] = useState<string[]>(() => initialTags ?? [])
  const [tagsLoaded, setTagsLoaded] = useState(initialTags !== undefined)
  // Track the version at which we last fetched/seeded so that a subsequent
  // bump still re-fetches — only the *initial* mount short-circuits.
  const hydratedAtVersion = useState<number | null>(
    initialTags !== undefined ? version : null,
  )[0]

  useEffect(() => {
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

  const addTag = useCallback(
    async (raw: string) => {
      const tag = sanitizeTag(raw)
      if (!tag) return
      await localDataService.addTag(blockId, tag)
      setTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]))
      // `children:` covers Stage 2's template-seeding side-effect (the
      // tag's default-content tree gets deep-copied onto this block
      // when the target was empty); without it, the new children only
      // appear after a full reload. `properties:` covers schema-seeded
      // property rows.
      bump([
        `children:${blockId}`,
        `properties:${blockId}`,
        // Refresh the tag's "Tagged blocks" listing so the freshly
        // tagged block appears there without a manual reload.
        `blocks-by-tag:${tag}`,
      ])
      // Stage 6: if the just-applied tag has required fields the block
      // hasn't filled, auto-open the inline prompt under the row. We
      // query *after* the tag is saved so the backend sees the full
      // tag set when checking schema. Errors here are non-fatal — the
      // tag is already applied; worst case the user fills the field
      // later via the warning chip.
      try {
        const missing = await localDataService.getMissingRequiredProps(blockId, tag)
        if (missing.length > 0) {
          requiredFields.open(blockId)
        }
      } catch {
        // ignore — prompt is best-effort
      }
    },
    [blockId, bump, requiredFields],
  )

  const removeTag = useCallback(
    async (tag: string) => {
      await localDataService.removeTag(blockId, tag)
      setTags((prev) => prev.filter((t) => t !== tag))
      bump([`properties:${blockId}`, `blocks-by-tag:${tag}`])
    },
    [blockId, bump],
  )

  return { tags, tagsLoaded, addTag, removeTag }
}
