import { useEffect, useMemo, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

export type TagSchemaMap = Map<string, Set<string>>

// Resolve a list of tags to a Map<tag, Set<propertyId>> describing each
// tag's schema. Re-fetches when the tag set changes or when DataVersion
// bumps, so live edits to a tag's schema propagate.
export function useTagSchemas(tags: string[]): {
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
        localDataService.getTagSchema(tag).then((rows) => {
          const ids = new Set<string>()
          for (const r of rows) ids.add(r.propertyId)
          return [tag, ids] as const
        }),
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
  }, [tagsKey, version])

  return { schemas, loading }
}
