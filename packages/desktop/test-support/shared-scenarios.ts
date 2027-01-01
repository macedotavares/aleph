// The walk's cases with a node shared with other people
// (docs/plans/shared-node.md, step 5), over the writer's workspace
// (`writer-workspace.ts`): the node's home moved to the Shared node, a word
// typed in its rows, and the gestures on its own place that stay yours. They
// stand beside `SCENARIOS` and are run by the tests of the saves, the kept
// index and the workspace's document; the tests of two devices leave them
// out until the sharing service carries a shared node's rows between them.

import { SHARED_BLOCK_ID, sharedFile } from '@aleph/org'
import { expect } from 'vitest'
import { NO_PLACE, setSharedRoom, sharedNodeOf, type SharedRoom } from '../electron/main/db/shared-rows.js'
import { renderFolder } from '../electron/main/org-sync/sync.js'
import type { Ctx } from '../electron/main/services/context.js'
import { createBlock, updateBlock } from '../electron/main/services/block-edits.js'
import { projectGraph } from '../electron/main/services/graph.js'
import { restoreBlock, trashBlock } from '../electron/main/services/trash.js'
import { pinBlock, unpinBlock } from '../electron/main/services/favorites.js'
import { createPlacement, movePlacement, removePlacement } from '../electron/main/services/placement-edits.js'
import { positionAfterLast } from '../electron/main/services/positions.js'
import { asSharing } from '../electron/main/services/shared-guard.js'
import { moveHomeToShared } from '../electron/main/services/shared-home.js'
import { DETAIL, HOME, MENTION, PERSON, PROJECT, STEP, placementOf, type Check } from './writer-workspace.js'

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

/** The room of a node someone else shared with the person: the owner's key is invented. */
const THEIRS_ROOM: SharedRoom = {
  room: 'cd'.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-30T09:00:00.000Z',
  owner: 'ab'.repeat(32),
  theirs: true,
  stay: 1,
}

/** The places of `id` in the person's outline: under a parent that gives a node someone else shared one (`NO_PLACE`). */
const ownPlaces = (ctx: Ctx, id: string): string[] =>
  ctx.db
    .prepare(`SELECT id FROM placements WHERE block_id = ? AND parent_id NOT IN (${NO_PLACE.map(() => '?').join(', ')}) ORDER BY rowid`)
    .pluck()
    .all(id, ...NO_PLACE) as string[]

/** A node someone else shared, as it arrives from Network: its room says so, and it stands under its home alone. */
function makeTheirs(ctx: Ctx, id: string): void {
  setSharedRoom(ctx.db, id, THEIRS_ROOM)
  ctx.db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id IS NOT ?').run(id, SHARED_BLOCK_ID)
}

/**
 * `walk` with a node shared at its 200th step and another at its 500th: the
 * first live node that can be, one holding rows before one holding none. From
 * then on every tenth step types a word in a shared row, which the guard
 * takes; the gestures it refuses on those rows change nothing. At its 300th
 * step the first node becomes someone else's and loses its places, and from
 * then on every tenth step at 7 pins it, unpins it, places it or takes it out
 * (docs/plans/network-1-people.md, 1b.1). `shared` counts the nodes it shared.
 */
export function withSharing<W extends Walk>(ctx: Ctx, walk: W): W & { shared: () => number } {
  const holdsRows = ctx.db.prepare('SELECT 1 FROM placements WHERE parent_id = ? LIMIT 1')
  let shared = 0
  const nodes: string[] = []
  let theirs: string | null = null
  const share = (): void => {
    const live = walk.live()
    for (const id of [...live.filter((node) => holdsRows.get(node) !== undefined), ...live]) {
      try {
        moveHomeToShared(ctx, id)
        nodes.push(id)
        shared++
        return
      } catch {
        // why: a tag's or a property's row, a day, or a row of a node shared already is no shared node; the next is tried.
      }
    }
  }
  const becomeTheirs = (): void => {
    const [id] = nodes
    if (id === undefined) return
    makeTheirs(ctx, id)
    theirs = id
  }
  /** What the person does with the node someone else shared: each refusal changes nothing. */
  const gestures: ReadonlyArray<(id: string) => void> = [
    (id) => pinBlock(ctx, id),
    (id) => {
      unpinBlock(ctx, id)
    },
    (id) => {
      const parent = walk.pick([HOME, ...walk.live().filter((row) => sharedNodeOf(ctx.db, row) === null)])
      createPlacement(ctx, id, parent, positionAfterLast(ctx.db, parent))
    },
    (id) => {
      const places = ownPlaces(ctx, id)
      if (places.length > 0) removePlacement(ctx, walk.pick(places))
    },
  ]
  const onTheirs = (): void => {
    if (theirs !== null) walk.pick(gestures)(theirs)
  }
  const type = (): void => {
    const rows = ctx.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]
    const id = rows[walk.at.n % Math.max(1, rows.length)]
    if (id !== undefined) updateBlock(ctx, id, `Shared text ${walk.at.n}`, typeOf(ctx, id))
  }
  const pick = <T>(xs: readonly T[]): T => {
    if ((xs as unknown) !== walk.ops) return walk.pick(xs)
    if (walk.at.n === 200 || walk.at.n === 500) return share as T
    if (walk.at.n === 300) return becomeTheirs as T
    if (theirs !== null && walk.at.n % 10 === 7) return onTheirs as T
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

/** Which files of a full render hold `id`'s heading: none, or its own file under `shared/` alone, which is there only then. */
function headingIn(ctx: Ctx, id: string): string[] {
  const { files } = renderFolder(ctx.db)
  const holding = [...files].filter(([, text]) => text.includes(`:ID: ${id}`)).map(([path]) => path)
  expect(files.has(sharedFile(id)), 'a file of its own while its heading is in one').toBe(holding.length > 0)
  return holding
}

/** Those of `ids` the Graph draws, as the whole projection reads them. */
const drawn = (ctx: Ctx, ids: readonly string[]): string[] => {
  const { blockNodeIds } = projectGraph(ctx.db)
  return ids.filter((id) => blockNodeIds.has(id))
}

/** Whether the whole projection draws a line from `a` to `b`. */
const linked = (ctx: Ctx, a: string, b: string): boolean => projectGraph(ctx.db).linkEdges.some(([s, t]) => s === a && t === b)

/** A row the third case makes, to place the node under and send to the Trash. */
const IDEAS = 'fd000000-0000-4000-a000-0000000000b3'

/**
 * The cases where whose a shared node is changes (docs/plans/network-1-people.md, 1b.1), run by the tests of the
 * saves and by the kept graph's (`graph-kept.test.ts`, 1b.3): a save by file must render a node's files again when its
 * room says it is someone else's, as a full render does, and a node someone else shared has its heading in its own
 * file only while the person places it. The kept graph must leave such a node out while no place holds it, and keep
 * equal to the whole projection as it comes and goes. The kept index and the workspace's document wait for step 4 of 1b.1.
 */
export const THEIRS_SCENARIOS: ReadonlyArray<readonly [name: string, run: (ctx: Ctx, check: Check) => void]> = [
  [
    'a node already in the files becomes someone else’s through its room, then the person’s own again (1b.1)',
    (ctx, check) => {
      const room: SharedRoom = {
        room: 'ef'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-12-30T09:00:00.000Z',
        owner: null,
        theirs: false,
        stay: 0,
      }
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
  [
    'a node someone else shared, pinned, linked from a row of the person’s, placed and taken out (1b.1)',
    (ctx, check) => {
      moveHomeToShared(ctx, PROJECT)
      makeTheirs(ctx, PROJECT)
      check('a node someone else shared, in no place: no file holds it')
      expect(headingIn(ctx, PROJECT)).toEqual([])
      pinBlock(ctx, PROJECT)
      check('pinned, which is no place: its pin’s line alone, with its title')
      expect(headingIn(ctx, PROJECT)).toEqual([])
      updateBlock(ctx, MENTION, `Dinner, see [[id:${PROJECT}][Project]]`, typeOf(ctx, MENTION))
      check('linked from a row of the person’s')
      expect(headingIn(ctx, PROJECT)).toEqual([])
      createPlacement(ctx, PROJECT, HOME, positionAfterLast(ctx.db, HOME))
      check('placed under Home: its own file holds it')
      expect(headingIn(ctx, PROJECT)).toEqual([sharedFile(PROJECT)])
      removePlacement(ctx, placementOf(ctx.db, PROJECT, HOME))
      check('taken out: its file goes, and its pin stays')
      expect(headingIn(ctx, PROJECT)).toEqual([])
      unpinBlock(ctx, PROJECT)
      check('unpinned')
      expect(headingIn(ctx, PROJECT)).toEqual([])
      // A pin of a row of it, which the guard refuses and the files can still hold: a link line with the row's text.
      asSharing(ctx.db, () => pinBlock(ctx, STEP))
      check('a row of it pinned: its pin’s line alone')
      expect(headingIn(ctx, STEP)).toEqual([])
      unpinBlock(ctx, STEP)
      check('the row unpinned')
    },
  ],
  [
    'a node someone else shared, its rows linking out and the person’s rows linking in, left out of the Graph until placed (1b.3)',
    (ctx, check) => {
      updateBlock(ctx, STEP, `A step, with [[id:${PERSON}][Ana]]`, typeOf(ctx, STEP))
      updateBlock(ctx, DETAIL, `A detail, see [[id:${MENTION}][lunch]]`, typeOf(ctx, DETAIL))
      updateBlock(ctx, MENTION, `Lunch with [[id:${PERSON}][Ana]] about [[id:${PROJECT}][Project]]`, typeOf(ctx, MENTION))
      check('the node’s rows link out, and rows of the person’s link in')
      const OF_IT = [PROJECT, STEP]
      moveHomeToShared(ctx, PROJECT)
      makeTheirs(ctx, PROJECT)
      check('someone else’s node, in no place')
      expect(drawn(ctx, OF_IT)).toEqual([])
      // The detail keeps a place of its own under Home, and `shared_blocks` doesn't give it to the node: the files
      // write it, so the Graph draws it by its link to the lunch row.
      expect(drawn(ctx, [PERSON, MENTION, DETAIL])).toEqual([PERSON, MENTION, DETAIL])
      expect(linked(ctx, MENTION, PROJECT)).toBe(false)
      pinBlock(ctx, PROJECT)
      check('pinned, which is no place')
      expect(drawn(ctx, OF_IT)).toEqual([])
      createPlacement(ctx, PROJECT, HOME, positionAfterLast(ctx.db, HOME))
      check('placed under Home')
      expect(drawn(ctx, OF_IT)).toEqual(OF_IT)
      expect(linked(ctx, MENTION, PROJECT)).toBe(true)
      removePlacement(ctx, placementOf(ctx.db, PROJECT, HOME))
      check('taken out')
      expect(drawn(ctx, OF_IT)).toEqual([])
      createBlock(ctx, 'Ideas for the summer', null, HOME, 'zz', { id: IDEAS })
      createPlacement(ctx, PROJECT, IDEAS, 'a0')
      check('placed under a row of the person’s')
      expect(drawn(ctx, OF_IT)).toEqual(OF_IT)
      trashBlock(ctx, IDEAS)
      check('the row that places it sent to the Trash')
      expect(drawn(ctx, OF_IT)).toEqual([])
      restoreBlock(ctx, IDEAS)
      check('the row brought back')
      expect(drawn(ctx, OF_IT)).toEqual(OF_IT)
      removePlacement(ctx, placementOf(ctx.db, PROJECT, IDEAS))
      check('its place under the row taken away')
      expect(drawn(ctx, OF_IT)).toEqual([])
      setSharedRoom(ctx.db, PROJECT, { ...THEIRS_ROOM, theirs: false })
      check('its room says it is the person’s own: drawn at its home')
      expect(drawn(ctx, OF_IT)).toEqual(OF_IT)
      setSharedRoom(ctx.db, PROJECT, THEIRS_ROOM)
      check('its room says someone else shared it again')
      expect(drawn(ctx, OF_IT)).toEqual([])
    },
  ],
]
