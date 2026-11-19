// A link-only row (docs/plans/exact-clones.md): a row whose whole text is one
// link to a node, which shows that node whole wherever it stands. Its places
// are the node's places for the clone rule (`batchPlaceCounts`, the kept
// `block_places`), and it draws as the node's clone while the node shows
// whole in two or more places.

import { notCode } from './code-blocks.js'

/**
 * A link-only row, as a SQL condition on the block aliased `alias` (the
 * source of a sole link in `block_links`): live, no code, and no tag of its
 * own, which would make it a node about the link. Rows under it, its note
 * and its task box are its own.
 */
export const linkOnlyRow = (alias: string): string =>
  `${alias}.id NOT IN (SELECT block_id FROM trash) AND ${notCode(alias)} ` +
  `AND NOT EXISTS (SELECT 1 FROM block_tags lt WHERE lt.block_id = ${alias}.id)`
