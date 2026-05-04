import { useEffect, useState } from 'react'
import type { SearchQuery } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

export function useSearchQuery(blockId: string) {
  const topic = `search:${blockId}`
  const version = useTopicVersion(topic)
  const [query, setQuery] = useState<SearchQuery | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!blockId) {
      setQuery(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    localDataService.getSearchQuery(blockId).then((q) => {
      if (cancelled) return
      setQuery(q ?? { filter: null })
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [blockId, version])

  return { query, loading }
}
