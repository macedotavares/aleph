// The page a block opens (docs/plans/network-2-links.md, section 8): its own,
// but for a row that is someone's public node, a link to it and nothing else
// with nothing under it, whose page is the node's. Its path is the way you
// came, as any row's is: back to where you placed it, or through Network.

import { remoteRowId, soleReference, type Block } from '@aleph/shared'
import { historyScope } from '../lib/history-scope.js'
import { localDataService } from './local-data-service.js'
import { publishedDataService } from './published-data-service.js'

/** The public node a row is by its text, as the id its page is read by, or null: for a link to an instance the reader hasn't said yes to too. */
function nodeIn({ kind, content }: Block): string | null {
  if ((kind ?? null) !== null) return null
  const reference = soleReference(content)
  const { on, instances } = publishedDataService.remoteView()
  return reference !== null && on && instances[reference.domain] === true ? remoteRowId(reference) : null
}

/** The public node the row `block` is, or null. */
export async function publicNodeOf(block: Block): Promise<string | null> {
  const node = nodeIn(block)
  return node !== null && (await localDataService.getChildren(block.id)).length === 0 ? node : null
}

/** The id of the page `blockId` opens. */
export async function pageOf(blockId: string): Promise<string> {
  // A past version is read from what History kept, which holds no one else's nodes.
  if (historyScope() !== null) return blockId
  try {
    return (await publicNodeOf(await localDataService.getBlock(blockId))) ?? blockId
  } catch {
    // why: a block gone meanwhile opens as itself, and its page says so.
    return blockId
  }
}
