import { emptyRowText, FORMULA_KIND, type Block } from '@aleph/shared'
import { everyReferenceCount } from '../lib/references-ipc.js'
import { localDataService } from './local-data-service.js'

/**
 * Whether a row's block may go in a merge: Backspace at the start of a row,
 * or Delete at the end of the row above it. A merge moves the text into the
 * neighbour and trashes the block, so only a block nothing else holds or
 * points at may go: no tags, no properties, no other placement, no link or
 * value pointing at it. A link from an unplaced shared node's row counts here,
 * though the count a person sees leaves it out.
 *
 * Every such block used to draw as a clone pill, which never merges. A
 * node's own row draws as the node now (docs/plans/library-home-clones.md),
 * so the merge has to ask.
 */
export async function canMergeAway(blockId: string): Promise<boolean> {
  const [renderings, references, tags, properties] = await Promise.all([
    localDataService.getRenderingCount(blockId),
    everyReferenceCount(blockId),
    localDataService.getBlockTags(blockId),
    localDataService.getBlockProperties(blockId),
  ])
  return renderings <= 1 && references <= 1 && tags.length === 0 && properties.length === 0
}

/**
 * Whether a merge joining `away`'s text into `into` rings: a formula joined to
 * a text is a broken formula (FX2). A leaving row that is empty goes as any
 * empty row does. A row given by its id, which the window doesn't hold, is read.
 */
export async function mergeJoinsFormula(into: Pick<Block, 'kind'> | string, away: Pick<Block, 'kind'> | string, awayText: string): Promise<boolean> {
  if (emptyRowText(awayText)) return false
  const kinds = await Promise.all([into, away].map(async (row) => (typeof row === 'string' ? (await localDataService.getBlock(row)).kind : row.kind)))
  return kinds.includes(FORMULA_KIND)
}
