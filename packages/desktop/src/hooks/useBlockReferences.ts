import { useCallback, useEffect, useState } from 'react'
import type { BlockReferences, ReferenceEntry, UnlinkedMentions } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

const PAGE_SIZE = 20

interface PropertyPagination {
  offset: number
  entries: ReferenceEntry[]
  total: number
}

export function useBlockReferences(blockId: string) {
  const [references, setReferences] = useState<BlockReferences | null>(null)
  const [unlinkedMentions, setUnlinkedMentions] = useState<UnlinkedMentions | null>(null)
  const [unlinkedExpanded, setUnlinkedExpanded] = useState(false)
  const [loading, setLoading] = useState(true)

  // Pagination offsets for mentions and clones
  const [mentionsOffset, setMentionsOffset] = useState(PAGE_SIZE)
  const [clonesOffset, setClonesOffset] = useState(PAGE_SIZE)
  const [unlinkedOffset, setUnlinkedOffset] = useState(PAGE_SIZE)

  // Per-property pagination: propertyId → { offset, entries, total }
  const [propertyPages, setPropertyPages] = useState<Map<string, PropertyPagination>>(new Map())

  // Fetch linked references on mount
  useEffect(() => {
    setLoading(true)
    setReferences(null)
    setUnlinkedMentions(null)
    setUnlinkedExpanded(false)
    setMentionsOffset(PAGE_SIZE)
    setClonesOffset(PAGE_SIZE)
    setUnlinkedOffset(PAGE_SIZE)
    setPropertyPages(new Map())

    localDataService
      .getBlockReferences(blockId, PAGE_SIZE, 0, PAGE_SIZE, 0, PAGE_SIZE, 0)
      .then((refs) => {
        setReferences(refs)
        // Initialize per-property pagination
        const pages = new Map<string, PropertyPagination>()
        for (const group of refs.appearsAsProperty) {
          pages.set(group.propertyId, {
            offset: PAGE_SIZE,
            entries: group.entries,
            total: group.total,
          })
        }
        setPropertyPages(pages)
      })
      .catch(() => setReferences(null))
      .finally(() => setLoading(false))
  }, [blockId])

  // Fetch unlinked mentions lazily when expanded
  useEffect(() => {
    if (!unlinkedExpanded || unlinkedMentions !== null) return
    localDataService
      .getUnlinkedMentions(blockId, PAGE_SIZE, 0)
      .then(setUnlinkedMentions)
      .catch(() => setUnlinkedMentions({ entries: [], total: 0 }))
  }, [blockId, unlinkedExpanded, unlinkedMentions])

  const loadMoreMentions = useCallback(async () => {
    if (!references) return
    const result = await localDataService.getBlockReferences(
      blockId, PAGE_SIZE, mentionsOffset, 0, 0, 0, 0,
    )
    setReferences((prev) =>
      prev
        ? { ...prev, mentionedIn: [...prev.mentionedIn, ...result.mentionedIn] }
        : prev,
    )
    setMentionsOffset((o) => o + PAGE_SIZE)
  }, [blockId, mentionsOffset, references])

  const loadMoreClones = useCallback(async () => {
    if (!references) return
    const result = await localDataService.getBlockReferences(
      blockId, 0, 0, PAGE_SIZE, clonesOffset, 0, 0,
    )
    setReferences((prev) =>
      prev
        ? { ...prev, clonedIn: [...prev.clonedIn, ...result.clonedIn] }
        : prev,
    )
    setClonesOffset((o) => o + PAGE_SIZE)
  }, [blockId, clonesOffset, references])

  const loadMoreProperty = useCallback(async (propertyId: string) => {
    const page = propertyPages.get(propertyId)
    if (!page) return
    const result = await localDataService.getBlockReferences(
      blockId, 0, 0, 0, 0, PAGE_SIZE, page.offset,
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
  }, [blockId, propertyPages])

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
    unlinkedExpanded,
    setUnlinkedExpanded,
    propertyPages,
    loadMoreMentions,
    loadMoreClones,
    loadMoreProperty,
    loadMoreUnlinked,
  }
}
