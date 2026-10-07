// Making and unmaking trails (TR1, docs/plans/trails.md), and choosing the
// workspace's trail tag, each one undo step. Every surface goes through
// here: the row menu's entries, Settings › Trails, and later Keep (TR3).

import { TRAIL_KIND, type TrailTag } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { localDataService } from './local-data-service.js'

/**
 * A row becomes a trail: its children become its stops, as they stand, and
 * it takes the trail tag when it doesn't carry it yet.
 */
export async function turnIntoTrail(blockId: string): Promise<void> {
  const [trailTag, carried] = await Promise.all([
    localDataService.getTrailTag(),
    localDataService.getBlockTags(blockId),
  ])
  const tag = trailTag !== null && !carried.some(t => t.tag === trailTag.name) ? trailTag.name : null
  await historyStore.batch('turn-into-trail', async () => {
    await localDataService.setBlockKind(blockId, TRAIL_KIND)
    if (tag !== null) await localDataService.addTag(blockId, tag)
  }, blockId)
}

/** A trail becomes a plain block; its stops stay its children, and its tags stay. */
export async function unmakeTrail(blockId: string): Promise<void> {
  await historyStore.batch('trail-to-plain', () => localDataService.setBlockKind(blockId, null), blockId)
}

/**
 * Choose the trail tag, or none. A tag chosen goes on every trail there is
 * as well as every trail made after (your answer, 2026-10-07); the one it
 * replaces comes off none. The choice and the tags it adds are one undo
 * step, through the recorded `addTag`.
 */
export async function chooseTrailTag(tag: TrailTag | null): Promise<void> {
  const before = await localDataService.getTrailTag()
  if ((before?.tagId ?? null) === (tag?.tagId ?? null)) return
  const trails = tag !== null ? await localDataService.listTrailsWithoutTag(tag.tagId) : []
  await historyStore.batch('trail-tag', async () => {
    await localDataService.setTrailTag(tag?.tagId ?? null)
    for (const id of trails) await localDataService.addTag(id, tag!.name)
  }, tag?.tagId ?? before?.tagId ?? null)
}
