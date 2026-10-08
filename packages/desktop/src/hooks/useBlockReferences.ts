import { useCallback, useEffect, useRef, useState } from 'react'
import type { BlockReferences, ReferenceEntry, UnlinkedMentions } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion, useTravelLanding } from '../contexts/DataVersion.js'

const PAGE_SIZE = 20

interface PropertyPagination {
  offset: number
  entries: ReferenceEntry[]
  total: number
}

export function useBlockReferences(blockId: string, currentParentId: string | null) {
  // Subscribe to a "references:<blockId>" topic so callers (e.g. the
  // "Link this" button on unlinked mentions) can trigger a refresh by
  // bumping that topic. Also subscribes to the global topic via the
  // DataVersion context so a `bump()` with no args still works.
  const refsVersion = useTopicVersion(`references:${blockId}`)
  const land = useTravelLanding()

  const [references, setReferences] = useState<BlockReferences | null>(null)
  const [unlinkedMentions, setUnlinkedMentions] = useState<UnlinkedMentions | null>(null)
  const [loading, setLoading] = useState(true)

  // Pagination offsets for mentions and clones
  const [mentionsOffset, setMentionsOffset] = useState(PAGE_SIZE)
  const [clonesOffset, setClonesOffset] = useState(PAGE_SIZE)
  const [unlinkedOffset, setUnlinkedOffset] = useState(PAGE_SIZE)

  // Per-property pagination: propertyId → { offset, entries, total }
  const [propertyPages, setPropertyPages] = useState<Map<string, PropertyPagination>>(new Map())

  // How far each list has been paged, read by a refresh without making the
  // fetch depend on it.
  const loaded = useRef({ mentions: PAGE_SIZE, clones: PAGE_SIZE, unlinked: PAGE_SIZE, property: PAGE_SIZE })
  loaded.current = {
    mentions: mentionsOffset,
    clones: clonesOffset,
    unlinked: unlinkedOffset,
    property: Math.max(PAGE_SIZE, ...[...propertyPages.values()].map((p) => p.offset)),
  }
  const shownTarget = useRef<string | null>(null)

  // A new block (or placement) starts from the first page with nothing
  // shown. A refresh of the same one keeps what's on screen and swaps the
  // lists when they land, with the pages already loaded: blanking it
  // unmounted the section, its collapse state with it, so any edit
  // anywhere (a property value is a global bump) folded every row a user
  // had opened in the panel.
  useEffect(() => {
    const target = `${blockId}\u0000${currentParentId ?? ''}`
    const refresh = shownTarget.current === target
    shownTarget.current = target
    const limits = refresh
      ? loaded.current
      : { mentions: PAGE_SIZE, clones: PAGE_SIZE, unlinked: PAGE_SIZE, property: PAGE_SIZE }
    if (!refresh) {
      setLoading(true)
      setReferences(null)
      setUnlinkedMentions(null)
      setMentionsOffset(PAGE_SIZE)
      setClonesOffset(PAGE_SIZE)
      setUnlinkedOffset(PAGE_SIZE)
      setPropertyPages(new Map())
    }

    let stale = false
    // Load the first page of unlinked entries up front rather than just
    // the count — the previous "count first, entries on expand" split could
    // surface a header with stale total>0 from one query while the entries
    // query later returned nothing, leaving an empty section that
    // collapsed itself on expand.
    Promise.all([
      localDataService.getBlockReferences(
        blockId, limits.mentions, 0, limits.clones, 0, limits.property, 0, currentParentId,
      ),
      localDataService.getUnlinkedMentions(blockId, limits.unlinked, 0),
    ])
      .then(([refs, unlinked]) => {
        if (stale) return
        const pages = new Map<string, PropertyPagination>()
        for (const group of refs.appearsAsProperty) {
          pages.set(group.propertyId, {
            offset: limits.property,
            entries: group.entries,
            total: group.total,
          })
        }
        const update = () => {
          setReferences(refs)
          setUnlinkedMentions(unlinked)
          setPropertyPages(pages)
        }
        // A refresh of the lists on screen lets their rows travel.
        if (refresh) land(update)
        else update()
      })
      .catch(() => {
        // A failed refresh leaves the panel as it was.
        if (!stale && !refresh) setReferences(null)
      })
      .finally(() => {
        if (!stale) setLoading(false)
      })
    return () => { stale = true }
  }, [blockId, currentParentId, refsVersion, land])

  // First page of unlinked entries is loaded with the initial fetch above —
  // no separate fetch on expand needed.

  const loadMoreMentions = useCallback(async () => {
    if (!references) return
    const result = await localDataService.getBlockReferences(
      blockId, PAGE_SIZE, mentionsOffset, 0, 0, 0, 0, currentParentId,
    )
    setReferences((prev) =>
      prev
        ? { ...prev, mentionedIn: [...prev.mentionedIn, ...result.mentionedIn] }
        : prev,
    )
    setMentionsOffset((o) => o + PAGE_SIZE)
  }, [blockId, mentionsOffset, references, currentParentId])

  const loadMoreClones = useCallback(async () => {
    if (!references) return
    const result = await localDataService.getBlockReferences(
      blockId, 0, 0, PAGE_SIZE, clonesOffset, 0, 0, currentParentId,
    )
    setReferences((prev) =>
      prev
        ? { ...prev, clonedIn: [...prev.clonedIn, ...result.clonedIn] }
        : prev,
    )
    setClonesOffset((o) => o + PAGE_SIZE)
  }, [blockId, clonesOffset, references, currentParentId])

  const loadMoreProperty = useCallback(async (propertyId: string) => {
    const page = propertyPages.get(propertyId)
    if (!page) return
    const result = await localDataService.getBlockReferences(
      blockId, 0, 0, 0, 0, PAGE_SIZE, page.offset, currentParentId,
    )
    // Find the matching property group in the result
    const group = result.appearsAsProperty.find((g) => g.propertyId === propertyId)
    if (!group) return
    setPropertyPages((prev) => {
      const next = new Map(prev)
      const existing = next.get(propertyId)!
      next.set(propertyId, {
        offset: existing.offset + PAGE_SIZE,
        entries: [...existing.entries, ...group.entries],
        total: existing.total,
      })
      return next
    })
  }, [blockId, propertyPages, currentParentId])

  const loadMoreUnlinked = useCallback(async () => {
    if (!unlinkedMentions) return
    const result = await localDataService.getUnlinkedMentions(blockId, PAGE_SIZE, unlinkedOffset)
    setUnlinkedMentions((prev) =>
      prev
        ? { entries: [...prev.entries, ...result.entries], total: prev.total }
        : prev,
    )
    setUnlinkedOffset((o) => o + PAGE_SIZE)
  }, [blockId, unlinkedOffset, unlinkedMentions])

  return {
    references,
    unlinkedMentions,
    loading,
    propertyPages,
    loadMoreMentions,
    loadMoreClones,
    loadMoreProperty,
    loadMoreUnlinked,
  }
}
