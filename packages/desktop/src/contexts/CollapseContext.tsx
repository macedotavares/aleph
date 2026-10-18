import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { rememberedSet } from '../hooks/useRememberedState.js'

const DEFAULT_STORAGE_KEY = 'aleph:collapsed-blocks'

// A provider with no key of its own stores under the default key, which is
// cleared as the renderer starts: what it holds lasts one session. Views that
// keep their state across launches pass their own key
// (`aleph:outliner-expanded:${rootId}`).
if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem(DEFAULT_STORAGE_KEY)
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
  //
  // figure: — a file chip's figure under its row (`figure:<row>:<path>`):
  // closed until opened, and each placement remembers what you set, as a
  // row's collapse is kept (review, 2026-10-09; it was per mount before).
  if (
    key.startsWith('propvalue:') ||
    key.startsWith('searchvalue:') ||
    key.startsWith('cycle:') ||
    key.startsWith('propdef:') ||
    key.startsWith('figure:')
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
  // The keys the store holds open, mounted or not: what Collapse All folds
  // beyond the rows on screen. A key open by default, never touched, isn't
  // in the store and isn't listed.
  openKeys: () => string[]
}

const CollapseContext = createContext<CollapseContextValue | null>(null)

interface CollapseProviderProps {
  children: ReactNode
  // Where to persist state. Pass a unique key per view to keep collapse
  // states isolated (main outliner vs tag view, etc). Omit for in-memory
  // state that doesn't survive a refresh (useful for contextual panels
  // like References).
  storageKey?: string | null
  // With no storage, what to remember the state under for the session
  // (`useRememberedState`): a panel's rows open as they were left when the
  // page comes back. Mount the provider again (a `key`) when it changes.
  rememberAs?: string | null
  // When true, blocks default to collapsed and the stored set tracks
  // *expanded* keys instead. Keys with their own fixed default —
  // `propvalue:`, `cycle:`, `searchpanel:`, `:props` — ignore this; see
  // tracksExpandedKeys.
  defaultCollapsed?: boolean
}

export function CollapseProvider({
  children,
  storageKey,
  rememberAs = null,
  defaultCollapsed = false,
}: CollapseProviderProps) {
  const persistenceKey = storageKey === undefined ? DEFAULT_STORAGE_KEY : storageKey
  const setRef = useRef(
    persistenceKey ? loadCollapsed(persistenceKey) : rememberAs !== null ? rememberedSet(`collapse:${rememberAs}`) : new Set<string>(),
  )
  const [tick, setTick] = useState(0)

  const isCollapsed = useCallback((key: string) => {
    const inSet = setRef.current.has(key)
    return tracksExpandedKeys(key, defaultCollapsed) ? !inSet : inSet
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
    // Expanding means adding to the set when it tracks expanded keys, and
    // removing from it when it tracks collapsed ones.
    const wantsAdd = tracksExpandedKeys(key, defaultCollapsed)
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
  // localStorage write and rerender.
  const setManyCollapsed = useCallback(
    (updates: Array<{ key: string; collapsed: boolean }>) => {
      const s = setRef.current
      let changed = false
      for (const { key, collapsed } of updates) {
        const wantInSet = tracksExpandedKeys(key, defaultCollapsed) ? !collapsed : collapsed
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

  const openKeys = useCallback(
    () => [...setRef.current].filter((key) => tracksExpandedKeys(key, defaultCollapsed)),
    [defaultCollapsed],
  )

  // One value per change of the set: every row reads this context, and a
  // value written anew on each render of the provider (a page re-rendering
  // around it) ran every row again (VZ1, stage 1). `tick` keeps the rows
  // reading `isCollapsed` again after a change.
  const value = useMemo(
    () => ({ isCollapsed, toggleCollapsed, ensureExpanded, setManyCollapsed, openKeys }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isCollapsed, toggleCollapsed, ensureExpanded, setManyCollapsed, openKeys, tick],
  )
  return (
    <CollapseContext.Provider value={value}>
      {children}
    </CollapseContext.Provider>
  )
}

export function useCollapseContext() {
  const ctx = useContext(CollapseContext)
  if (!ctx) throw new Error('useCollapseContext must be used within CollapseProvider')
  return ctx
}
