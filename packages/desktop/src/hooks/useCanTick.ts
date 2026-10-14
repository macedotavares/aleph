import { useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

/**
 * Whether a tick can happen on the block: it has its checkbox, or a tag that
 * makes it a task. Its Date values then offer a repeat (DT4,
 * docs/plans/datetime.md). Asked again when the block or its tags change.
 */
export function useCanTick(blockId: string, tags: readonly string[]): boolean {
  const blockVersion = useTopicVersion(`block:${blockId}`)
  const tagsKey = tags.join('\n')
  const [can, setCan] = useState(false)
  useEffect(() => {
    let cancelled = false
    void localDataService.canTick(blockId).then((yes) => { if (!cancelled) setCan(yes) }, () => {})
    return () => { cancelled = true }
  }, [blockId, blockVersion, tagsKey])
  return can
}
