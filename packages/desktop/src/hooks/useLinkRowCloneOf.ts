import { useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'
import { present } from '@aleph/shared'

/** Notified by nothing: a hook reading nothing listens to nothing. */
const IDLE_TOPIC = 'link-row-idle'

/**
 * The node a link alone on a row draws as a clone of, or null while the node
 * has no other place (docs/plans/exact-clones.md, revised 2026-11-19): for a
 * row whose text is one link to `target`, saved or being typed, with nothing
 * under it, counted as one of the node's places wherever it stands. Read
 * again when the node's places change, or the row's own text or tags.
 */
export function useLinkRowCloneOf(blockId: string, target: string | null, enabled = true): string | null {
  const on = enabled && target !== null
  const targetVersion = useTopicVersion(on ? `block:${target}` : IDLE_TOPIC)
  const rowVersion = useTopicVersion(on ? `block:${blockId}` : IDLE_TOPIC)
  const [read, setRead] = useState<{ blockId: string; target: string; cloneOf: string | null } | null>(null)
  useEffect(() => {
    if (!on) return
    let cancelled = false
    localDataService.linkRowCloneOf(blockId, target).then(
      (cloneOf) => {
        if (!cancelled) setRead({ blockId, target, cloneOf })
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [on, blockId, target, targetVersion, rowVersion])
  const shown = on && read !== null && read.blockId === blockId && read.target === target ? read.cloneOf : null
  useShownCheck(
    on && read !== null && read.blockId === blockId && read.target === target ? `whether ${blockId} draws as a clone of ${target}` : null,
    () => localDataService.linkRowCloneOf(blockId, present(target)),
    shown,
  )
  return shown
}
