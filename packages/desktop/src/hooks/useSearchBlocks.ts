import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { afterPause } from '../lib/typing-pause.js'

/**
 * `exclude`: a block left out of the results. A row's own link menus pass
 * the row: its text holds what is typed after `@`, so it matched its own
 * query, came first, and Enter linked the row to itself (TASKS.md,
 * 2026-10-08).
 */
export function useSearchBlocks(query: string | null, exclude?: string | readonly string[], recentWhenEmpty = false): BlockWithPlacement[] {
  return useSearchBlocksRead(query, exclude, recentWhenEmpty).results
}

/**
 * The same search, with `answeredFor`: the query whose results `results` holds
 * (null before any answer, and while the query is off). A caller that offers
 * something because a search found nothing waits until `answeredFor` is the
 * query it asked.
 */
export function useSearchBlocksRead(
  query: string | null,
  exclude?: string | readonly string[],
  /**
   * An empty query lists the nodes edited last (`recentBlocks`, as Move to…
   * opens), read at once with no wait for a key. It stays the query's own
   * empty answer (`answeredFor` is `''`); a typed query searches as before.
   */
  recentWhenEmpty = false,
): { results: BlockWithPlacement[]; answeredFor: string | null } {
  const [state, setState] = useState<{ results: BlockWithPlacement[]; answeredFor: string | null }>({
    results: [],
    answeredFor: null,
  })

  const excluded = exclude === undefined ? '' : typeof exclude === 'string' ? exclude : exclude.join('\u0000')

  useEffect(() => {
    const left = new Set(excluded === '' ? [] : excluded.split('\u0000'))
    const keep = (found: BlockWithPlacement[]) => (left.size === 0 ? found : found.filter((r) => !left.has(r.block.id)))
    if (query === null || (query.length === 0 && !recentWhenEmpty)) {
      setState({ results: [], answeredFor: null })
      return
    }
    let cancelled = false
    if (query.length === 0) {
      // The keystroke has landed; the list fills when the read answers.
      void localDataService.recentBlocks().then((found) => {
        if (!cancelled) setState({ results: keep(found), answeredFor: '' })
      })
      return () => {
        cancelled = true
      }
    }
    const off = afterPause(() => {
      void localDataService.searchBlocks(query).then((found) => {
        if (cancelled) return
        setState({ results: keep(found), answeredFor: query })
      })
    }, 150)
    return () => {
      cancelled = true
      off()
    }
  }, [query, excluded, recentWhenEmpty])

  // The recent list answers the empty query alone: once a character is typed
  // it is dropped in that render, so no caller offers a node that was never
  // matched to the typed text (Enter picked one in the 150 ms before the
  // search answered). A typed query's own stale results are as they were.
  if (state.answeredFor === '' && query !== '') return { results: [], answeredFor: null }
  return state
}
