// A link inside a shared node to another of its rows, as a member who joins
// reads it (backlog #2459): the join writes the node's rows in order, so a row
// whose text links to a row under it is written before that row is in the
// index. It reads that row's name all the same, in her index and her files,
// and follows its renames; a link to a row before it reads right too, and a
// link to a node the owner keeps private still reads "private node".

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID, PRIVATE_NODE_LABEL, ROOT_BLOCK_ID } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { createBlock } from '../services/block-edits.js'
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { PROJECTION_WAIT_MS } from './projection.js'
import type { Wait } from './relay-client.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, NOTES, PACK, TRIP, heading, member, quickWait, removeRoots, testActor, until, type Member } from './test-support.js'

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

const CHECK = '019b5a10-0000-7000-8000-00000000b021'
const TABLE = '019b5a10-0000-7000-8000-00000000b022'
const check = (label: string): string => `Check ${link(TABLE, label)}`

const link = (id: string, label: string): string => `[[id:${id}][${label}]]`

/** What Pack reads: a link to The harbour map, the row under it, which a join writes after it, and to Trip plan, which it writes before. */
const pack = (label: string): string => `Pack ${link(MAPS, label)} for the ${link(TRIP, 'Trip plan')}`
/** What Book the ferry reads: a link to Notes, a row Ana keeps out of the node. */
const ferry = (label: string): string => `Book the ferry, see ${link(NOTES, label)}`

/** Ana's trip plan, each of its rows holding a link. */
const WORKSPACE =
  heading(1, 'Root', ROOT_BLOCK_ID) +
  heading(2, 'Home', HOME_BLOCK_ID) +
  heading(3, 'Trip plan', TRIP) +
  heading(4, ferry('Notes'), FERRY) +
  heading(4, pack('The harbour map'), PACK) +
  heading(5, 'The harbour map', MAPS) +
  heading(3, 'Notes', NOTES)

function start(name: 'ana' | 'bea', text: string, wait?: Wait): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => AT, roots, ...(wait === undefined ? {} : { wait }) })
  members.push(made)
  return made
}

/** Ana shares the trip plan, Bea joins it by its link and places it on her Home, so her files hold it. */
async function joined(beaWait?: Wait): Promise<{ a: Member; b: Member }> {
  const a = start('ana', WORKSPACE)
  const b = start('bea', EMPTY_WORKSPACE, beaWait)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  b.place(TRIP)
  return { a, b }
}

describe('a link inside a shared node to another of its rows, for a member who joins (#2459)', () => {
  it('reads the name of a row the join writes after it, in her index, her files and her window’s copy', async () => {
    const { b } = await joined()
    // At once: the join's own write gives the name, with no later pass to wait for.
    expect(b.text(PACK)).toBe(pack('The harbour map'))
    expect(b.sharedFile(TRIP)).toContain(`* ${pack('The harbour map')}\n`)
    // The window's copy holds the mention as the row's id alone, as the owner's does: the label is read from her index.
    const wb = b.window(TRIP)
    expect(wb.text(PACK)).toBe(`Pack \uFFFC for the \uFFFC`)
    expect(JSON.stringify(wb.doc.toJSON())).toContain(MAPS)
    expect(b.notes).toEqual([])
  }, 60_000)

  it('follows the row’s rename', async () => {
    const { a, b } = await joined()
    const wa = a.window(TRIP)
    // Ana renames The harbour map to The big map.
    wa.erase(MAPS, 4, 'harbour'.length)
    wa.type(MAPS, 4, 'big')
    await until('Bea’s index holds the new name', () => b.text(MAPS) === 'The big map')
    await until('Bea’s link follows it', () => b.text(PACK) === pack('The big map'))
    expect(b.sharedFile(TRIP)).toContain(`* ${pack('The big map')}\n`)
  }, 60_000)

  it('reads the name of a row the join writes before it', async () => {
    const { b } = await joined()
    expect(b.text(PACK)).toContain(`for the ${link(TRIP, 'Trip plan')}`)
    expect(b.sharedFile(TRIP)).toContain(`for the ${link(TRIP, 'Trip plan')}\n`)
  }, 60_000)

  it('reads “private node” for a node Ana keeps out of it', async () => {
    const { b } = await joined()
    expect(b.text(NOTES)).toBeUndefined()
    expect(b.text(FERRY)).toBe(ferry(PRIVATE_NODE_LABEL))
    expect(b.sharedFile(TRIP)).toContain(`* ${ferry(PRIVATE_NODE_LABEL)}\n`)
  }, 60_000)
})

/**
 * Bea's timer, which never ends the projection's wait: a text the document changed is never written into her index
 * by the projection's pass, which would mend a wrong label a moment later. What her index holds is what the take that
 * made the rows wrote.
 */
const noPass: Wait = (ms, then) => (ms === PROJECTION_WAIT_MS ? () => undefined : quickWait(ms, then))

const placeOf = (one: Member, block: string): string => one.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(block) as string

describe('a link to a row that reaches a member in the same update, after she joined (#2459)', () => {
  it('reads the name of a row under it from the take that makes them, in her index, her file and the text recorded as written', async () => {
    const { a, b } = await joined(noPass)
    // In one edit of Ana's: Check, linking to The tide table, with The tide table under it.
    createBlock(a.ctx, 'The tide table', null, TRIP, positionAfterLast(a.db, TRIP), { id: TABLE })
    createBlock(a.ctx, check('The tide table'), null, TRIP, positionAfterLast(a.db, TRIP), { id: CHECK })
    movePlacement(a.ctx, placeOf(a, TABLE), CHECK, positionAfterLast(a.db, CHECK))
    await until('Bea’s index holds both rows', () => b.text(TABLE) === 'The tide table' && b.text(CHECK) !== undefined)
    expect(b.text(CHECK)).toBe(check('The tide table'))
    expect(b.sharedFile(TRIP)).toContain(`* ${check('The tide table')}\n`)
    expect(b.service.peek(TRIP)?.document.written(CHECK)?.text).toBe(check('The tide table'))
    expect(b.notes).toEqual([])
  }, 60_000)

  it('reads the name of a row written before it in the same update', async () => {
    const { a, b } = await joined(noPass)
    createBlock(a.ctx, 'The tide table', null, TRIP, positionAfterLast(a.db, TRIP), { id: TABLE })
    createBlock(a.ctx, check('The tide table'), null, TRIP, positionAfterLast(a.db, TRIP), { id: CHECK })
    await until('Bea’s index holds both rows', () => b.text(TABLE) === 'The tide table' && b.text(CHECK) !== undefined)
    expect(b.text(CHECK)).toBe(check('The tide table'))
    expect(b.sharedFile(TRIP)).toContain(`* ${check('The tide table')}\n`)
  }, 60_000)
})
