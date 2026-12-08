import { useCallback, useEffect, useState } from 'react'
import type { ReferenceEntry } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { linkTargetsOf, useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'
import { keepUnchangedRows } from '../lib/keep-rows.js'
import { present } from '@aleph/shared'

/** A tag's rows its section reads first, and each "Show more…" past them (EA10). */
const TAGGED_PAGE = 200

/**
 * A tag's page: the blocks carrying it, or a tag extending it, newest edit
 * first, its first rows and how many carry it; "Show more…" reads the next
 * (EA10, docs/plans/ea10-long-lists-by-window.md). At a page's foot the
 * section scrolls through the rest by window. Read again when a carrier
 * comes or goes (the change set names the tag), and when an entry's block
 * changes or moves (EA6, `lib/land-changes.ts`).
 */
export function useBlocksByTag(tag: string) {
  const topic = `blocks-by-tag:${tag}`
  const version = useTopicVersion(topic)
  const [read, setRead] = useState<{ tag: string; blocks: ReferenceEntry[]; total: number } | null>(null)
  const [shown, setShown] = useState({ tag, count: TAGGED_PAGE })
  const count = shown.tag === tag ? shown.count : TAGGED_PAGE
  const readPage = useCallback(
    () => localDataService.readEntriesWindows([{ list: { kind: 'tagged', tag }, start: 0, count }]).then(([w]) => ({ blocks: present(w).rows, total: present(w).length })),
    [tag, count],
  )

  useEffect(() => {
    if (tag === '') return
    let current = true
    void readPage().then(({ blocks, total }) => {
      // An entry as it was keeps its object, so only those that changed
      // render again (EA6).
      if (current) setRead((prev) => (prev?.tag === tag ? keepRead(prev, blocks, total) : { tag, blocks, total }))
    })
    return () => { current = false }
  }, [tag, version, readPage])

  // The last read shows until the next lands, as a page switches tags.
  const blocks = read?.blocks ?? NONE
  useShowBlocks(topic, blocks.map((e) => e.block.id), [], linkTargetsOf(blocks))
  useShownCheck(read?.tag === tag ? `the page of #${tag}` : null, readPage, read === null ? null : { blocks: read.blocks, total: read.total })
  const loadMore = useCallback(() => { setShown({ tag, count: count + TAGGED_PAGE }) }, [tag, count])
  return { blocks, total: read?.tag === tag ? read.total : blocks.length, loadMore }
}

const NONE: ReferenceEntry[] = []

function keepRead(prev: { tag: string; blocks: ReferenceEntry[]; total: number }, next: ReferenceEntry[], total: number): { tag: string; blocks: ReferenceEntry[]; total: number } {
  const blocks = keepUnchangedRows(prev.blocks, next)
  return blocks === prev.blocks && total === prev.total ? prev : { tag: prev.tag, blocks, total }
}
