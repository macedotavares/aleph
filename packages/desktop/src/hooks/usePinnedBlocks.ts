import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { FAVORITES_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'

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

/**
 * The pinned rows (the sidebar's), read again when the Favorites list
 * changes or a pinned row's block does (EA6).
 */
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

/** Where the pinned rows show: what they show, said once, for the landing and the check. */
export function useShowPinned(items: readonly BlockWithPlacement[], loading: boolean): void {
  useShowBlocks(PINNED_TOPIC, items.map((row) => row.block.id))
  useShownCheck(loading ? null : 'the pinned rows', () => localDataService.getPinnedBlocks(), items)
}

export function useIsPinned(blockId: string) {
  const { items } = usePinnedBlocks()
  return items.some((row) => row.block.id === blockId)
}

export const PINNED_BUMP_TOPIC = PINNED_TOPIC
