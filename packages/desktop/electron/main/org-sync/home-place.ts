// Which of a node's places is its home: where its heading is written, every
// other place a link line.

import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { present } from '@aleph/shared'

/**
 * The home among `parents`, the parents a node is reached under (one at
 * least), in the order its places were made. The Shared node's wins over every other: a
 * node shared with other people has its home there, in a file of its own,
 * and each place it has in the outline is a link line
 * (docs/plans/shared-node-live.md, D8). Then the Library's, where a clone or
 * a tagged node is filed. Then the first place that is no pin; a node placed
 * in Favorites alone has its home there.
 */
export function homeAmong(parents: readonly string[]): string {
  if (parents.includes(SHARED_BLOCK_ID)) return SHARED_BLOCK_ID
  if (parents.includes(LIBRARY_BLOCK_ID)) return LIBRARY_BLOCK_ID
  return parents.find((parent) => parent !== FAVORITES_BLOCK_ID) ?? present(parents[0])
}
