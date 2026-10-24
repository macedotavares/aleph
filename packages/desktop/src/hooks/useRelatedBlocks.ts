import { useEffect, useState } from 'react'
import type { RelatedBlocks } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { keepUnchangedRows } from '../lib/keep-rows.js'

const NONE: RelatedBlocks = { entries: [], indexing: false }

/** While the index builds, the list is read again this often: it grows as blocks are embedded. */
const WHILE_INDEXING_MS = 5000

/**
 * A page's Related section (RB1, docs/plans/related-blocks.md): the blocks
 * closest to it in meaning that nothing ties to it, read again when the
 * writes pause, and every few seconds while the index is still building.
 */
export function useRelatedBlocks(blockId: string): RelatedBlocks {
  const settled = useTopicVersion(GRAPH_SETTLED_TOPIC)
  const own = useTopicVersion(`references:${blockId}`)
  const [related, setRelated] = useState<RelatedBlocks>(NONE)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (blockId === '') return
    let current = true
    let timer: ReturnType<typeof setTimeout> | null = null
    void localDataService.getRelated(blockId).then((next) => {
      if (!current) return
      // Read again at every pause, it mostly finds the list as it was: then
      // its entries don't render, and an entry as it was keeps its object
      // when another changed (EA6).
      setRelated((prev) => {
        const entries = keepUnchangedRows(prev.entries, next.entries)
        return entries === prev.entries && prev.indexing === next.indexing ? prev : { ...next, entries }
      })
      if (next.indexing) timer = setTimeout(() => setTick((t) => t + 1), WHILE_INDEXING_MS)
    }).catch(() => {})
    return () => {
      current = false
      if (timer !== null) clearTimeout(timer)
    }
  }, [blockId, settled, own, tick])
  return related
}
