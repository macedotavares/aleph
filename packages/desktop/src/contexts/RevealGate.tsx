import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'

// An opening body grows once what it reveals has loaded
// (docs/plans/u3b-rows-undo-views.md, item 1). The grow measures its height
// when it starts, and a row's children, its children's children and its
// properties each arrive a frame after the row that shows them: measured
// 2026-10-05, a row whose child was open grew to 55 px, the children alone,
// and snapped to 110 px at the end, when the grandchildren landed.
//
// Whatever inside fetches on mount holds the nearest opening body
// (`useHoldReveal`), and the body grows when no hold is left. One frame per
// level of nesting, against a jump at the end.

interface Gate {
  /** Holds the grow; the returned function lets go. */
  hold: () => () => void
}

/** A body's own gate, which it opens itself. */
interface OpeningGate extends Gate {
  open: () => void
}

const RevealGateContext = createContext<Gate | null>(null)

export const RevealGateProvider = RevealGateContext.Provider

/** The longest an opening body waits for what it reveals. */
const REVEAL_WAIT_MS = 200

/**
 * For a body that may open: whether to show what it holds, and the gate to
 * hand its contents. A body mounted with its host (`opening` false) is at
 * rest from the start and hands on the gate above it, so a list in a row
 * that mounts open holds the body that is opening around it.
 */
export function useRevealGate(opening: boolean): { ready: boolean; gate: Gate | null } {
  const parent = useContext(RevealGateContext)
  // A body opens once, when it mounts.
  const [opens] = useState(opening)
  const [ready, setReady] = useState(!opens)
  const readyRef = useRef(!opens)
  const holds = useRef(0)

  const gate = useMemo<OpeningGate | null>(() => {
    if (!opens) return null
    const open = () => {
      if (readyRef.current) return
      readyRef.current = true
      setReady(true)
    }
    return {
      hold: () => {
        if (readyRef.current) return () => {}
        holds.current++
        let released = false
        return () => {
          if (released) return
          released = true
          holds.current--
          // After the commit: a list that loaded may have mounted rows whose
          // own lists hold in the same commit, after this cleanup.
          queueMicrotask(() => {
            if (holds.current === 0) open()
          })
        }
      },
      open,
    }
  }, [opens])

  useLayoutEffect(() => {
    if (gate === null) return
    // The contents' layout effects ran first: their holds are in.
    if (holds.current === 0) {
      gate.open()
      return
    }
    const timer = window.setTimeout(gate.open, REVEAL_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [gate])

  return { ready, gate: gate ?? parent }
}

/** Holds the opening body around this component while `loading`. */
export function useHoldReveal(loading: boolean): void {
  const gate = useContext(RevealGateContext)
  useLayoutEffect(() => {
    if (!loading || gate === null) return
    return gate.hold()
  }, [loading, gate])
}
