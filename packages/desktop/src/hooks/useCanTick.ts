import { useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersions } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'

/**
 * Whether a tick can happen on the block: it has its checkbox, or a tag that
 * makes it a task. Its Date values then offer a repeat (DT4,
 * docs/plans/datetime.md). Asked again when the block or its tags change,
 * when it or a block above it moves (a day can't be ticked), and when a
 * tag's task setting changes (`can-tick:<id>`, `lib/land-changes.ts`).
 */
export function useCanTick(blockId: string, tags: readonly string[]): boolean {
  const version = useTopicVersions([`block:${blockId}`, `can-tick:${blockId}`])
  const tagsKey = tags.join('\n')
  const [can, setCan] = useState<{ blockId: string; can: boolean } | null>(null)
  useEffect(() => {
    let cancelled = false
    void localDataService.canTick(blockId).then((yes) => { if (!cancelled) setCan({ blockId, can: yes }) }, () => {})
    return () => { cancelled = true }
  }, [blockId, version, tagsKey])
  const read = can?.blockId === blockId ? can.can : null
  useShownCheck(read === null ? null : `whether ${blockId} can be ticked`, () => localDataService.canTick(blockId), read)
  return read ?? false
}
