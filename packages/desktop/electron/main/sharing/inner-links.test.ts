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
import { EMPTY_WORKSPACE, FERRY, MAPS, NOTES, PACK, TRIP, heading, member, removeRoots, testActor, until, type Member } from './test-support.js'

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

function start(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => AT, roots })
  members.push(made)
  return made
}

/** Ana shares the trip plan, Bea joins it by its link and places it on her Home, so her files hold it. */
async function joined(): Promise<{ a: Member; b: Member }> {
  const a = start('ana', WORKSPACE)
  const b = start('bea', EMPTY_WORKSPACE)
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
