import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { setBumpBridge } from '../services/data-version-bridge.js'

type BumpFn = (topics?: string[]) => void

interface DataVersionContextValue {
  /** Subscribe to a specific topic. Returns the current version for that topic. */
  subscribe: (topic: string, callback: () => void) => () => void
  getVersion: (topic: string) => number
  /** Bump one or more topics. If no topics given, bumps the global topic (all hooks refresh). */
  bump: BumpFn
  /**
   * Stash a children list for a given parent so that the next `useChildren`
   * re-render for that parent uses it directly instead of awaiting a fresh
   * SQLite fetch. Used by ops that move a block between parents (Tab indent,
   * Shift+Tab dedent) so both useChildren hooks update in the same render
   * — without this, each fetch resolves independently and React paints an
   * intermediate frame with the moved block in neither (or both) lists.
   * The override is consumed (one-shot) and discarded after read.
   */
  setChildrenOverride: (parentKey: string, items: BlockWithPlacement[]) => void
  consumeChildrenOverride: (parentKey: string) => BlockWithPlacement[] | undefined
}

const GLOBAL_TOPIC = '*'

export const DataVersionContext = createContext<DataVersionContextValue>({
  subscribe: () => () => {},
  getVersion: () => 0,
  bump: () => {},
  setChildrenOverride: () => {},
  consumeChildrenOverride: () => undefined,
})

export function DataVersionProvider({ children }: { children: React.ReactNode }) {
  const versions = useRef(new Map<string, number>())
  const listeners = useRef(new Map<string, Set<() => void>>())
  const childrenOverrides = useRef(new Map<string, BlockWithPlacement[]>())

  const getVersion = useCallback((topic: string): number => {
    return (versions.current.get(topic) ?? 0) + (versions.current.get(GLOBAL_TOPIC) ?? 0)
  }, [])

  const subscribe = useCallback((topic: string, callback: () => void) => {
    // Subscribe to both the specific topic and the global topic
    for (const t of [topic, GLOBAL_TOPIC]) {
      if (!listeners.current.has(t)) listeners.current.set(t, new Set())
      listeners.current.get(t)!.add(callback)
    }
    return () => {
      for (const t of [topic, GLOBAL_TOPIC]) {
        listeners.current.get(t)?.delete(callback)
      }
    }
  }, [])

  const bump: BumpFn = useCallback((topics?: string[]) => {
    const targets = topics && topics.length > 0 ? topics : [GLOBAL_TOPIC]
    for (const topic of targets) {
      versions.current.set(topic, (versions.current.get(topic) ?? 0) + 1)
      listeners.current.get(topic)?.forEach(cb => cb())
    }
  }, [])

  // Expose the bump to the service-layer bridge so non-React code can
  // emit topic bumps too. Runs once per Provider mount.
  useEffect(() => {
    setBumpBridge(bump)
  }, [bump])

  const setChildrenOverride = useCallback(
    (parentKey: string, items: BlockWithPlacement[]) => {
      childrenOverrides.current.set(parentKey, items)
    },
    [],
  )

  const consumeChildrenOverride = useCallback((parentKey: string) => {
    const v = childrenOverrides.current.get(parentKey)
    if (v !== undefined) childrenOverrides.current.delete(parentKey)
    return v
  }, [])

  return (
    <DataVersionContext.Provider value={{
      subscribe,
      getVersion,
      bump,
      setChildrenOverride,
      consumeChildrenOverride,
    }}>
      {children}
    </DataVersionContext.Provider>
  )
}

/** Subscribe to a specific topic and re-render when it (or global) changes. */
export function useTopicVersion(topic: string): number {
  const { subscribe, getVersion } = useContext(DataVersionContext)
  return useSyncExternalStore(
    (cb) => subscribe(topic, cb),
    () => getVersion(topic),
  )
}

export function useDataVersion() {
  const ctx = useContext(DataVersionContext)
  // For backward compat: version subscribes to global topic
  const version = useTopicVersion(GLOBAL_TOPIC)
  return {
    version,
    bump: ctx.bump,
    setChildrenOverride: ctx.setChildrenOverride,
    consumeChildrenOverride: ctx.consumeChildrenOverride,
  }
}
