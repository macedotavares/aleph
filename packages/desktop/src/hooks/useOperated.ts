import { useCallback, useEffect, useRef, useState } from 'react'
import type { OperatorAnswer, OperatorOrder } from '@aleph/shared'
import { operatorFailureLine } from '../lib/operator-words.js'
import { publishedCalls } from './usePublished.js'

// What an instance this person looks after holds (docs/plans/operator.md), for
// Settings › Instance. The instance is the record, so it is read each time the
// page opens and every order answers the whole again. The last answer stays for
// the window's run, so the page opens on its rows while the read is on its way.

const last = new Map<string, OperatorAnswer>()

export interface OperatedInstance {
  /** The rules and lists, or null until the instance answers the first time. */
  held: OperatorAnswer | null
  /** Why the last read failed, or null. */
  away: string | null
  /** An order is on its way. */
  busy: boolean
  read: () => Promise<void>
  /** Sends an order, and answers the line that says why it was refused, or null once it is done. */
  order: (order: OperatorOrder) => Promise<string | null>
}

export function useOperated(domain: string): OperatedInstance {
  const [held, setHeld] = useState(last.get(domain) ?? null)
  const [away, setAway] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const turn = useRef<Promise<unknown>>(Promise.resolve())

  const order = useCallback(
    async (given: OperatorOrder): Promise<string | null> => {
      setBusy(true)
      // One at a time, so that an older answer can't land over a newer one.
      const sent = turn.current.then(() => publishedCalls.order(domain, given))
      turn.current = sent
      const answer = await sent
      setBusy(turn.current !== sent)
      if (!answer.ok) return operatorFailureLine(answer)
      last.set(domain, answer.value)
      setHeld(answer.value)
      setAway(null)
      return null
    },
    [domain],
  )
  const read = useCallback(async () => {
    setAway(await order({ do: 'read' }))
  }, [order])
  useEffect(() => {
    void read()
  }, [read])

  return { held, away, busy, read, order }
}
