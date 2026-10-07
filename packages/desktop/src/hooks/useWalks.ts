// Walks read from the log (TR3, docs/plans/trails.md): a day's, and a node's
// Came by. Each is read when its page opens and holds while you stay, so a
// row written on the page doesn't push the page down; Keep bumps
// `WALKS_TOPIC` to read again, and an undo or a redo bumps every topic.

import { useEffect, useState } from 'react'
import type { ShownWalk } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

export const WALKS_TOPIC = 'walks'

function useWalksRead(read: (() => Promise<ShownWalk[]>) | null, key: string): ShownWalk[] | null {
  const version = useTopicVersion(WALKS_TOPIC)
  const [walks, setWalks] = useState<{ key: string; walks: ShownWalk[] } | null>(null)
  useEffect(() => {
    if (read === null) return
    let live = true
    read().then(
      w => { if (live) setWalks({ key, walks: w }) },
      // The log is a convenience: a walk that can't be read shows nothing.
      () => { if (live) setWalks({ key, walks: [] }) },
    )
    return () => { live = false }
    // `read` is rebuilt each render; `key` names what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version])
  return walks !== null && walks.key === key ? walks.walks : null
}

/** A day's walks, newest first; null until read. */
export function useDayWalks(date: Date | null): ShownWalk[] | null {
  const key = date === null ? '' : `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  return useWalksRead(
    date === null ? null : () => localDataService.listDayWalks(date.getFullYear(), date.getMonth() + 1, date.getDate()),
    key,
  )
}

/** A node's Came by, newest first; null until read. */
export function useCameBy(blockId: string): ShownWalk[] | null {
  return useWalksRead(() => localDataService.listWalksTo(blockId), blockId)
}
