import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/**
 * `exclude`: a block left out of the results. A row's own link menus pass
 * the row: its text holds what is typed after `@`, so it matched its own
 * query, came first, and Enter linked the row to itself (TASKS.md,
 * 2026-10-08).
 */
export function useSearchBlocks(query: string | null, exclude?: string): BlockWithPlacement[] {
  const [results, setResults] = useState<BlockWithPlacement[]>([])

  useEffect(() => {
    if (query === null || query.length === 0) {
      setResults([])
      return
    }
    const timer = setTimeout(() => {
      localDataService.searchBlocks(query).then((found) => {
        setResults(exclude === undefined ? found : found.filter((r) => r.block.id !== exclude))
      })
    }, 150)
    return () => clearTimeout(timer)
  }, [query, exclude])

  return results
}
