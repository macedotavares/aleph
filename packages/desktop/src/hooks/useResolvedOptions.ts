import { useEffect, useMemo, useState } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { resolveOptions, type ResolvedOption } from '../lib/property-options.js'

// Resolve a property def's option-source ids to a flat, ordered list of
// option blocks. Refreshes whenever the global data version bumps —
// edits to any source (rename, child add/remove, search query change)
// flow through that signal. We deliberately don't subscribe to per-
// source topics: option sources can be search blocks whose results
// depend on the wider graph, so a coarse "anything changed" trigger is
// the only correct invalidation. Cheap to recompute (one getBlock per
// source plus a getChildren / executeSearchQuery).
export function useResolvedOptions(sourceIds: string[] | null | undefined) {
  const { version } = useDataVersion()
  const [options, setOptions] = useState<ResolvedOption[]>([])
  const [loading, setLoading] = useState(false)

  // Stable cache key so the effect doesn't re-fire when an equal array
  // is re-built on every render.
  const key = useMemo(
    () => (sourceIds && sourceIds.length > 0 ? sourceIds.join('|') : ''),
    [sourceIds],
  )

  useEffect(() => {
    if (!sourceIds || sourceIds.length === 0) {
      setOptions([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    resolveOptions(sourceIds)
      .then(result => {
        if (cancelled) return
        setOptions(result)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        console.error('[property-options] resolve failed', err)
        setOptions([])
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version])

  return { options, loading }
}
