import { useEffect, useState } from 'react'
import type { SemanticStatus } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/** How far the index has got, checked every second while it fills. */
export function useSemanticStatus(): SemanticStatus | null {
  const [status, setStatus] = useState<SemanticStatus | null>(null)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const check = () => {
      localDataService.semanticStatus().then(
        (s) => {
          if (!alive) return
          setStatus(s)
          const filling = s.total === 0 || s.indexed < s.total || s.indexing
          if (filling && s.model !== null && s.error === null) timer = setTimeout(check, 1000)
        },
        () => {},
      )
    }
    check()
    return () => {
      alive = false
      if (timer !== null) clearTimeout(timer)
    }
  }, [])
  return status
}

// ---------------------------------------------------------------------------
// The index finishing a pass (S4, docs/plans/s4-meaning-in-search-nodes.md)
// ---------------------------------------------------------------------------

/** One shared poll serves every subscriber, and only runs while one exists. */
const fillSubscribers = new Set<() => void>()
let fillTimer: ReturnType<typeof setTimeout> | null = null
let wasFilling = false

function pollFill(): void {
  localDataService.semanticStatus().then(
    (s) => {
      if (fillSubscribers.size === 0) {
        fillTimer = null
        return
      }
      const filling =
        s.model !== null && s.error === null && (s.total === 0 || s.indexed < s.total || s.indexing)
      if (wasFilling && !filling) for (const cb of fillSubscribers) cb()
      wasFilling = filling
      // A save starts a new pass, so the poll keeps going while subscribed,
      // slower once the index is full.
      fillTimer = setTimeout(pollFill, filling ? 1000 : 3000)
    },
    () => {
      if (fillSubscribers.size === 0) {
        fillTimer = null
        return
      }
      fillTimer = setTimeout(pollFill, 5000)
    },
  )
}

function subscribeFill(cb: () => void): () => void {
  fillSubscribers.add(cb)
  if (fillTimer === null) pollFill()
  return () => {
    fillSubscribers.delete(cb)
  }
}

/**
 * Bumps each time the index finishes an indexing pass, so a list built on
 * meaning fetches again once the vectors are complete — a search node
 * opened while the index still fills completes itself without a visit.
 */
export function useSemanticFillSettled(enabled: boolean): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!enabled) return
    return subscribeFill(() => setTick((n) => n + 1))
  }, [enabled])
  return tick
}
