import { useEffect, useRef, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'

export function useSearchTags(query: string | null): { tags: string[]; loading: boolean } {
  const [results, setResults] = useState<string[]>([])
  const [loading, setLoading] = useState(query !== null)
  const initialized = useRef(false)

  useEffect(() => {
    if (query === null) {
      setResults([])
      setLoading(false)
      return
    }
    // First call: no debounce so the UI is ready immediately.
    if (!initialized.current) {
      initialized.current = true
      setLoading(true)
      localDataService.searchTags(query).then(r => { setResults(r); setLoading(false) })
      return
    }
    setLoading(true)
    const timer = setTimeout(() => {
      localDataService.searchTags(query).then(r => { setResults(r); setLoading(false) })
    }, 150)
    return () => clearTimeout(timer)
  }, [query])

  return { tags: results, loading }
}
