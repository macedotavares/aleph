// Enter in a list that searches as you type (backlog #2176): the keys that
// pick wait until the list has answered for what was typed, then act on it,
// through the same handler. Every picker and typing menu asks `hold` before
// acting on a key; one added later does the same.

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { startPickHold, type PickHold } from '../lib/pick-hold.js'

/** A key as a picker's handler reads it, kept to be pressed again. */
export interface PickKey {
  key: string
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  preventDefault: () => void
  stopPropagation: () => void
}

interface HeldPickArgs {
  /** What is typed; null while the list is shut, which drops what waits. */
  query: string | null
  /** Whether the list shown answers something other than what is typed. */
  behind: boolean
  /** The picker's handler for Enter and the arrows. A promise delays the held text. */
  onKey: (key: PickKey) => unknown
  /** A list whose Enter is its own only after an arrow: Enter waits only behind one. */
  enterNeedsArrow?: boolean
}

const ARROWS = new Set(['ArrowUp', 'ArrowDown'])

function copyOf(e: KeyboardEvent): PickKey {
  return {
    key: e.key,
    shiftKey: e.shiftKey,
    metaKey: e.metaKey,
    ctrlKey: e.ctrlKey,
    altKey: e.altKey,
    preventDefault: () => {},
    stopPropagation: () => {},
  }
}

/** Returns `hold`: true when the key is taken here and the picker must leave it. */
export function useHeldPick({ query, behind, onKey, enterNeedsArrow = false }: HeldPickArgs): (e: KeyboardEvent) => boolean {
  const queue = useRef<PickKey[]>([])
  const pick = useRef<PickHold | null>(null)
  const act = useRef(onKey)
  act.current = onKey
  // One held key a render, so each acts on what the one before it left.
  const [step, setStep] = useState(0)
  const taken = useRef(0)

  const drop = useCallback(() => {
    queue.current = []
    const held = pick.current
    pick.current = null
    held?.cancel()
  }, [])

  const shut = query === null
  useEffect(() => {
    if (shut) drop()
  }, [shut, drop])
  // Arrows with no Enter behind them were for the list the new text replaces.
  useEffect(() => {
    if (pick.current === null) queue.current = []
  }, [query])
  useEffect(() => drop, [drop])

  useEffect(() => {
    if (!behind && queue.current.length > 0) setStep((n) => n + 1)
  }, [behind])
  useEffect(() => {
    if (step === taken.current || behind) return
    taken.current = step
    const next = queue.current.shift()
    if (next === undefined) return
    const held = pick.current
    if (next.key === 'Enter' && held !== null) {
      pick.current = null
      queue.current = []
      held.run(() => act.current(next))
      return
    }
    act.current(next)
    if (queue.current.length > 0) setStep((n) => n + 1)
  }, [step, behind])

  return useCallback(
    (e: KeyboardEvent): boolean => {
      const enter = e.key === 'Enter'
      // An input method's Enter ends its composition and picks nothing.
      if (e.nativeEvent.isComposing) return enter
      if (!enter && !(ARROWS.has(e.key) && !e.metaKey && !e.altKey && !e.ctrlKey)) return false
      if (pick.current !== null) {
        e.preventDefault()
        return true
      }
      if (queue.current.length === 0 && (!behind || (enter && enterNeedsArrow))) return false
      e.preventDefault()
      queue.current.push(copyOf(e))
      if (enter) {
        pick.current = startPickHold(() => {
          queue.current = []
          pick.current = null
        })
      }
      return true
    },
    [behind, enterNeedsArrow],
  )
}
