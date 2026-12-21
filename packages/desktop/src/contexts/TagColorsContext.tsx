import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { TagColor, TagColorValue } from '@aleph/shared'
import { useTopicVersion } from './DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { TAG_SETTINGS_TOPIC } from '../services/data-version-bridge.js'
import { useShownCheck } from '../lib/shown-check.js'

// Every tag's colour, fetched once for the whole app (docs/plans/tag-colours.md).
//
// It exists for the reason `PropertyDefinitionsProvider` does: rows arrive
// with their tags at first paint (`useChildren` seeds `useTags`), so a map
// that arrived later would paint every tagged bullet and chip in the accent
// and flip it one round trip later. The children render only once the first
// fetch has resolved; a failed fetch resolves to an empty map, so the app
// still paints, in the accent.
//
// Refreshed on `TAG_SETTINGS_TOPIC`, which a change set lands when a tag's
// settings or its tag block change (a colour, a rename, a delete, undo;
// EA6).

export interface TagColors {
  /** Tag name (Org form) -> colour, what a chip and a tagged bullet read. */
  byName: ReadonlyMap<string, TagColorValue>
  /** Tag block id -> tag name, which is also the set of tag blocks. */
  byId: ReadonlyMap<string, string>
  /** The tag blocks whose formula builds their rows' text (backlog #31, D1): their Text row reads Formula, and their formula row sits under it. */
  textFormulas: ReadonlySet<string>
}

const EMPTY_TAG_COLORS: TagColors = { byName: new Map(), byId: new Map(), textFormulas: new Set() }

const TagColorsContext = createContext<TagColors>(EMPTY_TAG_COLORS)

function sameEntries(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...b].every(([k, v]) => a.get(k) === v)
}

function sameColors(a: TagColors, b: TagColors): boolean {
  return sameEntries(a.byName, b.byName) && sameEntries(a.byId, b.byId) && a.textFormulas.size === b.textFormulas.size && [...b.textFormulas].every(id => a.textFormulas.has(id))
}

function colorsOf(list: readonly TagColor[]): TagColors {
  return {
    byName: new Map(list.map(c => [c.tag, c.color])),
    byId: new Map(list.map(c => [c.tagId, c.tag])),
    textFormulas: new Set(list.flatMap(c => (c.textFormula === true ? [c.tagId] : []))),
  }
}

export function TagColorsProvider({ children }: { children: ReactNode }) {
  const settingsVersion = useTopicVersion(TAG_SETTINGS_TOPIC)
  const [colors, setColors] = useState<TagColors | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .listTagColors()
      .then((list) => {
        if (cancelled) return
        const next = colorsOf(list)
        // Every tagged row reads this context, so a new object with the same
        // entries would re-render the whole outline for nothing, and most
        // bumps (a move, an edit) change no colour at all.
        setColors(prev => (prev !== null && sameColors(prev, next) ? prev : next))
      })
      .catch(() => {
        if (cancelled) return
        // On the first fetch this lets the app paint; later, the previous map
        // stays, since clearing it would strip every tag of its colour on a
        // transient error.
        setColors(prev => prev ?? EMPTY_TAG_COLORS)
      })
    return () => { cancelled = true }
  }, [settingsVersion])

  useShownCheck(
    colors === null ? null : "the tags' colours",
    () => localDataService.listTagColors().then(colorsOf),
    colors,
  )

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

/** Whether the tag `tagId`'s formula builds its rows' text (backlog #31, D1); false for any other block. */
export function useBuildsText(tagId: string | null | undefined): boolean {
  const { textFormulas } = useContext(TagColorsContext)
  return tagId !== null && tagId !== undefined && textFormulas.has(tagId)
}
