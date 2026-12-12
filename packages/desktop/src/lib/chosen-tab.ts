import { useCallback, useSyncExternalStore } from 'react'

// The tab each node laid out as tabs shows (docs/plans/page-layouts.md):
// transient view state, like a fold, so it stays out of the file. Kept on
// this computer, per node, across launches, in local storage. The first tab
// shows when none is kept, or when the kept one has gone.

const STORAGE_KEY = 'aleph:chosen-tabs'
/** Nodes kept at most: the oldest choice goes first. */
const MOST = 500

let chosen: Map<string, string> | null = null
const listeners = new Set<() => void>()

function load(): Map<string, string> {
  if (chosen !== null) return chosen
  chosen = new Map()
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      for (const [node, tab] of Object.entries(raw)) if (typeof tab === 'string') chosen.set(node, tab)
    }
  } catch {
    /* why: unreadable data keeps no choice; every node shows its first tab. */
  }
  return chosen
}

/** The child chosen on `nodeId`'s tabs, as kept; null for none. */
export function keptTab(nodeId: string): string | null {
  return load().get(nodeId) ?? null
}

/** Keeps `tabId` as the tab `nodeId` shows. */
export function keepTab(nodeId: string, tabId: string): void {
  const map = load()
  map.delete(nodeId)
  map.set(nodeId, tabId)
  for (const oldest of map.keys()) {
    if (map.size <= MOST) break
    map.delete(oldest)
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(map)))
  } catch {
    /* why: storage full or closed; the choice holds for this session. */
  }
  for (const l of listeners) l()
}

/** The tab shown among `tabs`: the kept one while it is there, else the first. */
export function shownTab<T extends { block: { id: string } }>(tabs: readonly T[], kept: string | null): T | null {
  return tabs.find((t) => t.block.id === kept) ?? tabs[0] ?? null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The tab `nodeId` shows among `tabs`, and a choice of another; null `nodeId` for no tabs. */
export function useChosenTab<T extends { block: { id: string } }>(
  nodeId: string | null,
  tabs: readonly T[],
): { chosen: T | null; choose: (tabId: string) => void } {
  const kept = useSyncExternalStore(subscribe, () => (nodeId === null ? null : keptTab(nodeId)))
  const choose = useCallback(
    (tabId: string) => {
      if (nodeId !== null) keepTab(nodeId, tabId)
    },
    [nodeId],
  )
  return { chosen: nodeId === null ? null : shownTab(tabs, kept), choose }
}

/** Forgets every choice: for tests. */
export function forgetTabs(): void {
  chosen = null
}
