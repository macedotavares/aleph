import { useEffect, useState } from 'react'
import type { Block } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export function usePropertyValueSuggestions(
  propertyDefId: string,
  query: string,
  excludeBlockId: string | null,
  enabled: boolean,
): Block[] {
  const [results, setResults] = useState<Block[]>([])

  useEffect(() => {
    if (!enabled || !propertyDefId) {
      setResults([])
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      localDataService
        .getPropertyValueSuggestions(propertyDefId, query, excludeBlockId)
        .then((rs) => { if (!cancelled) setResults(rs) })
        .catch(() => { if (!cancelled) setResults([]) })
    }, 100)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [propertyDefId, query, excludeBlockId, enabled])

  return results
}
