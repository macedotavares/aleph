// Rows and lists for the row gestures' cases (outline-edits.test.ts and
// outline-edits-gestures.test.ts): a list of rows, with the facts a row shows.

import type { BlockWithPlacement, TaskState } from './types/block.js'
import type { RowFacts } from './types/row-facts.js'

export const facts = (children: number, total = 0, done = 0): RowFacts => ({ places: 1, children, tasks: { done, total }, fields: 'none', links: {} })

export function row(
  id: string,
  parentId: string,
  position: string,
  more: { facts?: RowFacts; task?: TaskState; hideDone?: boolean; isClone?: boolean } = {},
): BlockWithPlacement {
  return {
    block: {
      id,
      content: id,
      type: null,
      kind: null,
      createdAt: 0,
      updatedAt: 0,
      ...(more.task !== undefined ? { task: more.task } : {}),
      ...(more.hideDone ? { view: { sort: null, groupPropertyId: null, hideDone: true, showFields: null, showPath: false } } : {}),
    },
    placement: { id: `p-${id}`, blockId: id, parentId, position, createdAt: 0, isReference: false },
    placementCount: 1,
    referenceCount: 1,
    ...(more.facts !== undefined ? { facts: more.facts } : {}),
    ...(more.isClone !== undefined ? { isClone: more.isClone } : {}),
  }
}

// home: a, b (task), c; a: a1; the page's root row shows `home` in `root`.
export function outline() {
  const a = row('a', 'home', 'a0', { facts: facts(1) })
  const b = row('b', 'home', 'a1', { task: 'done', facts: facts(0) })
  const c = row('c', 'home', 'a2', { facts: facts(0) })
  const a1 = row('a1', 'a', 'a0', { facts: facts(0) })
  const home = row('home', 'root', 'a0', { facts: facts(3, 1, 1) })
  const lists = new Map<string, readonly BlockWithPlacement[]>([
    ['root', [home]],
    ['home', [a, b, c]],
    ['a', [a1]],
  ])
  return { a, b, c, a1, home, lists }
}

export const ranked = (r: BlockWithPlacement, rank: number): BlockWithPlacement => ({ ...r, view: { rank, group: null, sorted: true } })
