// A row that leaves a shared node takes ids of its own, over a real relay (docs/plans/moved-out-row.md, step 4). Ana
// shares a trip plan and Bea joins it. When either of them moves a row out, the mover keeps it under new ids and the
// other finds the old ids in their Trash. Nothing refuses a row that arrives afterwards: a row moved into another node
// they both share, a node Bea shares later that holds her copy, and the row Ana restores from her Trash. An undo puts
// the old ids back in the node, with what Bea typed in her copy since. A Restore that brought the row back outside
// the node goes back to the Trash on its undo as the node's entry, as it was, and its redo takes the row out again
// under the same new ids.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FAVORITES_BLOCK_ID, present, type TakenOut } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { updateBlock } from '../services/block-edits.js'
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { withTakeBack } from '../services/taken-out.js'
import { theirsTrash } from '../services/theirs-trash.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { restoreFromTrash, unrestoreFromTrash } from '../services/trash-relink.js'
import { refusedOf } from './refused.js'
import {
  EMPTY_WORKSPACE,
  MAPS,
  NOTES,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  copiedWorkspace,
  FERRY,
  documentOf,
  heading,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from './test-support.js'

/** Bea's own node, where she puts what she takes out of the trip plan. */
const NOTEBOOK = '019b5a10-0000-7000-8000-00000000b031'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function join(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

/** `owner` shares `node`, and `other` joins it by a link, once `other`'s index holds `row` and both documents agree. */
async function shareWith(owner: Member, other: Member, node: string, row: string): Promise<void> {
  expect(await owner.service.share(node)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await owner.service.nodes()).find((one) => one.node === node)?.opened === true)
  const invited = await owner.service.invite(node)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await other.service.join(invited.link)).toEqual({ ok: true })
  await until('the other index holds the node', () => other.text(row) !== undefined)
  // It lands in no place and in no file until its person places it (docs/plans/network.md, rule 13).
  other.place(node)
  await until('both documents agree', () => other.service.peek(node) !== null && documentOf(owner, node) === documentOf(other, node))
}

/** Ana with the trip plan shared, and Bea, who has a Notebook of her own, joined to it by a link. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE + heading(3, 'Notebook', NOTEBOOK))
  await shareWith(a, b, TRIP, MAPS)
  return { a, b }
}

/** The rows under `parent` in a member's index, out of the Trash, in order, by their text. */
const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare(
      `SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid`,
    )
    .pluck()
    .all(parent) as string[]

/** The block of the last row under `parent`, as the index holds it: what a move out left there, read without its answer. */
const lastUnder = (one: Member, parent: string): string =>
  one.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position DESC, rowid DESC LIMIT 1').pluck().get(parent) as string

const placeOf = (one: Member, block: string): string => one.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(block) as string
const inTrash = (one: Member, block: string): boolean => one.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(block) !== undefined
const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]
const refused = (one: Member, node: string): number => refusedOf(present(one.service.peek(node)).document).size

/** Everything that holds each of `nodes` agrees, once quiet: the documents, the files, no row refused, and `shared_blocks` as the whole fill names it. */
async function agree(a: Member, b: Member, nodes: readonly string[] = [TRIP]): Promise<void> {
  for (const node of nodes) {
    await until('both documents agree', () => documentOf(a, node) === documentOf(b, node)).catch(() => undefined)
    expect(documentOf(a, node)).toBe(documentOf(b, node))
    await until('both files agree', () => a.sharedFile(node) === b.sharedFile(node)).catch(() => undefined)
    expect(b.sharedFile(node)).toBe(a.sharedFile(node))
    for (const one of [a, b]) expect(refused(one, node)).toBe(0)
  }
  expect(sharedRows(b)).toEqual(sharedRows(a))
  for (const one of [a, b]) expect(fillSharedBlocks(one.db)).toEqual({ joined: [], left: [] })
  expect(a.notes).toEqual([])
  expect(b.notes).toEqual([])
}

/** The maps moved out by `one` to the end of the list under `parent`: the new ids of the maps and of the harbour map, read from the index. */
function moveMapsOut(one: Member, parent: string): { pack: string; maps: string } {
  movePlacement(one.ctx, placeOf(one, PACK), parent, positionAfterLast(one.db, parent))
  const pack = lastUnder(one, parent)
  const maps = lastUnder(one, pack)
  expect(one.text(pack)).toBe('Pack the maps')
  expect(one.text(maps)).toBe('The harbour map')
  return { pack, maps }
}

describe('a row that leaves a shared node', () => {
  it('takes ids of its own when the owner moves it out, and the member finds the old ids in her Trash', async () => {
    const { a, b } = await pair()
    const { pack, maps } = moveMapsOut(a, NOTES)
    expect([pack, maps]).not.toContain(PACK)
    expect([pack, maps]).not.toContain(MAPS)
    for (const old of [PACK, MAPS]) expect(a.text(old)).toBeUndefined()
    expect(under(a, NOTES)).toEqual(['Pack the maps'])
    expect(under(a, pack)).toEqual(['The harbour map'])
    await until('Bea’s index holds the maps in her Trash', () => inTrash(b, PACK))
    expect(inTrash(b, MAPS)).toBe(true)
    expect(under(b, TRIP)).toEqual(['Book the ferry'])
    expect(b.text(pack)).toBeUndefined()
    for (const one of [a, b]) for (const old of [PACK, MAPS]) expect(one.service.peek(TRIP)?.document.has(old)).toBe(false)
    await agree(a, b)
  }, 60_000)

  it('joins another node both share under ids of its own, and neither of them refuses it', async () => {
    const { a, b } = await pair()
    await shareWith(a, b, NOTES, NOTES)
    const { pack, maps } = moveMapsOut(b, NOTES)
    expect([pack, maps]).not.toContain(PACK)
    await until('Ana’s index holds the maps in the Notes', () => a.text(pack) === 'Pack the maps' && a.text(maps) === 'The harbour map')
    await until('Ana’s index holds the old maps in her Trash', () => inTrash(a, PACK))
    for (const one of [a, b]) {
      expect(under(one, NOTES)).toEqual(['Pack the maps'])
      expect(under(one, pack)).toEqual(['The harbour map'])
      expect(under(one, TRIP)).toEqual(['Book the ferry'])
    }
    for (const old of [PACK, MAPS]) expect(b.text(old)).toBeUndefined()
    expect(sharedRows(a)).toEqual(expect.arrayContaining([pack, maps]))
    await agree(a, b, [TRIP, NOTES])
  }, 60_000)

  it('goes back into the node under its old ids on an undo, with what Bea typed in her copy, and a redo takes it out under the same new ids', async () => {
    const { a, b } = await pair()
    const at = b.db.prepare('SELECT position FROM placements WHERE block_id = ?').pluck().get(PACK) as string
    const t = present(movePlacement(b.ctx, placeOf(b, PACK), NOTEBOOK, positionAfterLast(b.db, NOTEBOOK)).takenOut)
    await until('Ana’s index holds the maps in her Trash', () => inTrash(a, PACK))
    updateBlock(b.ctx, t.root[1], 'Pack the maps and the tide table', null)

    const back = movePlacement(b.ctx, t.place[1], TRIP, at, false, false, undefined, t)
    expect(back.blockId).toBe(PACK)
    await until('Ana’s index holds the maps back in the plan, with Bea’s words', () => !inTrash(a, PACK) && a.text(PACK) === 'Pack the maps and the tide table')
    for (const one of [a, b]) {
      expect(under(one, TRIP)).toEqual(['Book the ferry', 'Pack the maps and the tide table'])
      expect(under(one, PACK)).toEqual(['The harbour map'])
    }
    expect(inTrash(a, MAPS)).toBe(false)
    expect(b.text(t.root[1])).toBeUndefined()
    expect(under(b, NOTEBOOK)).toEqual([])
    await agree(a, b)

    const again = present(movePlacement(b.ctx, placeOf(b, PACK), NOTEBOOK, positionAfterLast(b.db, NOTEBOOK)).takenOut)
    expect(again.blocks).toEqual(t.blocks)
    expect(under(b, t.root[1])).toEqual(['The harbour map'])
    await until('Ana’s index holds the maps in her Trash again', () => inTrash(a, PACK))
    expect(a.text(PACK)).toBe('Pack the maps and the tide table')
    expect(under(a, TRIP)).toEqual(['Book the ferry'])
    await agree(a, b)
  }, 60_000)

  it('arrives whole when Bea later shares the node that holds her copy with Ana, who keeps the old row in her Trash', async () => {
    const { a, b } = await pair()
    const { pack, maps } = moveMapsOut(b, NOTEBOOK)
    await until('Ana’s index holds the maps in her Trash', () => inTrash(a, PACK))
    await shareWith(b, a, NOTEBOOK, maps)
    const document = present(a.service.peek(NOTEBOOK)).document
    expect(refusedOf(document).size).toBe(0)
    for (const row of document.rows()) expect(a.text(row)).toBeDefined()
    expect(under(a, NOTEBOOK)).toEqual(['Pack the maps'])
    expect(under(a, pack)).toEqual(['The harbour map'])
    expect(inTrash(a, PACK)).toBe(true)
    expect(inTrash(a, MAPS)).toBe(true)
    await agree(a, b, [TRIP, NOTEBOOK])
  }, 60_000)

  // Bea deleted "The harbour map", and Ana deleted "Pack the maps", the row it stood under, since. The map keeps a place
  // outside the Trash, a pin, which the guard keeps a row of a shared node from and is set here by hand: it is the state
  // in which a Restore brings the row back outside the node (backlog #2446).
  it('goes back to Bea’s Trash as the node’s entry on her Restore’s undo, as before it, and her redo takes it out under the same new ids', async () => {
    const { a, b } = await pair()
    trashBlock(b.ctx, MAPS)
    await until('Ana’s index holds the harbour map in her Trash', () => inTrash(a, MAPS))
    trashBlock(a.ctx, PACK)
    await until('Bea’s index holds the maps in her Trash', () => inTrash(b, PACK))
    b.db
      .prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES ('pin-of-the-map', ?, ?, 'a0', 9e12, 0)")
      .run(MAPS, FAVORITES_BLOCK_ID)
    const entry = (): unknown => ({
      trash: b.db.prepare('SELECT block_id, root_id, unlinked, value_from FROM trash ORDER BY block_id').all(),
      places: b.db.prepare('SELECT id, parent_id, position, created_at, is_reference FROM placements WHERE block_id = ? ORDER BY id').all(MAPS),
      shared: sharedRows(b),
      node: theirsTrash(b.db, [TRIP]).get(MAPS),
      text: b.text(MAPS),
    })
    const before = entry()
    const document = documentOf(b, TRIP)
    expect(before).toMatchObject({ node: TRIP, text: 'The harbour map' })
    let first: TakenOut | null = null
    for (let round = 0; round < 2; round++) {
      const t = present(restoreFromTrash(b.ctx, MAPS).takenOut)
      first ??= t
      expect(t.blocks).toEqual(first.blocks)
      expect(b.text(t.root[1])).toBe('The harbour map')
      expect(b.text(MAPS)).toBeUndefined()
      withTakeBack(b.ctx, t, t.root[1], (id) => {
        unrestoreFromTrash(b.ctx, { blockId: id, relinked: null, from: null })
      })
      expect(entry()).toEqual(before)
      expect(b.text(t.root[1])).toBeUndefined()
      // Neither the Restore nor its undo writes to the node: its document is as it was.
      b.indexChanged()
      await new Promise((done) => setTimeout(done, 300))
      expect(documentOf(b, TRIP)).toBe(document)
    }
    // Ana restores the maps, then the harbour map under them: the plan holds both again, and Bea's copy takes them.
    restoreBlock(a.ctx, PACK)
    restoreBlock(a.ctx, MAPS)
    await until('Bea’s index holds the harbour map back in the plan', () => under(b, PACK).length === 1 && !inTrash(b, MAPS), 30_000)
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    expect(under(b, PACK)).toEqual(['The harbour map'])
    expect(refused(b, TRIP)).toBe(0)
    expect(inTrash(b, PACK)).toBe(false)
    await agree(a, b)
  }, 60_000)

  it('comes back to Bea in the plan when Ana restores it from her Trash, with nothing refused, and Bea keeps her copy', async () => {
    const { a, b } = await pair()
    const { pack, maps } = moveMapsOut(b, NOTEBOOK)
    await until('Ana’s index holds the maps in her Trash', () => inTrash(a, PACK))
    restoreBlock(a.ctx, PACK)
    await until('Bea’s index holds the maps in the plan again', () => under(b, TRIP).length === 2 && b.text(PACK) === 'Pack the maps')
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    expect(under(b, PACK)).toEqual(['The harbour map'])
    expect(refused(b, TRIP)).toBe(0)
    expect(under(b, NOTEBOOK)).toEqual(['Pack the maps'])
    expect(under(b, pack)).toEqual(['The harbour map'])
    expect(b.text(maps)).toBe('The harbour map')
    await agree(a, b)
  }, 60_000)
})

// Backlog #2436: Ana's row in the plan mentions her Notes, which she hasn't shared, and Bea moves the row to her Notebook.
describe('a mention of a node its author keeps private, in a row moved out', () => {
  const MENTION = `See [[id:${NOTES}][Notes]] and maps`

  /** Ana shares her Notes with `one` by a link, as she would weeks later. */
  async function notesShared(a: Member, one: Member): Promise<void> {
    expect(await a.service.share(NOTES)).toEqual({ ok: true })
    await until('the relay holds the Notes', async () => (await a.service.nodes()).find(({ node }) => node === NOTES)?.opened === true)
    const invited = await a.service.invite(NOTES)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await one.service.join(invited.link)).toEqual({ ok: true })
  }

  it.each([
    ['in the index she moved it in', false],
    ['in an index built again from her files', true],
  ])(
    'reads “private node” with no node made for it, and takes the node’s name once Ana shares it, %s',
    async (_where, rebuilt) => {
      const a = join('ana', TRIP_WORKSPACE.replace('Book the ferry', MENTION))
      const b = join('bea', EMPTY_WORKSPACE + heading(3, 'Notebook', NOTEBOOK))
      await shareWith(a, b, TRIP, MAPS)
      movePlacement(b.ctx, placeOf(b, FERRY), NOTEBOOK, positionAfterLast(b.db, NOTEBOOK))
      const own = lastUnder(b, NOTEBOOK)
      const unshared = `See [[id:${NOTES}][private node]] and maps`
      expect(b.text(own)).toBe(unshared)
      await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
      let one = b
      if (rebuilt) {
        const workspace = copiedWorkspace(b, roots)
        await b.service.stop()
        one = member({ actor: b.actor, relay: relay.address, text: '', clock: () => Date.now(), roots, workspace })
        members.push(one)
      }
      expect([one.text(own), one.text(NOTES)]).toEqual([unshared, undefined])
      await notesShared(a, one)
      await until('the link takes the node’s name', () => one.text(own) === MENTION)
      expect(one.text(NOTES)).toBe('Notes')
      expect(one.notes).toEqual([])
    },
    60_000,
  )
})
