// What org's tests share: a seeded generator and the workspace every layout test starts from.

import { emptySerializeData, type SerializeData } from '../src/serialize-types.js'
import { DAYS_BLOCK_ID, FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID, TAGS_BLOCK_ID } from '../src/types.js'

/** A seeded generator (mulberry32): the same random numbers in [0, 1) at every run. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A workspace holding Root and its six anchors, made at `created`, with the two
 * ways to add to it: `block` (an id, its content and, when it differs, its time) and `place` (a parent's rows in order).
 */
export function anchoredWorkspace(zone: string, created: number) {
  const data: SerializeData = emptySerializeData(zone)
  const block = (id: string, content: string, when = created) => data.blocks.set(id, [content, when, when])
  const place = (parent: string, ...kids: string[]) => data.children.set(parent, kids)
  block(ROOT_BLOCK_ID, 'Root')
  block(HOME_BLOCK_ID, 'Home')
  block(LIBRARY_BLOCK_ID, 'Library')
  block(DAYS_BLOCK_ID, 'Calendar')
  block(TAGS_BLOCK_ID, 'Tags')
  block(PROPERTIES_BLOCK_ID, 'Properties')
  block(FAVORITES_BLOCK_ID, 'Favorites')
  place(ROOT_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID)
  return { data, block, place }
}
