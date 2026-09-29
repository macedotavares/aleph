import { useEffect, useState } from 'react'
import type { PrimitiveType } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { resolveOptions, type ResolvedOption } from '../lib/property-options.js'

// Resolve a property def's options to a flat, ordered list. Refreshes
// on any global data-version bump — edits to the def's children,
// rename of a child's source, child added to a parent source, search
// query change, etc. — all flow through that signal.
//
// Pass `null` (or empty string) to short-circuit (used when a value
// editor wants to disable the constraint).
export function useResolvedOptions(propertyDefId: string | null, type: PrimitiveType | undefined) {
  const { version } = useDataVersion()
  const [options, setOptions] = useState<ResolvedOption[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!propertyDefId) {
      setOptions([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    resolveOptions(propertyDefId, type)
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
  }, [propertyDefId, type, version])

  return { options, loading }
}
