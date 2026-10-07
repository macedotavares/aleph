// Making and unmaking trails (TR1, docs/plans/trails.md), each one undo
// step. Every surface goes through here: the row menu's entries, and later
// Keep (TR3).

import { TRAIL_KIND } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { localDataService } from './local-data-service.js'

/**
 * A row becomes a trail: its children become its stops, as they stand, and
 * it takes every tag set to join new trails that it doesn't carry yet.
 */
export async function turnIntoTrail(blockId: string): Promise<void> {
  const [joining, carried] = await Promise.all([
    localDataService.listTrailTags(),
    localDataService.getBlockTags(blockId),
  ])
  const has = new Set(carried.map(t => t.tag))
  await historyStore.batch('turn-into-trail', async () => {
    await localDataService.setBlockKind(blockId, TRAIL_KIND)
    for (const tag of joining) if (!has.has(tag)) await localDataService.addTag(blockId, tag)
  }, blockId)
}

/** A trail becomes a plain block; its stops stay its children, and its tags stay. */
export async function unmakeTrail(blockId: string): Promise<void> {
  await historyStore.batch('trail-to-plain', () => localDataService.setBlockKind(blockId, null), blockId)
}
