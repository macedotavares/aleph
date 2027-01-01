// A delete of one of the two places a row has in a shared node takes that place alone (backlog #2415). The row gets its
// two places as people give it them: Bea trashes and restores it offline while Ana moves it.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { movePlacement } from '../services/placement-edits.js'
import { deleteRendering } from '../services/delete-rendering.js'
import { positionAfterLast } from '../services/positions.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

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
  const actor = {
    ana: () => testActor(ana, anaDesktop, 'Ana Lima'),
    bea: () => testActor(bea, beaLaptop, 'Bea Sousa'),
  }[name]()
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

/** Ana with the trip plan shared, and Bea joined to it by a link, both holding the same document. */
async function pair(placed = true): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  // It lands in Network alone (docs/plans/network.md, rule 13): Bea places it in her outline, so her files hold it.
  if (placed) b.place(TRIP)
  await until('both see two members', async () => (await a.service.nodes())[0]?.members.length === 2 && (await b.service.nodes())[0]?.members.length === 2)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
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
const placeUnder = (one: Member, block: string, parent: string): string =>
  one.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string

const agree = (a: Member, b: Member): Promise<void> => until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))

/** "The harbour map" under the ferry, where Ana moved it, and under the maps, where Bea's undo put it back. */
async function twice(placed = true): Promise<{ a: Member; b: Member }> {
  const { a, b } = await pair(placed)
  b.offline()
  trashBlock(b.ctx, MAPS)
  await until('the delete is in Bea’s document', () => b.service.peek(TRIP)?.document.has(MAPS) === false)
  restoreBlock(b.ctx, MAPS)
  await until('the undo is in Bea’s document', () => b.service.peek(TRIP)?.document.has(MAPS) === true)
  movePlacement(a.ctx, placeUnder(a, MAPS, PACK), FERRY, positionAfterLast(a.db, FERRY))
  await until('the move is in Ana’s document', () => documentOf(a, TRIP).includes('"from"'))
  b.online()
  for (const one of [a, b])
    for (const parent of [FERRY, PACK]) await until('the row stands in both lists', () => under(one, parent).includes('The harbour map'))
  await agree(a, b)
  return { a, b }
}

describe('a row that stands twice in a shared node', () => {
  for (const placed of [true, false])
    it(`keeps its other place when one is deleted by someone who ${placed ? 'placed' : 'hasn’t placed'} the node`, async () => {
      const { a, b } = await twice(placed)
      expect(deleteRendering(b.ctx, placeUnder(b, MAPS, FERRY)).kind).toBe('detached')
      await until('the row left the ferry for Ana', () => under(a, FERRY).length === 0)
      expect(under(a, PACK)).toEqual(['The harbour map'])
      // The place left is its last: a delete there takes the row to the Trash, for both.
      expect(deleteRendering(b.ctx, placeUnder(b, MAPS, PACK)).kind).toBe('trashed')
      await until('the row left the node for Ana', () => under(a, PACK).length === 0)
    }, 60_000)
})
