import { useEffect, useState } from 'react'
import type { TrailAnswer } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/**
 * The answer to "connect X to Y" (TQ1, docs/plans/trail-queries.md), read
 * when the page opens: the paths stay put while you read and edit their
 * stops. A dismissal (`dismissed`, each path by its stops, TQ3) asks again;
 * the answer on screen stays until the new one comes. Null while the first
 * is read, or while `enabled` is false; `failed` when the read threw.
 */
export function useTrailAnswer(
  from: string,
  to: string,
  dismissed: ReadonlyArray<readonly string[]> = NONE_DISMISSED,
  enabled = true,
): { answer: TrailAnswer | null; failed: boolean } {
  const [state, setState] = useState<{ answer: TrailAnswer | null; failed: boolean }>({ answer: null, failed: false })
  // A new question starts from nothing; a dismissal keeps the answer up.
  const [asked, setAsked] = useState(`${from} ${to}`)
  if (asked !== `${from} ${to}`) {
    setAsked(`${from} ${to}`)
    setState({ answer: null, failed: false })
  }
  useEffect(() => {
    if (!enabled) return
    let current = true
    localDataService.connectTrail(from, to, dismissed).then(
      (answer) => { if (current) setState({ answer, failed: false }) },
      () => { if (current) setState({ answer: null, failed: true }) },
    )
    return () => { current = false }
  }, [from, to, dismissed, enabled])
  return state
}

const NONE_DISMISSED: ReadonlyArray<readonly string[]> = []
