import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { FAVORITES_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

const PINNED_TOPIC = `children:${FAVORITES_BLOCK_ID}`

export function usePinnedBlocks() {
  const version = useTopicVersion(PINNED_TOPIC)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    localDataService.getPinnedBlocks().then((rows) => {
      if (cancelled) return
      setItems(rows)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [version])

  return { items, loading }
}

export function useIsPinned(blockId: string) {
  const { items } = usePinnedBlocks()
  return items.some((row) => row.block.id === blockId)
}

export const PINNED_BUMP_TOPIC = PINNED_TOPIC
