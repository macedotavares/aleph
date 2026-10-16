import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { FAVORITES_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

const PINNED_TOPIC = `children:${FAVORITES_BLOCK_ID}`

// One read per version, shared (2026-10-16): every row asks whether its
// block is pinned (`useIsPinned`), and each read the whole list for itself,
// one call a row as a page mounted.
let shared: { version: number; read: Promise<BlockWithPlacement[]>; rows: BlockWithPlacement[] | null } | null = null

function readPinned(version: number): { read: Promise<BlockWithPlacement[]>; rows: BlockWithPlacement[] | null } {
  if (shared === null || shared.version !== version) {
    const entry: { version: number; read: Promise<BlockWithPlacement[]>; rows: BlockWithPlacement[] | null } = {
      version,
      read: localDataService.getPinnedBlocks(),
      rows: null,
    }
    entry.read.then((rows) => { entry.rows = rows }, () => { if (shared === entry) shared = null })
    shared = entry
  }
  return shared
}

export function usePinnedBlocks() {
  const version = useTopicVersion(PINNED_TOPIC)
  const [items, setItems] = useState<BlockWithPlacement[]>(() => readPinned(version).rows ?? [])
  const [loading, setLoading] = useState(() => readPinned(version).rows === null)

  useEffect(() => {
    let cancelled = false
    readPinned(version).read.then((rows) => {
      if (cancelled) return
      setItems(rows)
      setLoading(false)
    }, () => {})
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
