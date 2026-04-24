import { createContext, useCallback, useContext, useRef, useSyncExternalStore } from 'react'

type BumpFn = (topics?: string[]) => void

interface DataVersionContextValue {
  /** Subscribe to a specific topic. Returns the current version for that topic. */
  subscribe: (topic: string, callback: () => void) => () => void
  getVersion: (topic: string) => number
  /** Bump one or more topics. If no topics given, bumps the global topic (all hooks refresh). */
  bump: BumpFn
}

const GLOBAL_TOPIC = '*'

export const DataVersionContext = createContext<DataVersionContextValue>({
  subscribe: () => () => {},
  getVersion: () => 0,
  bump: () => {},
})

export function DataVersionProvider({ children }: { children: React.ReactNode }) {
  const versions = useRef(new Map<string, number>())
  const listeners = useRef(new Map<string, Set<() => void>>())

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

  return (
    <DataVersionContext.Provider value={{ subscribe, getVersion, bump }}>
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
  return { version, bump: ctx.bump }
}
