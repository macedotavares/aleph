import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'

const DEFAULT_STORAGE_KEY = 'aleph:collapsed-blocks'

function loadCollapsed(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) return new Set(JSON.parse(raw) as string[])
  } catch { /* ignore corrupt data */ }
  return new Set()
}

function saveCollapsed(set: Set<string>, storageKey: string) {
  localStorage.setItem(storageKey, JSON.stringify([...set]))
}

interface CollapseContextValue {
  isCollapsed: (key: string) => boolean
  toggleCollapsed: (key: string) => void
}

const CollapseContext = createContext<CollapseContextValue | null>(null)

interface CollapseProviderProps {
  children: ReactNode
  // Where to persist state. Pass a unique key per view to keep collapse
  // states isolated (main outliner vs tag view, etc). Omit for in-memory
  // state that doesn't survive a refresh (useful for contextual panels
  // like References).
  storageKey?: string | null
  // When true, bare block-id keys default to collapsed; the stored set
  // tracks *expanded* blocks instead. Sub-keys (anything containing ':',
  // e.g. `${blockId}:props`) keep the normal "default expanded" semantics
  // regardless of this flag.
  defaultCollapsedForBlocks?: boolean
}

export function CollapseProvider({
  children,
  storageKey,
  defaultCollapsedForBlocks = false,
}: CollapseProviderProps) {
  const persistenceKey = storageKey === undefined ? DEFAULT_STORAGE_KEY : storageKey
  const setRef = useRef(persistenceKey ? loadCollapsed(persistenceKey) : new Set<string>())
  const [, setTick] = useState(0)

  const isCollapsed = useCallback((key: string) => {
    const isSubKey = key.includes(':')
    const inSet = setRef.current.has(key)
    // Property-value renderings default to collapsed: the children of the
    // referenced block aren't expanded into the property pane unless the
    // user explicitly opens them. This bounds rendering depth (a value
    // block whose subtree happens to mention back into the holding block
    // would otherwise recursively expand) and matches Tana-style UX where
    // the value pill is the primary affordance, the inline subtree the
    // exception. The set tracks user-opened renderings instead.
    if (key.startsWith('propvalue:')) return !inSet
    // Cycle occurrences (a block reachable through one of its own ancestors)
    // also default to collapsed — same reason, plus a hard guarantee that
    // rendering can't recurse infinitely. Each occurrence gets a distinct
    // key so the user can drill into individual instances.
    if (key.startsWith('cycle:')) return !inSet
    if (isSubKey) return inSet
    return defaultCollapsedForBlocks ? !inSet : inSet
  }, [defaultCollapsedForBlocks])

  const toggleCollapsed = useCallback((key: string) => {
    const s = setRef.current
    if (s.has(key)) s.delete(key)
    else s.add(key)
    if (persistenceKey) saveCollapsed(s, persistenceKey)
    setTick(t => t + 1)
  }, [persistenceKey])

  return (
    <CollapseContext.Provider value={{ isCollapsed, toggleCollapsed }}>
      {children}
    </CollapseContext.Provider>
  )
}

export function useCollapseContext() {
  const ctx = useContext(CollapseContext)
  if (!ctx) throw new Error('useCollapseContext must be used within CollapseProvider')
  return ctx
}
