import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { TagColorName } from '@aleph/shared'
import { useTopicVersion } from './DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { GRAPH_CHANGED_TOPIC, TAG_COLORS_TOPIC } from '../services/data-version-bridge.js'

// Every tag's colour, fetched once for the whole app (docs/plans/tag-colours.md).
//
// It exists for the reason `PropertyDefinitionsProvider` does: rows arrive
// with their tags at first paint (`useChildren` seeds `useTags`), so a map
// that arrived later would paint every tagged bullet and chip in the accent
// and flip it one round trip later. The children render only once the first
// fetch has resolved; a failed fetch resolves to an empty map, so the app
// still paints, in the accent.
//
// Refreshed on `GRAPH_CHANGED_TOPIC`, which every main-process write bumps
// (a rename, a delete, undo, the typed-row path all change the map), and on
// `TAG_COLORS_TOPIC`, which the picker bumps for immediacy.

export interface TagColors {
  /** Tag name (Org form) -> colour, what a chip and a tagged bullet read. */
  byName: ReadonlyMap<string, TagColorName>
  /** Tag block id -> tag name, which is also the set of tag blocks. */
  byId: ReadonlyMap<string, string>
}

export const EMPTY_TAG_COLORS: TagColors = { byName: new Map(), byId: new Map() }

const TagColorsContext = createContext<TagColors>(EMPTY_TAG_COLORS)

function sameEntries(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...b].every(([k, v]) => a.get(k) === v)
}

export function TagColorsProvider({ children }: { children: ReactNode }) {
  const graphVersion = useTopicVersion(GRAPH_CHANGED_TOPIC)
  const colorsVersion = useTopicVersion(TAG_COLORS_TOPIC)
  const [colors, setColors] = useState<TagColors | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .listTagColors()
      .then((list) => {
        if (cancelled) return
        const next: TagColors = {
          byName: new Map(list.map(c => [c.tag, c.color])),
          byId: new Map(list.map(c => [c.tagId, c.tag])),
        }
        // Every tagged row reads this context, so a new object with the same
        // entries would re-render the whole outline for nothing, and most
        // bumps (a move, an edit) change no colour at all.
        setColors(prev =>
          prev !== null && sameEntries(prev.byName, next.byName) && sameEntries(prev.byId, next.byId) ? prev : next,
        )
      })
      .catch(() => {
        if (cancelled) return
        // On the first fetch this lets the app paint; later, the previous map
        // stays, since clearing it would strip every tag of its colour on a
        // transient error.
        setColors(prev => prev ?? EMPTY_TAG_COLORS)
      })
    return () => { cancelled = true }
  }, [graphVersion, colorsVersion])

  if (colors === null) return null
  return (
    <TagColorsContext.Provider value={colors}>
      {children}
    </TagColorsContext.Provider>
  )
}

/** The colour map. Outside the provider it is empty, and every tag reads as untinted. */
export function useTagColorsContext(): TagColors {
  return useContext(TagColorsContext)
}
