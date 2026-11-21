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
  return useSearchBlocksRead(query, exclude).results
}

/**
 * The same search, with `answeredFor`: the query whose results `results` holds
 * (null before any answer, and while the query is off). A caller that offers
 * something because a search found nothing waits until `answeredFor` is the
 * query it asked.
 */
export function useSearchBlocksRead(
  query: string | null,
  exclude?: string,
): { results: BlockWithPlacement[]; answeredFor: string | null } {
  const [state, setState] = useState<{ results: BlockWithPlacement[]; answeredFor: string | null }>({
    results: [],
    answeredFor: null,
  })

  useEffect(() => {
    if (query === null || query.length === 0) {
      setState({ results: [], answeredFor: null })
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      localDataService.searchBlocks(query).then((found) => {
        if (cancelled) return
        setState({
          results: exclude === undefined ? found : found.filter((r) => r.block.id !== exclude),
          answeredFor: query,
        })
      })
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, exclude])

  return state
}
