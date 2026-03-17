import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export function useSearchBlocks(query: string | null): BlockWithPlacement[] {
  const [results, setResults] = useState<BlockWithPlacement[]>([])

  useEffect(() => {
    if (query === null || query.length === 0) {
      setResults([])
      return
    }
    const timer = setTimeout(() => {
      localDataService.searchBlocks(query).then(setResults)
    }, 150)
    return () => clearTimeout(timer)
  }, [query])

  return results
}
