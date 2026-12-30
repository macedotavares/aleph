// Whether the outline holds a node someone shares with this person nowhere, for the line under its page's title
// (docs/plans/network-1-people.md, 1b.2). The flag is on the node's row under the Shared node, which is read only
// while the page is such a node's.

import { SHARED_BLOCK_ID } from '@aleph/org'
import { useChildren } from './useChildren.js'
import { useSharedWithYou } from './useNetwork.js'

export function useNotPlaced(node: string): boolean {
  const shared = useSharedWithYou(node) !== null
  const { items } = useChildren(SHARED_BLOCK_ID, shared, { whole: true })
  return items.some((item) => item.block.id === node && item.notPlaced === true)
}
