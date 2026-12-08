import { useEffect, useMemo, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersions } from '../contexts/DataVersion.js'
import { PROPERTY_DEFINITIONS_TOPIC, TAG_SETTINGS_TOPIC } from '../services/data-version-bridge.js'
import { useShownCheck } from '../lib/shown-check.js'

export type TagSchemaMap = Map<string, Set<string>>

// Resolve a list of tags to a Map<tag, Set<propertyId>> describing each
// tag's schema. Re-fetches when the tag set changes, or a tag's settings or
// a definition do (EA6), so live edits to a tag's schema propagate. `inherited` adds the
// fields each tag has through the tags it extends (T7): what a block with
// the tag carries, which a search reads; without it, the tag's own
// bindings, which binding a field reads.
export function useTagSchemas(tags: string[], inherited = false): {
  schemas: TagSchemaMap
  loading: boolean
} {
  const version = useTopicVersions(SCHEMA_TOPICS)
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
    readSchemas(uniqueTags, inherited).then(
      (read) => {
        if (cancelled) return
        setSchemas(read)
        setLoading(false)
      },
      (e: unknown) => {
        console.error(`[fields] reading the fields of the tags ${tagsKey} failed`, e)
        // The fields it showed stay: dropping them would take every tag's
        // fields off the page for one read that failed.
        if (!cancelled) setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the effect reads other values as they stand when it runs; the list names its triggers
  }, [tagsKey, version, inherited])

  useShownCheck(
    loading || uniqueTags.length === 0 ? null : `the fields of the tags ${tagsKey}${inherited ? ', inherited' : ''}`,
    () => readSchemas(uniqueTags, inherited),
    schemas,
  )
  return { schemas, loading }
}

const SCHEMA_TOPICS = [TAG_SETTINGS_TOPIC, PROPERTY_DEFINITIONS_TOPIC]

/** Each tag's fields, as the hook reads them. */
function readSchemas(tags: readonly string[], inherited: boolean): Promise<TagSchemaMap> {
  return Promise.all(
    tags.map((tag) =>
      inherited
        ? localDataService.getTagFieldIds(tag).then((ids) => [tag, new Set(ids)] as const)
        : localDataService.getTagSchema(tag).then((rows) => [tag, new Set(rows.map((r) => r.propertyId))] as const),
    ),
  ).then((entries) => new Map(entries))
}
