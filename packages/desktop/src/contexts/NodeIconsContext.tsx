import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { iconOfTags, isRemoteRowId, takesLookFacts } from '@aleph/shared'
import { useTopicVersion } from './DataVersion.js'
import { listNodeIcons } from '../services/node-looks.js'
import { LOOKS_TOPIC } from '../lib/land-changes.js'
import { fileNodeOf } from '../lib/file-nodes.js'
import { remoteIcon, subscribeRemoteIcons } from '../lib/remote-icons.js'
import { linkTagsSnapshot, subscribeLinkTags, type LinkTags } from '../lib/link-tags.js'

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
//
// A name drawn once per row (a row, a crumb, a suggestion) reads its own
// node's icon by id (`useNodeIcon`), from the map the provider last fetched:
// it renders again when that node's icon changes and for no other, and it
// draws the icon's mark itself, so a name with no icon mounts nothing more
// (macedotavares/aleph-backlog#1868). A list that draws many names at once
// reads the whole map from the context (`useNodeIcons`).
//
// A node with no icon of its own draws its tags' (docs/plans/tag-icons.md),
// worked out here from the tags the window holds: its row's, or the ones in
// hand for a name on screen (`lib/link-tags.ts`). The map stays the nodes'
// own icons, so a tag on many thousand nodes adds nothing to it.

const NO_ICONS: ReadonlyMap<string, string> = new Map()

const NodeIconsContext = createContext<ReadonlyMap<string, string>>(NO_ICONS)

const sameIcons = (a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>) => a.size === b.size && [...b].every(([k, v]) => a.get(k) === v)

/** The icons the provider last fetched, read by id; a window mounts one provider. */
let fetched: ReadonlyMap<string, string> = NO_ICONS
const listeners = new Set<() => void>()

/** The icons fetched, kept as the same map while they are the same, told to every name that reads one; the map to hold. */
export function publishNodeIcons(next: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  if (sameIcons(fetched, next)) return fetched
  fetched = next
  for (const listener of listeners) listener()
  return fetched
}

function subscribeNodeIcons(listener: () => void): () => void {
  listeners.add(listener)
  const off = subscribeRemoteIcons(listener)
  return () => {
    listeners.delete(listener)
    off()
  }
}

/** Tag name -> the icon its nodes draw, and the tag blocks, which draw none themselves. */
let tagIcons: ReadonlyMap<string, string> = NO_ICONS
let tagBlocks: ReadonlySet<string> = new Set()

/** The tags' icons as last read (`TagColorsProvider`), told to every name that draws one. */
export function publishTagIcons(byTag: ReadonlyMap<string, string>, blocks: ReadonlySet<string>): void {
  const same = sameIcons(tagIcons, byTag)
  tagBlocks = blocks
  if (same) return
  tagIcons = byTag
  for (const listener of listeners) listener()
}

/** The icon the node `id` takes from `tags`: none on a tag, a Calendar node, an image or a video, as none of its own (`takesLookFacts`). */
function tagsIcon(id: string, tags: LinkTags | undefined, byTag: ReadonlyMap<string, string> = tagIcons): string | undefined {
  if (byTag.size === 0 || tags == null || tags.length === 0) return undefined
  const icon = iconOfTags(tags, byTag)
  return icon !== undefined && takesLookFacts({ id, tag: tagBlocks.has(id), definition: false, file: fileNodeOf(id)?.path ?? null }) ? icon : undefined
}

function subscribeNames(listener: () => void): () => void {
  const offs = [subscribeNodeIcons(listener), subscribeLinkTags(listener)]
  return () => {
    for (const off of offs) off()
  }
}

export function NodeIconsProvider({ children }: { children: ReactNode }) {
  const version = useTopicVersion(LOOKS_TOPIC)
  const [icons, setIcons] = useState<ReadonlyMap<string, string> | null>(null)

  useEffect(() => {
    let cancelled = false
    listNodeIcons()
      .then((list) => {
        if (cancelled) return
        // Published before the children's first render, so a row draws its icon at its first paint.
        setIcons(publishNodeIcons(new Map(list.map((r) => [r.id, r.icon]))))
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

/**
 * The icon the node `id` names draws, its own or its tags', or undefined for
 * none: the caller renders again when that icon changes, and for no other.
 * `tags`: the node's, where the caller holds them; without them, the ones in
 * hand for a name on screen, which `useNameId` has read.
 */
export function useNodeIcon(id: string | null | undefined, tags?: readonly string[]): string | undefined {
  return useSyncExternalStore(tags === undefined ? subscribeNames : subscribeNodeIcons, () =>
    id == null ? undefined : isRemoteRowId(id) ? remoteIcon(id) : (fetched.get(id) ?? tagsIcon(id, tags ?? linkTagsSnapshot().get(id))),
  )
}

/** A node's own icon, which the panel changes and Remove takes away: never its tags'. */
export function useOwnNodeIcon(id: string): string | undefined {
  return useSyncExternalStore(subscribeNodeIcons, () => fetched.get(id))
}

/**
 * What a name drawn with no tags at hand (a crumb, a tab) says of its node,
 * as its `data-name-id`, so its tags are read for its icon as an unheld
 * link's are (`LinkTints`). Undefined, which reads nothing, while no tag has
 * an icon or the node has one of its own.
 */
export function useNameId(id: string | null | undefined): string | undefined {
  return useSyncExternalStore(subscribeNodeIcons, () => (id == null || tagIcons.size === 0 || fetched.has(id) ? undefined : id))
}

const noTags: ReadonlyMap<string, LinkTags> = new Map()

/** The icon of every node a name on screen may link to, by its id: each own icon, then what the tags of the nodes in hand give. */
export function useLinkedNodeIcons(): ReadonlyMap<string, string> {
  const own = useContext(NodeIconsContext)
  const byTag = useSyncExternalStore(subscribeNodeIcons, () => tagIcons)
  const tags = useSyncExternalStore(subscribeLinkTags, () => (byTag.size === 0 ? noTags : linkTagsSnapshot()))
  return useMemo(() => {
    if (tags.size === 0) return own
    const all = new Map(own)
    for (const [id, held] of tags) {
      const icon = all.has(id) ? undefined : tagsIcon(id, held, byTag)
      if (icon !== undefined) all.set(id, icon)
    }
    return all
  }, [own, tags, byTag])
}
