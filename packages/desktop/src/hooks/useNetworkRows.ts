// The rows of the nodes Network lists (docs/plans/network.md, rule 21), in the
// order asked for. A node shared with people has its home under the Shared
// node, and its row is read from there; a node that only has readers stands in
// the outline, and one someone else made public in an index of its own: both
// are read by their id.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { isRemoteRowId, parseRemoteRowId, type BlockWithPlacement } from '@aleph/shared'
import { useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { headOf, subscribeRemoteNodes } from '../lib/remote-nodes.js'
import { localDataService } from '../services/local-data-service.js'
import { useChildren } from './useChildren.js'

const TOPIC = 'network-rows'

/** When each of `ids`, other people's nodes among them, was last read: a node that couldn't be is asked for again once it was. */
function useReadAt(ids: string): string {
  const read = useCallback(
    () =>
      ids
        .split(' ')
        .map((id) => {
          const reference = parseRemoteRowId(id)
          return reference === null ? '' : String(headOf(reference)?.readAt ?? '')
        })
        .join(' '),
    [ids],
  )
  return useSyncExternalStore(subscribeRemoteNodes, read)
}

export function useNetworkRows(ids: readonly string[]): BlockWithPlacement[] {
  const own = ids.some((id) => !isRemoteRowId(id))
  const { items, loading } = useChildren(SHARED_BLOCK_ID, own, { whole: true })
  const writes = useTopicVersion(TOPIC)
  const [others, setOthers] = useState<ReadonlyMap<string, BlockWithPlacement>>(new Map())
  const elsewhere = (own && loading ? [] : ids.filter((id) => !items.some((item) => item.block.id === id))).join(' ')
  const readAt = useReadAt(elsewhere)
  useEffect(() => {
    if (elsewhere === '') return undefined
    let current = true
    const put = (id: string, row: BlockWithPlacement | null): void => {
      if (current)
        setOthers((held) => {
          const next = new Map(held)
          if (row === null) next.delete(id)
          else next.set(id, row)
          return next
        })
    }
    // Each on its own: an instance that is slow holds back its own rows alone.
    for (const id of elsewhere.split(' ')) {
      localDataService.getBlockRow(id).then(
        (row) => {
          put(id, row)
        },
        () => {
          // why: someone's public node that can't be read keeps the row it had, and has none before its first read.
        },
      )
    }
    return () => {
      current = false
    }
  }, [elsewhere, writes, readAt])
  const wanted = ids.join(' ')
  const rows = useMemo(
    () => (wanted === '' ? [] : wanted.split(' ')).flatMap((id) => items.find((item) => item.block.id === id) ?? others.get(id) ?? []),
    [wanted, items, others],
  )
  useShowBlocks(TOPIC, [...others.keys()])
  return rows
}
