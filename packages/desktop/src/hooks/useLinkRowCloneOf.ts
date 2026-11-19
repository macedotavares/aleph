import { useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'

/** Notified by nothing: a hook reading nothing listens to nothing. */
const IDLE_TOPIC = 'link-row-idle'

/**
 * The node a link-only row draws as a clone of, or null while the node shows
 * whole nowhere else (docs/plans/exact-clones.md): for a row whose text is one
 * link to `target`, saved or being typed, that no list brought. A row its list
 * brought carries it (`cloneOf`), which the landing keeps current. Read again
 * when the node's places change, or the row's own text or tags.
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
    () => localDataService.linkRowCloneOf(blockId, target!),
    shown,
  )
  return shown
}
