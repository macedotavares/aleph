import { useEffect, useState } from 'react'
import type { RelatedBlocks } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { keepUnchangedRows } from '../lib/keep-rows.js'

const NONE: RelatedBlocks = { entries: [], indexing: false }

/**
 * A page's Related section (RB1, docs/plans/related-blocks.md): the blocks
 * closest to it in meaning that nothing ties to it. Read again when a
 * semantic pass names the page, its vectors able to change the list (EA9,
 * docs/plans/ea9-semantic-index-by-change.md, §4), and when what ties to it
 * changes.
 */
export function useRelatedBlocks(blockId: string): RelatedBlocks {
  const passed = useTopicVersion(`related:${blockId}`)
  const own = useTopicVersion(`references:${blockId}`)
  const [related, setRelated] = useState<RelatedBlocks>(NONE)
  useEffect(() => {
    if (blockId === '') return
    let current = true
    void localDataService.getRelated(blockId).then((next) => {
      if (!current) return
      // Read again, it can find the list as it was: then its entries don't
      // render, and an entry as it was keeps its object when another
      // changed (EA6).
      setRelated((prev) => {
        const entries = keepUnchangedRows(prev.entries, next.entries)
        return entries === prev.entries && prev.indexing === next.indexing ? prev : { ...next, entries }
      })
    }).catch(() => { /* why: the list keeps what it shows. */ })
    return () => {
      current = false
    }
  }, [blockId, passed, own])
  return related
}
