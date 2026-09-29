import { createContext, useCallback, useContext, useRef, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { DataVersionContext } from './DataVersion.js'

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

// Which way the stored set reads for a given key:
//   true  → the set holds *expanded* keys, so the key defaults to collapsed
//   false → the set holds *collapsed* keys, so the key defaults to expanded
//
// Three functions below need this mapping and used to each spell it out,
// which is how `ensureExpanded` came to disagree with `isCollapsed` about
// `searchpanel:` keys under a defaultCollapsed view. One definition now.
function tracksExpandedKeys(key: string, defaultCollapsed: boolean): boolean {
  // Always default collapsed, whatever the view's default.
  //
  // propvalue: — the children of a referenced block aren't expanded into
  // the property pane unless the user opens them. Bounds rendering depth
  // (a value whose subtree mentions back into the holder would otherwise
  // recurse) and matches Tana-style UX where the pill is the primary
  // affordance and the inline subtree the exception.
  //
  // cycle: — a block reachable through one of its own ancestors. Same
  // reason, plus a hard guarantee that rendering can't recurse forever.
  // Each occurrence gets a distinct key so individual instances can be
  // drilled into.
  //
  // propdef: — a property definition opens into its settings rows, and a
  // list of fields should read as a list of names until you ask about one.
  //
  // searchvalue: — the node a search clause names is the clause's value, a
  // name to read; its subtree opens only on request (O2b, 2026-09-25).
  if (
    key.startsWith('propvalue:') ||
    key.startsWith('searchvalue:') ||
    key.startsWith('cycle:') ||
    key.startsWith('propdef:')
  ) {
    return true
  }
  // Always default expanded, whatever the view's default.
  //
  // searchpanel: — a freshly created search node should land with its
  // filter UI visible.
  //
  // :props — a node's properties are part of reading the node, not a
  // separate thing to go find. The main outliner runs defaultCollapsed,
  // and without this the properties panel inherited that and started life
  // collapsed on every node.
  if (key.startsWith('searchpanel:') || key.endsWith(':props')) return false
  return defaultCollapsed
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
  // When true, blocks default to collapsed and the stored set tracks
  // *expanded* keys instead. Keys with their own fixed default —
  // `propvalue:`, `cycle:`, `searchpanel:`, `:props` — ignore this; see
  // tracksExpandedKeys.
  defaultCollapsed?: boolean
}

export function CollapseProvider({
  children,
  storageKey,
  defaultCollapsed = false,
}: CollapseProviderProps) {
  const persistenceKey = storageKey === undefined ? DEFAULT_STORAGE_KEY : storageKey
  const setRef = useRef(persistenceKey ? loadCollapsed(persistenceKey) : new Set<string>())
  const { travelRows } = useContext(DataVersionContext)

  // A change re-renders through a store. The rows it moves travel only in a
  // commit that also carries the travel topic (`useRowTravel`), and both
  // notify through `useSyncExternalStore`, so they render together. A
  // `useState` tick set in the bullet's click timer takes a later lane than
  // the topic and commits on its own, and the rows below would snap.
  const tickRef = useRef(0)
  const listenersRef = useRef(new Set<() => void>())
  const subscribe = useCallback((listener: () => void) => {
    listenersRef.current.add(listener)
    return () => { listenersRef.current.delete(listener) }
  }, [])
  useSyncExternalStore(subscribe, () => tickRef.current)
  const changed = useCallback(() => {
    if (persistenceKey) saveCollapsed(setRef.current, persistenceKey)
    tickRef.current++
    travelRows()
    listenersRef.current.forEach((listener) => listener())
  }, [persistenceKey, travelRows])

  const isCollapsed = useCallback((key: string) => {
    const inSet = setRef.current.has(key)
    return tracksExpandedKeys(key, defaultCollapsed) ? !inSet : inSet
  }, [defaultCollapsed])

  const toggleCollapsed = useCallback((key: string) => {
    const s = setRef.current
    if (s.has(key)) s.delete(key)
    else s.add(key)
    changed()
  }, [changed])

  const ensureExpanded = useCallback((key: string) => {
    const s = setRef.current
    // Expanding means adding to the set when it tracks expanded keys, and
    // removing from it when it tracks collapsed ones.
    const wantsAdd = tracksExpandedKeys(key, defaultCollapsed)
    let didChange = false
    if (wantsAdd) {
      if (!s.has(key)) { s.add(key); didChange = true }
    } else {
      if (s.has(key)) { s.delete(key); didChange = true }
    }
    if (didChange) changed()
  }, [defaultCollapsed, changed])

  // Batch setter — applies many (key, collapsed) updates with a single
  // localStorage write and rerender.
  const setManyCollapsed = useCallback(
    (updates: Array<{ key: string; collapsed: boolean }>) => {
      const s = setRef.current
      let didChange = false
      for (const { key, collapsed } of updates) {
        const wantInSet = tracksExpandedKeys(key, defaultCollapsed) ? !collapsed : collapsed
        const isInSet = s.has(key)
        if (wantInSet !== isInSet) {
          if (wantInSet) s.add(key)
          else s.delete(key)
          didChange = true
        }
      }
      if (didChange) changed()
    },
    [defaultCollapsed, changed],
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
