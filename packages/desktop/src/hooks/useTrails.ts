import { useEffect, useState } from 'react'
import type { TrailRecord } from '@aleph/shared'
import { childrenTopic, useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

/**
 * The trails asking "connect `from` to `to`", the newest first (TQ3): the
 * answer page reads a result Kept when one holds its stops. Read again
 * after every write, so Keep and its undo show at once.
 */
export function useKeptTrails(from: string, to: string): TrailRecord[] {
  const { version } = useDataVersion()
  const [trails, setTrails] = useState<TrailRecord[]>([])
  useEffect(() => {
    let current = true
    localDataService.getKeptTrails(from, to).then(
      (next) => { if (current) setTrails(next) },
      () => {},
    )
    return () => { current = false }
  }, [from, to, version])
  return trails
}

/**
 * A trail's question and its path as its rows read (TQ3), or null for a
 * block that is no trail; read again when its rows change.
 */
export function useTrail(trailId: string): TrailRecord | null {
  const { version } = useDataVersion()
  const rows = useTopicVersion(childrenTopic(trailId))
  const [trail, setTrail] = useState<TrailRecord | null>(null)
  useEffect(() => {
    let current = true
    localDataService.getTrail(trailId).then(
      (next) => { if (current) setTrail(next) },
      () => {},
    )
    return () => { current = false }
  }, [trailId, version, rows])
  return trail
}
