import { createContext, useCallback, useContext, useMemo, useRef, useSyncExternalStore } from 'react'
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
  } catch { /* why: storage can throw in a private window; the default key has nothing to forget. */ }
}

function loadCollapsed(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) return new Set(JSON.parse(raw) as string[])
  } catch { /* why: corrupt or unreadable data opens everything expanded. */ }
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
  //
  // linkcard: — a web link's card amid a row's text
  // (`linkcard:<row>:<address>`), as a figure is (docs/plans/web-link-pill.md).
  //
  // remoteshown: — not a fold: that a row's node has been shown open once
  // (`useOpensFirstNode`), absent until then.
  if (
    key.startsWith('propvalue:') ||
    key.startsWith('searchvalue:') ||
    key.startsWith('cycle:') ||
    key.startsWith('propdef:') ||
    key.startsWith('figure:') ||
    key.startsWith('linkcard:') ||
    key.startsWith('remoteshown:')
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
  //
  // portal: — the node an Alt+click opens in a portal shows its own rows;
  // the portal runs defaultCollapsed, so every row under them starts closed
  // (2026-11-19: Aleph's portal opened all 17,746 rows under it, at every
  // depth, and Aleph hung for 46 s). A cycle's portal key starts `cycle:`
  // and stays closed.
  if (key.startsWith('searchpanel:') || key.startsWith('portal:') || key.endsWith(':props')) return false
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
  // Hear a key change (`useCollapsed`): a change notifies the keys it
  // changed, so opening a row renders that row and nothing else (EA6).
  subscribe: (key: string, callback: () => void) => () => void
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
  const listeners = useRef(new Map<string, Set<() => void>>())
  const notify = useCallback((keys: Iterable<string>) => {
    for (const key of keys) listeners.current.get(key)?.forEach(cb => { cb() })
  }, [])
  const subscribe = useCallback((key: string, callback: () => void) => {
    let set = listeners.current.get(key)
    if (set === undefined) listeners.current.set(key, (set = new Set()))
    set.add(callback)
    return () => {
      set.delete(callback)
      if (set.size === 0) listeners.current.delete(key)
    }
  }, [])

  const isCollapsed = useCallback((key: string) => {
    const inSet = setRef.current.has(key)
    return tracksExpandedKeys(key, defaultCollapsed) ? !inSet : inSet
  }, [defaultCollapsed])

  const toggleCollapsed = useCallback((key: string) => {
    const s = setRef.current
    if (s.has(key)) s.delete(key)
    else s.add(key)
    if (persistenceKey) saveCollapsed(s, persistenceKey)
    notify([key])
  }, [persistenceKey, notify])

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
      notify([key])
    }
  }, [defaultCollapsed, persistenceKey, notify])

  // Batch setter — applies many (key, collapsed) updates with a single
  // localStorage write, and renders the rows whose keys changed.
  const setManyCollapsed = useCallback(
    (updates: Array<{ key: string; collapsed: boolean }>) => {
      const s = setRef.current
      const changed: string[] = []
      for (const { key, collapsed } of updates) {
        const wantInSet = tracksExpandedKeys(key, defaultCollapsed) ? !collapsed : collapsed
        const isInSet = s.has(key)
        if (wantInSet !== isInSet) {
          if (wantInSet) s.add(key)
          else s.delete(key)
          changed.push(key)
        }
      }
      if (changed.length > 0) {
        if (persistenceKey) saveCollapsed(s, persistenceKey)
        notify(changed)
      }
    },
    [defaultCollapsed, persistenceKey, notify],
  )

  const openKeys = useCallback(
    () => [...setRef.current].filter((key) => tracksExpandedKeys(key, defaultCollapsed)),
    [defaultCollapsed],
  )

  // One value for the provider's life: every row reads this context, and a
  // new value at each change ran every row again (E10). A row reads its own
  // key through `useCollapsed`, which a change to that key alone renders.
  const value = useMemo(
    () => ({ isCollapsed, toggleCollapsed, ensureExpanded, setManyCollapsed, openKeys, subscribe }),
    [isCollapsed, toggleCollapsed, ensureExpanded, setManyCollapsed, openKeys, subscribe],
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

/** Whether `key` is collapsed, read again when it changes, and only then. */
export function useCollapsed(key: string): boolean {
  const { subscribe, isCollapsed } = useCollapseContext()
  return useSyncExternalStore(
    useCallback((cb: () => void) => subscribe(key, cb), [subscribe, key]),
    () => isCollapsed(key),
  )
}

/**
 * A version of several keys' states that moves when any of them changes:
 * for a row that reads more than its own key as it renders (its figures).
 */
export function useCollapsedKeys(keys: readonly string[]): string {
  const { subscribe, isCollapsed } = useCollapseContext()
  const joined = keys.join('\u0000')
  const sub = useCallback(
    (cb: () => void) => {
      const offs = (joined === '' ? [] : joined.split('\u0000')).map((k) => subscribe(k, cb))
      return () => { offs.forEach((off) => { off() }) }
    },
    [subscribe, joined],
  )
  return useSyncExternalStore(sub, () => (joined === '' ? '' : joined.split('\u0000').map((k) => (isCollapsed(k) ? '1' : '0')).join('')))
}
