import { useEffect, useRef, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { afterPause } from '../lib/typing-pause.js'

export interface TagSearch {
  tags: string[]
  /** The query `tags` answers; null before any answer, and while off. */
  answeredFor: string | null
}

export function useSearchTags(query: string | null): TagSearch {
  // The results and the query they answer.
  const [answered, setAnswered] = useState<{ query: string | null; tags: string[] }>({ query: null, tags: [] })
  const initialized = useRef(false)

  useEffect(() => {
    if (query === null) {
      setAnswered({ query: null, tags: [] })
      return
    }
    // A reply to a query since replaced never lands.
    let live = true
    const run = () => void localDataService.searchTags(query).then((tags) => { if (live) setAnswered({ query, tags }) })
    // First call: no debounce so the UI is ready immediately.
    if (!initialized.current) {
      initialized.current = true
      run()
      return () => { live = false }
    }
    const off = afterPause(run, 150)
    return () => { live = false; off() }
  }, [query])

  return { tags: answered.tags, answeredFor: answered.query }
}
