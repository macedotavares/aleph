import { useEffect, useRef, useState } from 'react'
import type { BlockWithPlacement, SemanticStatus } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/** How many By meaning results Cmd+F lists. */
const LIMIT = 8
/** A query this short is noise to the model. */
export const MIN_MEANING_CHARS = 3
/** The model runs once the typing pauses. */
const PAUSE_MS = 250

/**
 * Cmd+F's By meaning (docs/plans/s3-search-box.md): the blocks closest in
 * meaning that Matches doesn't list, once the query has three characters and
 * the typing pauses. A slower answer never replaces a newer one.
 */
export function useSemanticSearch(
  query: string,
  exclude: readonly string[],
): { results: BlockWithPlacement[]; pending: boolean } {
  const [results, setResults] = useState<BlockWithPlacement[]>([])
  const [pending, setPending] = useState(false)
  const excludeRef = useRef(exclude)
  excludeRef.current = exclude
  useEffect(() => {
    if (query.trim().length < MIN_MEANING_CHARS) {
      setResults([])
      setPending(false)
      return
    }
    let current = true
    setPending(true)
    const timer = setTimeout(() => {
      localDataService.semanticSearch(query, LIMIT, [...excludeRef.current]).then(
        (rows) => { if (current) { setResults(rows); setPending(false) } },
        () => { if (current) { setResults([]); setPending(false) } },
      )
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query])
  return { results, pending }
}

/** How far the index has got, checked every second while it fills. */
export function useSemanticStatus(): SemanticStatus | null {
  const [status, setStatus] = useState<SemanticStatus | null>(null)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const check = () => {
      localDataService.semanticStatus().then(
        (s) => {
          if (!alive) return
          setStatus(s)
          const filling = s.total === 0 || s.indexed < s.total || s.indexing
          if (filling && s.model !== null && s.error === null) timer = setTimeout(check, 1000)
        },
        () => {},
      )
    }
    check()
    return () => {
      alive = false
      if (timer !== null) clearTimeout(timer)
    }
  }, [])
  return status
}
