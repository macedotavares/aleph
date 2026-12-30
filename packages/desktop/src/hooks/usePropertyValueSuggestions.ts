import { useEffect, useState } from 'react'
import type { Block } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { afterPause } from '../lib/typing-pause.js'

export function usePropertyValueSuggestions(
  propertyDefId: string,
  query: string,
  excludeBlockId: string | null,
  enabled: boolean,
): { results: Block[]; answeredFor: string | null } {
  // `answeredFor`: the query `results` was read for (null while off), so a
  // caller that acts on the list can wait for the answer to the current query.
  const [state, setState] = useState<{ results: Block[]; answeredFor: string | null }>({ results: [], answeredFor: null })

  useEffect(() => {
    if (!enabled || !propertyDefId) {
      setState({ results: [], answeredFor: null })
      return
    }
    let cancelled = false
    const off = afterPause(() => {
      localDataService
        .getPropertyValueSuggestions(propertyDefId, query, excludeBlockId)
        .then((rs) => { if (!cancelled) setState({ results: rs, answeredFor: query }) })
        .catch(() => { if (!cancelled) setState({ results: [], answeredFor: query }) })
    }, 100)
    return () => {
      cancelled = true
      off()
    }
  }, [propertyDefId, query, excludeBlockId, enabled])

  return state
}
