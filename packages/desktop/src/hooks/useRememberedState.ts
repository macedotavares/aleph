import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'

// What a page has open, kept for the session: a row's References, a link's
// portal, a References group, Came by, a walk. Each lived in its component
// and closed when the page unmounted, so a tab switched away from and back,
// or a section left and come back to, came back with all of it shut (your
// Inbox, 2026-10-18: "ensure the views i return to are exactly as i left
// them"). Remembered by a key that names what is open, the page's own
// placement or block, so a page shows it again wherever it comes back.

const remembered = new Map<string, unknown>()

function recall<T>(key: string | null, initial: T | (() => T)): T {
  if (key !== null && remembered.has(key)) return remembered.get(key) as T
  return typeof initial === 'function' ? (initial as () => T)() : initial
}

/**
 * `useState`, remembered for the session under `key`: a component that
 * mounts again with the same key starts where the last one left off. Null
 * keeps the state the component's alone.
 */
export function useRememberedState<T>(key: string | null, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState(() => ({ key, value: recall(key, initial) }))
  // The same component for another key (a page's foot under the next page)
  // takes that key's state.
  let current = state
  if (state.key !== key) {
    current = { key, value: recall(key, initial) }
    setState(current)
  }
  useEffect(() => {
    if (current.key !== null) remembered.set(current.key, current.value)
  }, [current.key, current.value])
  const set = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    setState((s) => ({ key: s.key, value: typeof next === 'function' ? (next as (prev: T) => T)(s.value) : next }))
  }, [])
  return [current.value, set]
}

/** The session's remembered set for `key`, for a store that keeps its own (`CollapseProvider`). */
export function rememberedSet(key: string): Set<string> {
  let set = remembered.get(key) as Set<string> | undefined
  if (set === undefined) {
    set = new Set()
    remembered.set(key, set)
  }
  return set
}
