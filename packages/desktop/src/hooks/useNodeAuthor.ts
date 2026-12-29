// Whose node a page's path is in (docs/plans/network.md): the name that
// stands between Network and the node, for a node someone shared with this
// person and for one someone made public.

import { useSyncExternalStore } from 'react'
import { parseRemoteRowId } from '@aleph/shared'
import { sharedAuthor } from '../lib/shared-author.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { useRemoteHead } from './useRemoteNode.js'

/** The name of whoever `node` belongs to, or their handle; null for this person's own node, and until it is known. */
export function useNodeAuthor(node: string | undefined): string | null {
  // Held here, so that the name comes and is kept while the path shows.
  useRemoteHead(parseRemoteRowId(node ?? ''))
  return useSyncExternalStore(windowSharedNodes().subscribe, () => sharedAuthor(node))
}
