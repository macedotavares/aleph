import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { afterPause } from '../lib/typing-pause.js'

/** How many results Cmd+F lists, and Connect…'s picker, which reads its list (TQ4). */
export const SEARCH_ALL_LIMIT = 10
/** It asks once the typing pauses this long. */
export const PAUSE_MS = 120

/**
 * Cmd+F's one list (docs/plans/s3-search-box.md, "One list"): what the text
 * search and the meaning index find, merged and ranked in the main process,
 * asked for once the typing pauses. A slower answer never replaces a newer
 * one; `pending` holds while the answer to what's typed hasn't come.
 */
export function useSearchAll(query: string): { results: BlockWithPlacement[]; pending: boolean } {
  // The results with the query they answer, so a render that comes before
  // the answer knows it is waiting, and shows no "No results" meanwhile.
  const [answer, setAnswer] = useState<{ query: string; results: BlockWithPlacement[] }>({ query: '', results: [] })
  useEffect(() => {
    if (query.trim() === '') {
      setAnswer({ query, results: [] })
      return
    }
    let current = true
    const off = afterPause(() => {
      localDataService.searchAll(query, SEARCH_ALL_LIMIT).then(
        (results) => { if (current) setAnswer({ query, results }) },
        () => { if (current) setAnswer({ query, results: [] }) },
      )
    }, PAUSE_MS)
    return () => {
      current = false
      off()
    }
  }, [query])
  return { results: answer.results, pending: query.trim() !== '' && answer.query !== query }
}
