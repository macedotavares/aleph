import { useEffect, useState } from 'react'
import type { BlockWithPlacement, SearchQuery } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

// Refresh whenever the search config changes, the underlying graph mutates
// (any block edit / tag / property write bumps the global topic), or the
// owning block is invalidated. We deliberately don't subscribe to a tight
// per-property topic — the filter shape is open-ended, so a coarse
// "anything changed" signal is the simplest correct option.
export function useSearchResults(blockId: string, query: SearchQuery | null) {
  const searchTopic = `search:${blockId}`
  const searchVersion = useTopicVersion(searchTopic)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  const [loading, setLoading] = useState(true)

  // Stable cache key so the effect doesn't fire when an equal query is
  // re-built each render.
  const queryKey = query ? JSON.stringify(query) : '__empty__'

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    if (!query || !blockId) {
      setItems([])
      setLoading(false)
      return
    }
    localDataService
      .executeSearchQuery(blockId, query)
      .then((results) => {
        if (cancelled) return
        setItems(results)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        // Surface the error to the console; the panel already renders the
        // current `items` and the user can edit the query to recover.
        console.error('[search] execute failed', err)
        setItems([])
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [blockId, queryKey, searchVersion])

  return { items, loading }
}
