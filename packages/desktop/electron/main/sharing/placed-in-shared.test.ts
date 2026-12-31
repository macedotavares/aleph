// A node of the owner's own placed in a shared node (docs/plans/network.md, rule 9) shows to whoever joins and has that
// node already, as one shared with them on its own (backlog #2389): a join that left the place out had the member's
// next edit of that list read as taking it away, from the owner's outline too.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { createBlock } from '../services/block-edits.js'
import { createPlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import {
  EMPTY_WORKSPACE,
  MAPS,
  NOTES,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  documentOf,
  heading,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from './test-support.js'

const TIDE = '019b5a10-0000-7000-8000-00000000b011'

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

/** Ana's trip plan with her Notes placed under a row of it, shared, and Bea, whose workspace is `theirs`, joined to it by a link. */
async function pair(theirs = EMPTY_WORKSPACE): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  createPlacement(a.ctx, NOTES, PACK, positionAfterLast(a.db, PACK))
  const b = join('bea', theirs)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  return { a, b }
}

/** The rows under `parent` in a member's index, in order, by their text. */
const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position, p.rowid')
    .pluck()
    .all(parent) as string[]

/** `one` adds "Check the tide" at the end of the list under `parent`, and the other sees it. */
async function tide(one: Member, other: Member, parent: string): Promise<void> {
  createBlock(one.ctx, 'Check the tide', null, parent, positionAfterLast(one.db, parent), { id: TIDE })
  await until('the other sees the tide', () => other.text(TIDE) === 'Check the tide')
  await until('both documents agree', () => documentOf(one, TRIP) === documentOf(other, TRIP))
}

describe('a node of the owner’s own placed in a shared node', () => {
  it('shows to someone who joins and has it already, and stays out of the shared node', async () => {
    const { a, b } = await pair(EMPTY_WORKSPACE + heading(3, 'Notes', NOTES))
    expect(under(b, PACK)).toEqual(under(a, PACK))
    expect(b.db.prepare('SELECT 1 FROM shared_blocks WHERE block_id = ?').get(NOTES)).toBeUndefined()
    await tide(b, a, PACK)
    expect(under(a, PACK)).toContain('Notes')
  })

  it('stays in the owner’s outline when someone without it edits beside it', async () => {
    const { a, b } = await pair()
    expect(under(b, PACK)).not.toContain('Notes')
    await tide(b, a, PACK)
    expect(under(a, PACK)).toContain('Notes')
    expect(b.text(NOTES)).toBeUndefined()
  })
})
