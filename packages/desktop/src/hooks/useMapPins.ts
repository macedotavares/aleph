import { useEffect, useState } from 'react'
import type { MapPin } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { onPinChanges } from '../services/graph-changes.js'

/**
 * The Map's pins (docs/plans/map-section.md, part 2): every place, read once
 * as the map opens, then only the places each change set names, so a note
 * written beside an open Map moves its count. Null until the first read.
 */
export function useMapPins(): MapPin[] | null {
  const [pins, setPins] = useState<MapPin[] | null>(null)
  useEffect(() => {
    let live = true
    // Reads land in order: a later one for a pin replaces an earlier one.
    let queue = Promise.resolve()
    const take = (read: () => Promise<{ named: readonly string[] | 'all'; pins: MapPin[] }>) => {
      queue = queue.then(async () => {
        const { named, pins: got } = await read()
        if (!live) return
        setPins((prev) => {
          if (named === 'all' || prev === null) return got
          const asked = new Set(named)
          const byId = new Map(got.map((p) => [p.id, p]))
          // A place named and not answered is gone: trashed, or no place now.
          const kept = prev.filter((p) => !asked.has(p.id) || byId.has(p.id)).map((p) => byId.get(p.id) ?? p)
          const known = new Set(prev.map((p) => p.id))
          return [...kept, ...got.filter((p) => !known.has(p.id))]
        })
      }).catch(() => { /* why: the pins keep what they show. */ })
    }
    take(async () => ({ named: 'all', pins: await localDataService.getMapPins() }))
    const off = onPinChanges((named) => { take(async () => ({ named, pins: await localDataService.getMapPins(named === 'all' ? undefined : named) })) })
    return () => {
      live = false
      off()
    }
  }, [])
  return pins
}
