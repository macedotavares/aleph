import { useEffect, useState } from 'react'
import { localDataService } from '../services/local-data-service.js'

// Whether a block is a calendar year, month or day. The answer never changes
// for a block (the calendar generates its own blocks, and they do not move),
// so it is kept for the session and every later rendering has it at once.
const known = new Map<string, boolean>()

/** `undefined` until the main process has answered for `blockId`. */
export function useIsCalendarBlock(blockId: string | null): boolean | undefined {
  const [, setAnswered] = useState(0)
  useEffect(() => {
    if (blockId === null || known.has(blockId)) return
    let cancelled = false
    localDataService.isCalendarBlock(blockId).then((value) => {
      known.set(blockId, value)
      if (!cancelled) setAnswered((n) => n + 1)
    }).catch(() => { /* why: no answer is kept, so the next mount asks again. */ })
    return () => { cancelled = true }
  }, [blockId])
  return blockId === null ? undefined : known.get(blockId)
}
