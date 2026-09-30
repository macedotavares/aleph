import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/** How many Matches Cmd+F lists. */
const LIMIT = 12

/**
 * Cmd+F's Matches (docs/plans/s3-search-box.md): what is typed, in a heading
 * or a note, then a typo's closest, as you type. A slower answer never
 * replaces a newer one.
 */
export function useSearchMatches(query: string): BlockWithPlacement[] {
  const [results, setResults] = useState<BlockWithPlacement[]>([])
  useEffect(() => {
    if (query.trim() === '') {
      setResults([])
      return
    }
    let current = true
    const timer = setTimeout(() => {
      void localDataService.searchMatches(query, LIMIT).then((rows) => { if (current) setResults(rows) })
    }, 100)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])
  return results
}
