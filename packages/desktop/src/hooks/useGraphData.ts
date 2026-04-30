import { useEffect, useState } from 'react'
import type { GraphData } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

export function useGraphData() {
  const version = useTopicVersion('graph')
  const [data, setData] = useState<GraphData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    localDataService.getGraphData()
      .then(d => {
        if (cancelled) return
        setData(d)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        console.error('[graph] getGraphData failed:', err)
        setError(String(err?.message ?? err))
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [version])

  return { data, loading, error }
}
