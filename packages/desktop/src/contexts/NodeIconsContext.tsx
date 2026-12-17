import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useTopicVersion } from './DataVersion.js'
import { listNodeIcons } from '../services/node-looks.js'
import { LOOKS_TOPIC } from '../lib/land-changes.js'

// Every node's icon, fetched once for the whole app
// (docs/plans/page-icons-and-covers.md): the emoji drawn before a name
// wherever the name shows, a row, a pill, a crumb, a tab. One map, as the
// tags' colours are (`TagColorsProvider`): a name drawn in a place that holds
// no block (a pill, a crumb) still finds its node's icon, and a row draws
// its icon at its first paint, so the name never moves a round trip later.
// The children render once the first fetch has resolved; a failed fetch
// resolves to no icons, so the app still paints.
//
// Refreshed on `LOOKS_TOPIC`, which a change set lands when a node's icon is
// set, changed or taken away, by any window or computer, or undone.

const NO_ICONS: ReadonlyMap<string, string> = new Map()

const NodeIconsContext = createContext<ReadonlyMap<string, string>>(NO_ICONS)

const sameIcons = (a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>) => a.size === b.size && [...b].every(([k, v]) => a.get(k) === v)

export function NodeIconsProvider({ children }: { children: ReactNode }) {
  const version = useTopicVersion(LOOKS_TOPIC)
  const [icons, setIcons] = useState<ReadonlyMap<string, string> | null>(null)

  useEffect(() => {
    let cancelled = false
    listNodeIcons()
      .then((list) => {
        if (cancelled) return
        const next = new Map(list.map((r) => [r.id, r.icon]))
        // Every row reads this context: the same icons keep the same map.
        setIcons((prev) => (prev !== null && sameIcons(prev, next) ? prev : next))
      })
      .catch(() => {
        // The first fetch lets the app paint; a later one keeps the icons it has.
        if (!cancelled) setIcons((prev) => prev ?? NO_ICONS)
      })
    return () => {
      cancelled = true
    }
  }, [version])

  if (icons === null) return null
  return <NodeIconsContext.Provider value={icons}>{children}</NodeIconsContext.Provider>
}

/** The icon of the node `id` names, or undefined for none. */
export function useNodeIcon(id: string | null | undefined): string | undefined {
  const icons = useContext(NodeIconsContext)
  return id == null ? undefined : icons.get(id)
}

/** Every node's icon, by its id: for a list drawing many names at once. */
export function useNodeIcons(): ReadonlyMap<string, string> {
  return useContext(NodeIconsContext)
}
