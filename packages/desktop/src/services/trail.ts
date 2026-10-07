// Making and unmaking trails (TR1, docs/plans/trails.md), and choosing the
// workspace's trail tag, each one undo step. Every surface goes through
// here: the row menu's entries, Settings › Trails, and Keep (TR3).

import { TRAIL_KIND, generateKeyBetween, type BlockWithPlacement, type ShownWalk, type TrailTag } from '@aleph/shared'
import { blockTitleText } from '../lib/render-links.js'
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

/**
 * Keep a walk as a trail (TR3): a row at the end of the day the walk
 * started, made if needed, named as the node it ends at (its plain text: a
 * row that is one link stands in for its node), its stops placed in order
 * with that node last, the trail tag, and the walk log's note of it, all one
 * undo step. Undone, the log forgets the trail and offers the walk again;
 * a trail deleted later ends the walk's Came by.
 *
 * `stops`: the steps chosen, in the walk's order.
 */
export async function keepWalk(walk: ShownWalk, stops: string[]): Promise<BlockWithPlacement> {
  const started = new Date(walk.at)
  const day = await localDataService.getOrCreateDate(started.getFullYear(), started.getMonth() + 1, started.getDate())
  const [rows, trailTag, end] = await Promise.all([
    localDataService.getChildren(day.dayId),
    localDataService.getTrailTag(),
    localDataService.getBlock(walk.end),
  ])
  const order = [...stops.filter(id => id !== walk.end), walk.end]
  const trail = await historyStore.batch('keep-walk', async () => {
    const made = await localDataService.createBlock(
      blockTitleText(end),
      null,
      day.dayId,
      generateKeyBetween(rows.at(-1)?.placement.position ?? null, null),
    )
    await localDataService.setBlockKind(made.block.id, TRAIL_KIND)
    let position: string | null = null
    for (const id of order) {
      position = generateKeyBetween(position, null)
      await localDataService.createPlacement(id, made.block.id, position)
    }
    if (trailTag !== null) await localDataService.addTag(made.block.id, trailTag.name)
    await localDataService.rememberKeptWalk({ key: walk.key, end: walk.end, trailId: made.block.id })
    return made
  })
  return { ...trail, block: { ...trail.block, kind: TRAIL_KIND } }
}

/**
 * Discard a walk as a suggestion (TR3): it leaves the day's Walks and every
 * Came by it would show; a trail kept from it stays. One undo step, which
 * offers it again.
 */
export async function discardWalk(walk: ShownWalk): Promise<void> {
  await historyStore.batch('discard-walk', () => localDataService.discardWalk(walk.key, true))
}
