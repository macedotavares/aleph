import { useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { useTagColorsContext } from '../contexts/TagColorsContext.js'
import { localDataService } from '../services/local-data-service.js'
import {
  forgetLinkTags,
  knowsLinkTags,
  linkTagsSnapshot,
  noteLinkTags,
  readLinkIds,
  subscribeLinkTags,
  type LinkTags,
} from '../lib/link-tags.js'
import { linkTintCss, tagMarkCss } from '../lib/link-tints.js'
import { useShownCheck } from '../lib/shown-check.js'

/** A link on screen, by the node it points at, and a name that draws its node's icon with no tags at hand (`useNameId`). */
const LINK = '.inline-link[data-link-id], [data-name-id]'

/**
 * The stylesheet that gives each link to a tagged node its tag's colour
 * (D52), from the tags the window has in hand (`lib/link-tags.ts`, EA6): a
 * rule for each node its links point at, never one for every tagged node.
 * It also draws a tag's `#` before its links in a formula (`tagMarkCss`).
 */
export function LinkTints() {
  const { byName, byId } = useTagColorsContext()
  const tags = useSyncExternalStore(subscribeLinkTags, linkTagsSnapshot)
  useUnheldLinks(byId)
  // A tint blends its tags in equal shares, so the check reads them as sets:
  // a pick in the @ menu brings them by name.
  useShownCheck(
    tags.size === 0 ? null : 'the link tags',
    () => localDataService.getLinkTags([...tags.keys()]).then(asSets),
    asSets(Object.fromEntries(tags)),
  )
  const css = useMemo(() => `${linkTintCss(tags, byName, byId)}\n${tagMarkCss(byId)}`, [tags, byName, byId])
  return <style data-link-tints="">{css}</style>
}

function asSets(tags: Readonly<Record<string, LinkTags>>): Record<string, LinkTags> {
  return Object.fromEntries(Object.entries(tags).map(([id, t]) => [id, t === null ? null : [...t].sort()]))
}

/**
 * The links on screen whose node's tags no row holds (a row past a long
 * list's first, Recent, what a paste put in an editor): their tags are read
 * once they show, a moment late, and again when a change set names one of
 * those nodes retagged, trashed or restored (`tags:<id>`, `trash`). A tag
 * block's links take its own colour, which the tag colours know.
 */
function useUnheldLinks(tagBlocks: ReadonlyMap<string, string>): void {
  const { subscribe } = useContext(DataVersionContext)

  useEffect(() => {
    let cancelled = false
    let queued = false
    const asking = new Set<string>()
    const ask = (ids: string[]) => {
      if (ids.length === 0) return
      for (const id of ids) asking.add(id)
      localDataService
        .getLinkTags(ids)
        .then((read: Record<string, LinkTags>) => {
          if (!cancelled) noteLinkTags(read)
        })
        .catch(() => {
          // why: the links keep the tints they have.
        })
        .finally(() => {
          for (const id of ids) asking.delete(id)
        })
    }
    // What the document shows: read for each link no row holds, and let go
    // of what was read for links gone.
    const pass = () => {
      queued = false
      if (cancelled) return
      const shown = new Set<string>()
      for (const el of document.querySelectorAll<HTMLElement>(LINK)) {
        const id = el.dataset['linkId'] ?? el.dataset['nameId']
        if (id !== undefined && id !== '') shown.add(id)
      }
      forgetLinkTags(shown)
      ask([...shown].filter((id) => !knowsLinkTags(id) && !tagBlocks.has(id) && !asking.has(id)))
    }
    const touchesLinks = (nodes: NodeList) => {
      for (const node of nodes) {
        if (node instanceof Element && (node.matches(LINK) || node.querySelector(LINK) !== null)) return true
      }
      return false
    }
    const observer = new MutationObserver((records) => {
      if (queued) return
      if (!records.some((r) => r.type === 'attributes' || touchesLinks(r.addedNodes) || touchesLinks(r.removedNodes))) return
      queued = true
      queueMicrotask(pass)
    })
    // A tab that goes to another page keeps its element, and a name asks once a tag has an icon.
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-name-id'] })
    pass()

    // Read again what a change set says changed: a node retagged, or one
    // trashed or restored.
    const subscriptions = new Map<string, () => void>()
    const again = (ids: string[]) => { ask(ids.filter((id) => readLinkIds().includes(id) && !asking.has(id))) }
    const follow = () => {
      const ids = new Set(readLinkIds())
      for (const [id, unsubscribe] of subscriptions) {
        if (ids.has(id)) continue
        unsubscribe()
        subscriptions.delete(id)
      }
      for (const id of ids) {
        if (!subscriptions.has(id)) subscriptions.set(id, subscribe(`tags:${id}`, () => { again([id]) }))
      }
    }
    const trash = subscribe('trash', () => { again(readLinkIds()) })
    const unfollow = subscribeLinkTags(follow)
    follow()
    return () => {
      cancelled = true
      observer.disconnect()
      unfollow()
      trash()
      for (const unsubscribe of subscriptions.values()) unsubscribe()
    }
  }, [subscribe, tagBlocks])
}
