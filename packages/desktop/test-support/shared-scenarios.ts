// The walk's cases with a node shared with other people
// (docs/plans/shared-node.md, step 5), over the writer's workspace
// (`writer-workspace.ts`): the node's home moved to the Shared node, a word
// typed in its rows, and the gestures on its own place that stay yours. They
// stand beside `SCENARIOS` and are run by the tests of the saves, the kept
// index and the workspace's document; the tests of two devices leave them
// out until the sharing service carries a shared node's rows between them.

import { SHARED_BLOCK_ID } from '@aleph/org'
import { setSharedRoom, type SharedRoom } from '../electron/main/db/shared-rows.js'
import type { Ctx } from '../electron/main/services/context.js'
import { createBlock, updateBlock } from '../electron/main/services/block-edits.js'
import { movePlacement } from '../electron/main/services/placement-edits.js'
import { moveHomeToShared } from '../electron/main/services/shared-home.js'
import { HOME, MENTION, PERSON, PROJECT, STEP, placementOf, type Check } from './writer-workspace.js'

/** The cases without a shared node, which most readers run before these. */
export { SCENARIOS } from './scenarios.js'

/** A row's type, which a write of its text hands back as it is: a shared row takes no other. */
const typeOf = (ctx: Ctx, id: string): string | null =>
  (ctx.db.prepare('SELECT type FROM blocks WHERE id = ?').pluck().get(id) as string | null | undefined) ?? null

interface Walk {
  ops: Array<() => void>
  at: { n: number }
  pick: <T>(xs: readonly T[]) => T
  live: () => string[]
}

/**
 * `walk` with a node shared at its 200th step and another at its 500th: the
 * first live node that can be, one holding rows before one holding none. From
 * then on every tenth step types a word in a shared row, which the guard
 * takes; the gestures it refuses on those rows change nothing. `shared` counts
 * the nodes it shared.
 */
export function withSharing<W extends Walk>(ctx: Ctx, walk: W): W & { shared: () => number } {
  const holdsRows = ctx.db.prepare('SELECT 1 FROM placements WHERE parent_id = ? LIMIT 1')
  let shared = 0
  const share = (): void => {
    const nodes = walk.live()
    for (const id of [...nodes.filter((node) => holdsRows.get(node) !== undefined), ...nodes]) {
      try {
        moveHomeToShared(ctx, id)
        shared++
        return
      } catch {
        // why: a tag's or a property's row, a day, or a row of a node shared already is no shared node; the next is tried.
      }
    }
  }
  const type = (): void => {
    const rows = ctx.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]
    const id = rows[walk.at.n % Math.max(1, rows.length)]
    if (id !== undefined) updateBlock(ctx, id, `Shared text ${walk.at.n}`, typeOf(ctx, id))
  }
  const pick = <T>(xs: readonly T[]): T => {
    if ((xs as unknown) !== walk.ops) return walk.pick(xs)
    if (walk.at.n === 200 || walk.at.n === 500) return share as T
    return shared > 0 && walk.at.n % 10 === 5 ? (type as T) : walk.pick(xs)
  }
  return { ...walk, pick, shared: () => shared }
}

export const SHARED_SCENARIOS: ReadonlyArray<readonly [name: string, run: (ctx: Ctx, check: Check) => void]> = [
  [
    'after a node is shared: a word typed in a row of it, a row of yours beside it, its place moved, its name changed (SN1)',
    (ctx, check) => {
      moveHomeToShared(ctx, PROJECT)
      check('the node shared: its rows in a file of its own, each place of it a link line')
      updateBlock(ctx, STEP, `A first step, with [[id:${PERSON}][Ana]]`, typeOf(ctx, STEP))
      check('a word and a link typed in a shared row')
      createBlock(ctx, 'A row of your own', null, HOME, 'zz')
      check('a row of yours made beside the node')
      movePlacement(ctx, placementOf(ctx.db, PROJECT, HOME), MENTION, 'a0')
      check('the node’s place moved under another row')
      updateBlock(ctx, PROJECT, 'Project, as shared', typeOf(ctx, PROJECT))
      check('the node renamed: its link lines follow')
    },
  ],
  [
    'after two nodes are shared, the second one’s id sorting first, and a word typed in each (SN1)',
    (ctx, check) => {
      moveHomeToShared(ctx, MENTION)
      check('a node with no rows shared')
      moveHomeToShared(ctx, PROJECT)
      check('a second node shared, whose file is read before the first’s')
      updateBlock(ctx, MENTION, `Dinner with [[id:${PERSON}][Ana]]`, typeOf(ctx, MENTION))
      updateBlock(ctx, STEP, 'A step, reworded', typeOf(ctx, STEP))
      check('a word typed in each')
    },
  ],
]

/**
 * The cases where whose a shared node is changes (docs/plans/network-1-people.md, 1b.1), run by the tests of the
 * saves alone: a save by file must render a node's files again when its room says it is someone else's, as a full
 * render does. The kept index and the workspace's document wait for steps 3 and 4 of 1b.1, which decide where such a
 * node's heading goes.
 */
export const THEIRS_SCENARIOS: ReadonlyArray<readonly [name: string, run: (ctx: Ctx, check: Check) => void]> = [
  [
    'a node already in the files becomes someone else’s through its room, then the person’s own again (1b.1)',
    (ctx, check) => {
      const room: SharedRoom = { room: 'ef'.repeat(32), relay: 'wss://relay.example', openedAt: '2026-12-30T09:00:00.000Z', owner: null, theirs: false }
      moveHomeToShared(ctx, PROJECT, room)
      check('the node shared, its room in the index')
      // The node keeps its home under the Shared node alone, which a node someone else shared doesn't count as a place.
      ctx.db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id IS NOT ?').run(PROJECT, SHARED_BLOCK_ID)
      check('the node at its home alone, still in a file of its own')
      setSharedRoom(ctx.db, PROJECT, { ...room, owner: 'ab'.repeat(32), theirs: true })
      check('the room says someone else shared the node: no file holds it')
      setSharedRoom(ctx.db, PROJECT, room)
      check('the room says the node is the person’s own again: its file comes back')
    },
  ],
]
