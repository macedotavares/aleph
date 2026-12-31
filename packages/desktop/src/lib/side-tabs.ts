import type { AppView } from '../contexts/NavigationContext.js'
import type { HelperTool } from '../contexts/HelperPaneContext.js'

// The side pane's tab list (side-pane-tabs, docs/plans/side-pane-tabs.md): a
// tab per feature, so a tab's id is its feature and there is at most one of
// each. The rules live here, with no DOM, and the context is a thin shell
// around them. `recent` lists the ids in the order they were last in front,
// the most recent last: closing the tab in front shows the one before it
// there, whatever its place in the strip.

export type SideViewId = 'page' | 'map'
export type SideTabId = SideViewId | HelperTool['kind']

export type SideTab =
  | { kind: 'view'; id: SideViewId; key: number; view: AppView }
  | { kind: 'tool'; id: HelperTool['kind']; key: number; tool: HelperTool }

export interface SideTabs {
  tabs: readonly SideTab[]
  activeId: SideTabId | null
  recent: readonly SideTabId[]
}

export const NO_TABS: SideTabs = { tabs: [], activeId: null, recent: [] }

/** `id` last in `recent`, once. */
function recentWith(recent: readonly SideTabId[], id: SideTabId): readonly SideTabId[] {
  return [...recent.filter((r) => r !== id), id]
}

/** Puts the tab in its place if it has one, else at the end, and brings it in front. */
export function putTab(s: SideTabs, tab: SideTab): SideTabs {
  const at = s.tabs.findIndex((t) => t.id === tab.id)
  const tabs = at < 0 ? [...s.tabs, tab] : s.tabs.map((t, i) => (i === at ? tab : t))
  return { tabs, activeId: tab.id, recent: recentWith(s.recent, tab.id) }
}

/** Brings an existing tab in front; `s` itself when it has none by that id or is in front already. */
export function showTab(s: SideTabs, id: SideTabId): SideTabs {
  if (s.activeId === id || !s.tabs.some((t) => t.id === id)) return s
  return { ...s, activeId: id, recent: recentWith(s.recent, id) }
}

/** Removes a tab. In front, it gives way to the one that was in front before it. */
export function dropTab(s: SideTabs, id: SideTabId): SideTabs {
  if (!s.tabs.some((t) => t.id === id)) return s
  const tabs = s.tabs.filter((t) => t.id !== id)
  const recent = s.recent.filter((r) => r !== id)
  const activeId = s.activeId === id ? (recent[recent.length - 1] ?? null) : s.activeId
  return { tabs, activeId, recent }
}

/**
 * Each tool's question asked of the block `to` names for its own, under a new
 * `key`; a tool whose block went with nothing in its place closes.
 */
export function retool(s: SideTabs, to: (id: string) => string | null, key: () => number): SideTabs {
  return s.tabs.reduce((next, tab) => {
    if (tab.kind !== 'tool') return next
    const from = to(tab.tool.from)
    if (from === null) return dropTab(next, tab.id)
    if (from === tab.tool.from) return next
    const asked: SideTab = { ...tab, key: key(), tool: { ...tab.tool, from } }
    return { ...next, tabs: next.tabs.map((t) => (t.id === tab.id ? asked : t)) }
  }, s)
}

/** A new order for the same tabs; `s` itself unless `ids` holds exactly its ids. */
export function orderTabs(s: SideTabs, ids: readonly SideTabId[]): SideTabs {
  if (ids.length !== s.tabs.length || new Set(ids).size !== ids.length) return s
  const byId = new Map(s.tabs.map((t) => [t.id, t] as const))
  const tabs: SideTab[] = []
  for (const id of ids) {
    const t = byId.get(id)
    if (t === undefined) return s
    tabs.push(t)
  }
  return { ...s, tabs }
}
