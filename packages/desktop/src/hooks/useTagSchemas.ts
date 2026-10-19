import { useEffect, useMemo, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

export type TagSchemaMap = Map<string, Set<string>>

// Resolve a list of tags to a Map<tag, Set<propertyId>> describing each
// tag's schema. Re-fetches when the tag set changes or when DataVersion
// bumps, so live edits to a tag's schema propagate. `inherited` adds the
// fields each tag has through the tags it extends (T7): what a block with
// the tag carries, which a search reads; without it, the tag's own
// bindings, which binding a field reads.
export function useTagSchemas(tags: string[], inherited = false): {
  schemas: TagSchemaMap
  loading: boolean
} {
  const { version } = useDataVersion()
  const uniqueTags = useMemo(() => {
    const set = new Set(tags.filter((t) => t.length > 0))
    return Array.from(set).sort()
  }, [tags])
  const tagsKey = JSON.stringify(uniqueTags)

  const [schemas, setSchemas] = useState<TagSchemaMap>(new Map())
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (uniqueTags.length === 0) {
      setSchemas(new Map())
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    Promise.all(
      uniqueTags.map((tag) =>
        inherited
          ? localDataService.getTagFieldIds(tag).then((ids) => [tag, new Set(ids)] as const)
          : localDataService.getTagSchema(tag).then((rows) => [tag, new Set(rows.map((r) => r.propertyId))] as const),
      ),
    ).then((entries) => {
      if (cancelled) return
      setSchemas(new Map(entries))
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagsKey, version, inherited])

  return { schemas, loading }
}
