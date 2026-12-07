import { useEffect, useState } from 'react'
import { picksNodes, type PrimitiveType, type ValuesMode, present } from '@aleph/shared'
import { useShowBlocks, useTopicVersions } from '../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC, PROPERTY_DEFINITIONS_TOPIC } from '../services/data-version-bridge.js'
import { resolveOptions, type ResolvedOption } from '../lib/property-options.js'
import { localDataService } from '../services/local-data-service.js'
import { useShownCheck } from '../lib/shown-check.js'

// Resolve a property def's options to a flat, ordered list. Refreshes when
// what it read changes (EA6): the def's children, its options container's
// rows, a source's rows, a source renamed, a definition changed; a field
// whose options are a search's results runs it again at every write, as a
// search node on screen does until EA8.
//
// Pass `null` (or empty string) to short-circuit (used when a value
// editor wants to disable the constraint).
export function useResolvedOptions(propertyDefId: string | null, type: PrimitiveType | undefined, mode: ValuesMode | undefined) {
  const nodes = picksNodes(type, mode)
  const topic = propertyDefId ? `options:${propertyDefId}` : 'options:'
  const version = useTopicVersions(nodes ? [topic, PROPERTY_DEFINITIONS_TOPIC, GRAPH_CHANGED_TOPIC] : [topic, PROPERTY_DEFINITIONS_TOPIC])
  const [options, setOptions] = useState<ResolvedOption[]>([])
  const [loading, setLoading] = useState(false)
  const [readFor, setReadFor] = useState<string | null>(null)
  // The row its options sit under, whose first option has no row to say so.
  const [container, setContainer] = useState<string | null>(null)

  useEffect(() => {
    if (!propertyDefId) {
      setOptions([])
      setLoading(false)
      setReadFor(null)
      return
    }
    let cancelled = false
    setLoading(true)
    Promise.all([
      resolveOptions(propertyDefId, type, mode),
      nodes ? Promise.resolve(null) : localDataService.getOptionsContainer(propertyDefId),
    ])
      .then(([result, holder]) => {
        if (cancelled) return
        setOptions(result)
        setContainer(holder)
        setLoading(false)
        setReadFor(propertyDefId)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        console.error('[property-options] resolve failed', err)
        setOptions([])
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [propertyDefId, type, mode, nodes, version])

  // The lists it read: the def's, its container's, each source's. And the
  // blocks it shows.
  const sources = [...new Set(options.map(o => o.sourceBlockId))]
  useShowBlocks(
    propertyDefId ? topic : null,
    [...new Set([...sources, ...options.map(o => o.block.block.id)])].sort(),
    propertyDefId ? [...new Set([propertyDefId, ...(container === null ? [] : [container]), ...sources])].sort() : [],
  )
  useShownCheck(
    propertyDefId && readFor === propertyDefId && !loading && !nodes ? `the options of ${propertyDefId}` : null,
    () => resolveOptions(present(propertyDefId), type, mode),
    options,
  )

  // `answered`: the read for this field has landed. Until then `options` is
  // empty because nothing has been read, which says nothing about the field.
  return { options, loading, answered: propertyDefId !== null && readFor === propertyDefId && !loading }
}
