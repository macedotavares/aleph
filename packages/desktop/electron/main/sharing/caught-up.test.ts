// A member's Aleph judges its person's place in a room only after the relay
// said `caught-up` (docs/formats/shared-node.md, The line to a relay;
// docs/plans/network-1-people.md, What it taught, item 1). A follow replays
// the room's log in the order it was stored, so someone removed and named
// again meets the removal first: read a document at a time, their computer
// would act on a removal that no longer holds.
//
// One relay over a real socket, Ana's computer and Bea's each a service of its
// own in this process. Taking someone out isn't built on the desktop yet, so
// the removal is put as the owner's computer would put one. Every name is
// invented.

import { makeMemberAccept, makeMemberGrant, makeMemberRemoval, nextSeq } from '@aleph/identity'
import type { RoomControl } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaDesktop, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, nextId, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { sharedRoomOf } from '../db/shared-rows.js'
import type { LiveNode } from './node.js'
import { acceptRequest, requestAt, testInstance } from './test-instance.js'
import { EMPTY_WORKSPACE, FERRY, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
const members: Member[] = []
let instance: ReturnType<typeof testInstance>

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
  ])
})

afterEach(async () => {
  for (const one of members.splice(0)) await one.close()
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function start(name: 'ana' | 'bea'): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text: name === 'ana' ? TRIP_WORKSPACE : EMPTY_WORKSPACE, clock: () => Date.now(), roots, instance })
  members.push(made)
  void made.service.settle()
  return made
}

/** Ana's trip plan shared with Bea, who accepted it and can edit: each one's node, once Bea's computer holds the whole log. */
async function shared(): Promise<{ a: Member; b: Member; atAna: LiveNode; atBea: LiveNode }> {
  const [a, b] = [start('ana'), start('bea')]
  await a.service.network({ do: 'find', typed: '@bea' })
  expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
  await acceptRequest(b, await requestAt(b))
  await until('Bea has the node, and its log whole', () => b.service.peek(TRIP)?.caughtUp === true && b.text(FERRY) === 'Book the ferry')
  const [atAna, atBea] = [a.service.peek(TRIP), b.service.peek(TRIP)]
  if (atAna === null || atBea === null) throw new Error('the node is not open on both computers')
  // The log stands still once Ana's computer wrapped the content key for Bea's laptop, Bea's said she took the node, and both heard it all.
  const holds = (node: LiveNode, is: (control: RoomControl) => boolean): boolean => node.state.controls.some(({ control }) => is(control))
  const settled = (node: LiveNode): boolean =>
    node.state.pending.length === 0 &&
    holds(node, (control) => 'wrap' in control && control.wrap.to === beaLaptop.key) &&
    holds(node, (control) => 'accept' in control)
  await until('the room’s log stands still', () => settled(atAna) && settled(atBea) && atAna.state.heard.control === atBea.state.heard.control)
  return { a, b, atAna, atBea }
}

/** What `node` reads after each control document and each `caught-up` its relay sends from here on: this person's role, and whether the log counts as whole. */
function watched(node: LiveNode): string[] {
  const seen: string[] = []
  const hear = node.hear.bind(node)
  node.hear = (event) => {
    hear(event)
    // The node's line has taken the event once everything queued up to here has run.
    if (event.type === 'control' || event.type === 'caught-up')
      void node.idle().then(() => seen.push(`${event.type}: ${node.state.role}, ${node.caughtUp ? 'whole' : 'part'}`))
  }
  return seen
}

/** Puts `controls` in the room as `device`'s computer does, Ana's unless told, on a line of its own. */
async function putAsOwner(room: string, controls: RoomControl[], device = anaDesktop): Promise<void> {
  const owner = await connect(relay, device)
  for (const control of controls) expect(await owner.ask({ type: 'put-control', id: nextId(), room, control })).toMatchObject({ type: 'ack' })
  owner.close()
}

describe('a room’s log, read whole before a member’s place is judged', () => {
  // Named again, she accepted on her desktop (docs/plans/accepted-stay.md, R2): the laptop moves to that stay and carries on.
  it('leaves someone removed and named again while they were away where they are: the removal is never acted on', async () => {
    const { a, b, atAna, atBea } = await shared()
    const seed = atAna.keys.node
    if (seed === null) throw new Error('Ana’s desktop holds no key of the node')
    b.offline()
    const seq = nextSeq(atAna.roster(), [])
    await putAsOwner(atAna.room, [
      makeMemberRemoval(seed, { person: bea.key, seq, at: AT + 60_000 }),
      makeMemberGrant(seed, { person: bea.key, role: 'edit', seq: seq + 1, at: AT + 120_000 }),
    ])
    await until('Ana’s computer heard both', () => atAna.roster()?.seq === seq + 1)
    await putAsOwner(atAna.room, [makeMemberAccept({ room: atAna.room, grant: seq + 1, at: AT + 180_000 }, beaDesktop.seed, beaDesktop.proof)], beaDesktop)

    const seen = watched(atBea)
    b.online()
    await until('Bea’s computer holds the whole log again', () => seen.some((line) => line.startsWith('caught-up')))
    // Read at the removal alone, the roster has no Bea, and her role would have fallen to view.
    expect(seen).toEqual(['control: edit, part', 'control: edit, part', 'control: edit, part', 'caught-up: edit, whole'])
    expect(atBea.roster()?.members.find((one) => one.person === bea.key)).toMatchObject({ role: 'edit', seq: seq + 1 })
    expect(b.service.peek(TRIP)).toBe(atBea)
    expect(sharedRoomOf(b.db, TRIP)?.stay).toBe(seq + 1)

    b.window(TRIP).type(FERRY, 0, 'Now: ')
    await until('Ana reads what Bea writes', () => a.text(FERRY) === 'Now: Book the ferry')
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 60_000)

  it('is told that the log is whole when there was nothing to replay, and sends what was typed offline only then', async () => {
    const { a, b, atBea } = await shared()
    b.offline()
    b.window(TRIP).type(FERRY, 0, 'Offline: ')
    const seen = watched(atBea)
    b.online()
    await until('Ana reads what Bea typed offline', () => a.text(FERRY) === 'Offline: Book the ferry')
    expect(seen).toEqual(['caught-up: edit, whole'])
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 60_000)

  it('counts a `caught-up` for the line it was said on, and for no line that came after', async () => {
    const { b, atBea } = await shared()
    const nowhere = { n: 0, mark: null }
    b.offline()
    // Said on the line that dropped, and still waiting its turn when the next line comes up.
    atBea.hear({ type: 'caught-up', room: atBea.room, control: nowhere, record: nowhere })
    atBea.lineUp()
    await atBea.idle()
    expect(atBea.caughtUp).toBe(false)
    expect(atBea.writing()).toBeNull()
    atBea.hear({ type: 'caught-up', room: atBea.room, control: nowhere, record: nowhere })
    await atBea.idle()
    expect(atBea.caughtUp).toBe(true)
    expect(atBea.writing()).not.toBeNull()
  }, 60_000)
})
