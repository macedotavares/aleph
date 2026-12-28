// The rows of the nodes Network lists (docs/plans/network.md, rule 21), in the
// order asked for. A node shared with people has its home under the Shared
// node, and its row is read from there; a node that only has readers stands in
// the outline, and its row is read by its id.

import { useEffect, useState } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { BlockWithPlacement } from '@aleph/shared'
import { useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { useChildren } from './useChildren.js'

const TOPIC = 'network-rows'

export function useNetworkRows(ids: readonly string[]): BlockWithPlacement[] {
  const { items, loading } = useChildren(SHARED_BLOCK_ID, ids.length > 0, { whole: true })
  const writes = useTopicVersion(TOPIC)
  const [others, setOthers] = useState<ReadonlyMap<string, BlockWithPlacement>>(new Map())
  const elsewhere = loading ? '' : ids.filter((id) => !items.some((item) => item.block.id === id)).join(' ')
  useEffect(() => {
    if (elsewhere === '') return undefined
    let current = true
    void Promise.all(elsewhere.split(' ').map((id) => localDataService.getBlockRow(id))).then((rows) => {
      if (current) setOthers(new Map(rows.flatMap((row) => (row === null ? [] : [[row.block.id, row]]))))
    })
    return () => {
      current = false
    }
  }, [elsewhere, writes])
  const rows = ids.flatMap((id) => items.find((item) => item.block.id === id) ?? others.get(id) ?? [])
  useShowBlocks(TOPIC, [...others.keys()])
  return rows
}
