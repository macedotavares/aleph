import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { TagColor, TagColorValue } from '@aleph/shared'
import { useTopicVersions } from './DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { TAG_SETTINGS_TOPIC } from '../services/data-version-bridge.js'
import { LOOKS_TOPIC } from '../lib/land-changes.js'
import { useShownCheck } from '../lib/shown-check.js'
import { publishTagIcons } from './NodeIconsContext.js'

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
  /** Tag block id -> the icon its nodes draw, and the tag above it that gives it (docs/plans/tag-icons.md). */
  icons: ReadonlyMap<string, TagIcon>
}

/** A tag's icon: the emoji, and the tag it comes from when that is another. */
interface TagIcon {
  icon: string
  from?: string | undefined
}

const EMPTY_TAG_COLORS: TagColors = { byName: new Map(), byId: new Map(), textFormulas: new Set(), icons: new Map() }

const TagColorsContext = createContext<TagColors>(EMPTY_TAG_COLORS)

function sameEntries(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...b].every(([k, v]) => a.get(k) === v)
}

const sameIcons = (a: TagColors['icons'], b: TagColors['icons']) =>
  a.size === b.size && [...b].every(([id, v]) => a.get(id)?.icon === v.icon && a.get(id)?.from === v.from)

function sameColors(a: TagColors, b: TagColors): boolean {
  return sameEntries(a.byName, b.byName) && sameEntries(a.byId, b.byId) && sameIcons(a.icons, b.icons) && a.textFormulas.size === b.textFormulas.size && [...b.textFormulas].every(id => a.textFormulas.has(id))
}

function colorsOf(list: readonly TagColor[]): TagColors {
  return {
    byName: new Map(list.map(c => [c.tag, c.color])),
    byId: new Map(list.map(c => [c.tagId, c.tag])),
    textFormulas: new Set(list.flatMap(c => (c.textFormula === true ? [c.tagId] : []))),
    icons: new Map(list.flatMap((c) => (c.icon === undefined ? [] : [[c.tagId, { icon: c.icon, from: c.iconFrom }]]))),
  }
}

/** The tags' settings, and an icon set on a tag, which lands as any node's does. */
const TAG_LOOKS = [TAG_SETTINGS_TOPIC, LOOKS_TOPIC]

export function TagColorsProvider({ children }: { children: ReactNode }) {
  const settingsVersion = useTopicVersions(TAG_LOOKS)
  const [colors, setColors] = useState<TagColors | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .listTagColors()
      .then((list) => {
        if (cancelled) return
        const next = colorsOf(list)
        // Before the children's first render, so a row draws its icon at its first paint.
        publishTagIcons(new Map(list.flatMap((c) => (c.icon === undefined ? [] : [[c.tag, c.icon]]))), new Set(next.byId.keys()))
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
