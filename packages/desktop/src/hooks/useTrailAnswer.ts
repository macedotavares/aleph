import { useEffect, useState } from 'react'
import type { TrailAnswer } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/**
 * The answer to "connect X to Y" (TQ1, docs/plans/trail-queries.md), read
 * once when the page opens: the paths stay put while you read and edit their
 * stops. Null while it is read; `failed` when the read threw.
 */
export function useTrailAnswer(from: string, to: string): { answer: TrailAnswer | null; failed: boolean } {
  const [state, setState] = useState<{ answer: TrailAnswer | null; failed: boolean }>({ answer: null, failed: false })
  useEffect(() => {
    let current = true
    setState({ answer: null, failed: false })
    localDataService.connectTrail(from, to).then(
      (answer) => { if (current) setState({ answer, failed: false }) },
      () => { if (current) setState({ answer: null, failed: true }) },
    )
    return () => { current = false }
  }, [from, to])
  return state
}
