import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'

const DEFAULT_STORAGE_KEY = 'aleph:collapsed-blocks'

// One-time cleanup of pre-per-view storage keys. Older builds wrote a single
// `aleph:collapsed-blocks` entry for the whole outliner and a single
// `aleph:tag-view-expanded` for all tags. Both are now superseded by per-view
// keys (`aleph:outliner-expanded:${rootId}`, `aleph:tag-view-expanded:${tag}`),
// so the legacy entries are dead weight.
if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem('aleph:collapsed-blocks')
    localStorage.removeItem('aleph:tag-view-expanded')
  } catch { /* ignore storage errors */ }
}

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
  // Force a row into the expanded state. Idempotent. Used after operations
  // that add a child to a parent (Tab indent, Shift+Enter create-child) so
  // the freshly-added child is visible even when the parent was sitting at
  // the default-collapsed initial state.
  ensureExpanded: (key: string) => void
  // Set many keys in a single render. Batch variant of setCollapsed used
  // by the keyboard shortcuts ("collapse all", "progressive expand", etc.)
  // so the localStorage write and the rerender happen once per command.
  setManyCollapsed: (updates: Array<{ key: string; collapsed: boolean }>) => void
}

const CollapseContext = createContext<CollapseContextValue | null>(null)

interface CollapseProviderProps {
  children: ReactNode
  // Where to persist state. Pass a unique key per view to keep collapse
  // states isolated (main outliner vs tag view, etc). Omit for in-memory
  // state that doesn't survive a refresh (useful for contextual panels
  // like References).
  storageKey?: string | null
  // When true, blocks and their `${blockId}:props` heading default to
  // collapsed; the stored set tracks *expanded* keys instead. Special
  // prefixes (`propvalue:`, `cycle:`) always default collapsed regardless.
  defaultCollapsed?: boolean
}

export function CollapseProvider({
  children,
  storageKey,
  defaultCollapsed = false,
}: CollapseProviderProps) {
  const persistenceKey = storageKey === undefined ? DEFAULT_STORAGE_KEY : storageKey
  const setRef = useRef(persistenceKey ? loadCollapsed(persistenceKey) : new Set<string>())
  const [, setTick] = useState(0)

  const isCollapsed = useCallback((key: string) => {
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
    // Search-node setup panels default to expanded so a freshly-created
    // search node lands with its filter UI visible. The set tracks the
    // *collapsed* keys for this prefix.
    if (key.startsWith('searchpanel:')) return inSet
    return defaultCollapsed ? !inSet : inSet
  }, [defaultCollapsed])

  const toggleCollapsed = useCallback((key: string) => {
    const s = setRef.current
    if (s.has(key)) s.delete(key)
    else s.add(key)
    if (persistenceKey) saveCollapsed(s, persistenceKey)
    setTick(t => t + 1)
  }, [persistenceKey])

  const ensureExpanded = useCallback((key: string) => {
    const s = setRef.current
    // The set's meaning flips with defaultCollapsed:
    //   defaultCollapsed=true  → set tracks *expanded* keys, so add.
    //   defaultCollapsed=false → set tracks *collapsed* keys, so remove.
    // Prefixes with hardcoded defaults (`propvalue:`, `cycle:`) follow the
    // same set-as-expanded semantics — adding the key always means
    // "expanded" for those.
    const prefixed = key.startsWith('propvalue:') || key.startsWith('cycle:')
    const wantsAdd = defaultCollapsed || prefixed
    let changed = false
    if (wantsAdd) {
      if (!s.has(key)) { s.add(key); changed = true }
    } else {
      if (s.has(key)) { s.delete(key); changed = true }
    }
    if (changed) {
      if (persistenceKey) saveCollapsed(s, persistenceKey)
      setTick(t => t + 1)
    }
  }, [defaultCollapsed, persistenceKey])

  // Batch setter — applies many (key, collapsed) updates with a single
  // localStorage write and rerender. Mirrors `isCollapsed`'s prefix-aware
  // mapping between the public collapsed-boolean and the underlying
  // set-tracks-expanded-or-collapsed semantics.
  const setManyCollapsed = useCallback(
    (updates: Array<{ key: string; collapsed: boolean }>) => {
      const s = setRef.current
      let changed = false
      for (const { key, collapsed } of updates) {
        // searchpanel: → set tracks collapsed (in set ⇒ collapsed)
        // propvalue:, cycle: → set tracks expanded (in set ⇒ expanded)
        // default:           tracks expanded if defaultCollapsed, else collapsed
        const tracksExpanded = key.startsWith('propvalue:')
          || key.startsWith('cycle:')
          || (!key.startsWith('searchpanel:') && defaultCollapsed)
        const wantInSet = tracksExpanded ? !collapsed : collapsed
        const isInSet = s.has(key)
        if (wantInSet !== isInSet) {
          if (wantInSet) s.add(key)
          else s.delete(key)
          changed = true
        }
      }
      if (changed) {
        if (persistenceKey) saveCollapsed(s, persistenceKey)
        setTick(t => t + 1)
      }
    },
    [defaultCollapsed, persistenceKey],
  )

  return (
    <CollapseContext.Provider value={{ isCollapsed, toggleCollapsed, ensureExpanded, setManyCollapsed }}>
      {children}
    </CollapseContext.Provider>
  )
}

export function useCollapseContext() {
  const ctx = useContext(CollapseContext)
  if (!ctx) throw new Error('useCollapseContext must be used within CollapseProvider')
  return ctx
}
