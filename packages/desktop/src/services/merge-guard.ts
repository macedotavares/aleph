import { localDataService } from './local-data-service.js'

/**
 * Whether a row's block may go in a merge: Backspace at the start of a row,
 * or Delete at the end of the row above it. A merge moves the text into the
 * neighbour and trashes the block, so only a block nothing else holds or
 * points at may go: no tags, no properties, no other placement, no link or
 * value pointing at it.
 *
 * Every such block used to draw as a clone pill, which never merges. A
 * node's own row draws as the node now (docs/plans/library-home-clones.md),
 * so the merge has to ask.
 */
export async function canMergeAway(blockId: string): Promise<boolean> {
  const [renderings, references, tags, properties] = await Promise.all([
    localDataService.getRenderingCount(blockId),
    localDataService.getReferenceCount(blockId),
    localDataService.getBlockTags(blockId),
    localDataService.getBlockProperties(blockId),
  ])
  return renderings <= 1 && references <= 1 && tags.length === 0 && properties.length === 0
}
