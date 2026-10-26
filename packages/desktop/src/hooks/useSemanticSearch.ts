import { useEffect, useState } from 'react'
import type { SemanticStatus } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { SEMANTIC_STATUS_TOPIC } from '../lib/land-changes.js'
import { localDataService } from '../services/local-data-service.js'

/**
 * How far the index has got, read again at every pass's end, which a change
 * set says (EA9, docs/plans/ea9-semantic-index-by-change.md, §4).
 */
export function useSemanticStatus(): SemanticStatus | null {
  const passed = useTopicVersion(SEMANTIC_STATUS_TOPIC)
  const [status, setStatus] = useState<SemanticStatus | null>(null)
  useEffect(() => {
    let alive = true
    localDataService.semanticStatus().then(
      (s) => {
        if (alive) setStatus(s)
      },
      () => {},
    )
    return () => {
      alive = false
    }
  }, [passed])
  return status
}
