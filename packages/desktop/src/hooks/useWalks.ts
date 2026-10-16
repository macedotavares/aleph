// Walks read from the log (TR3, docs/plans/trails.md): a day's, and a node's
// Came by. Each is read when its page opens, by any way back to it (a
// section keeps its page mounted, so the view says), and holds while you
// stay, so a row written on the page doesn't push the page down. Keep and
// Discard bump `WALKS_TOPIC` to read again, and an undo or a redo bumps
// every topic.

import { useEffect, useState } from 'react'
import type { ShownWalk } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'

export const WALKS_TOPIC = 'walks'

// A day's walks read ahead of its section's mount (the continuous calendar's
// days, `useDayPreload`), so the section shows in the day's first frame.
// Read by the next mount while no walk was kept or dropped since; dropped
// once a fresh read arrives, or after a while unread.
const PRIME_TTL_MS = 30_000
const primedDays = new Map<string, { walks: ShownWalk[]; at: number; version: number }>()

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

function primedDay(key: string, version: number): ShownWalk[] | null {
  const p = primedDays.get(key)
  if (p === undefined) return null
  if (performance.now() - p.at > PRIME_TTL_MS || p.version !== version) {
    primedDays.delete(key)
    return null
  }
  return p.walks
}

/** A day's walks, read ahead and primed if no walk was kept or dropped meanwhile. */
export async function preloadDayWalks(date: Date, versionOf: (topic: string) => number): Promise<void> {
  const at = versionOf(WALKS_TOPIC)
  const walks = await localDataService.listDayWalks(date.getFullYear(), date.getMonth() + 1, date.getDate()).catch(() => [])
  if (versionOf(WALKS_TOPIC) === at) primedDays.set(dayKey(date), { walks, at: performance.now(), version: at })
}

function useWalksRead(
  read: (() => Promise<ShownWalk[]>) | null,
  key: string,
  primed?: (key: string, version: number) => ShownWalk[] | null,
): ShownWalk[] | null {
  const version = useTopicVersion(WALKS_TOPIC)
  // A new view object for every way into a page.
  const { view } = useNavigationContext()
  const [walks, setWalks] = useState<{ key: string; walks: ShownWalk[] } | null>(() => {
    const p = primed?.(key, version) ?? null
    return p === null ? null : { key, walks: p }
  })
  useEffect(() => {
    if (read === null) return
    let live = true
    read().then(
      w => {
        if (!live) return
        if (primed !== undefined) primedDays.delete(key)
        setWalks({ key, walks: w })
      },
      // The log is a convenience: a walk that can't be read shows nothing.
      () => { if (live) setWalks({ key, walks: [] }) },
    )
    return () => { live = false }
    // `read` is rebuilt each render; `key` names what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version, view])
  return walks !== null && walks.key === key ? walks.walks : primed?.(key, version) ?? null
}

/** A day's walks, newest first; null until read. */
export function useDayWalks(date: Date | null): ShownWalk[] | null {
  const key = date === null ? '' : dayKey(date)
  return useWalksRead(
    date === null ? null : () => localDataService.listDayWalks(date.getFullYear(), date.getMonth() + 1, date.getDate()),
    key,
    primedDay,
  )
}

/** A node's Came by, newest first; null until read. */
export function useCameBy(blockId: string): ShownWalk[] | null {
  return useWalksRead(() => localDataService.listWalksTo(blockId), blockId)
}
