// A node shared with someone by their handle (docs/plans/network-1-people.md,
// steps 1a.3 and 1a.4; docs/plans/network.md, rules 13, 22 and 25), over a real
// relay and an instance in the test's process (`test-instance.ts`): naming
// someone, the invitation that waits in their inbox with nothing of the node
// on their computer, and each answer to it. Every person is invented.

import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { present, type NetworkRequest } from '@aleph/shared'
import { ana, anaDesktop, bea, beaDesktop, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { copyIdOf } from './kept-copy-id.js'
import { keptCopyOf } from './test-endings.js'
import { EMPTY_WORKSPACE, FERRY, NOTES, TEST_INSTANCE, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'
import { acceptRequest, readInbox, requestAt, testInstance, type TestInstance } from './test-instance.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let instance: TestInstance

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
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function start(name: 'ana' | 'bea', before?: Member): Member {
  // A computer started again keeps its key store, and its workspace as it left it.
  const actor = before !== undefined ? before.actor : name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const text = name === 'ana' ? TRIP_WORKSPACE : EMPTY_WORKSPACE
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots, instance, ...(before === undefined ? {} : { workspace: before }) })
  // One that starts again takes its own place: its index is closed once.
  if (before !== undefined) members.splice(members.indexOf(before), 1)
  members.push(made)
  void made.service.settle()
  return made
}

/** Ana shares `node` with Bea by her handle, as the Share window does. */
async function shareWithBea(a: Member, node = TRIP): Promise<void> {
  const found = await a.service.network({ do: 'find', typed: '@bea' })
  if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
  expect(await a.service.network({ do: 'share', node, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node })
}

const requestsOf = async (one: Member): Promise<NetworkRequest[]> => (await one.service.state()).requests
const [readAt, accept] = [readInbox, acceptRequest]

/** The accepts the room's log holds, as `one` heard them: who each is for, and the grant it names. */
const acceptsAt = (one: Member, node = TRIP): Array<[string, number]> =>
  (one.service.peek(node)?.state.controls ?? []).flatMap(({ control }) =>
    'accept' in control ? [[control.accept.person, control.accept.grant] as [string, number]] : [],
  )

/** What Ana reads of Bea in the trip plan. */
const beaAtAna = async (a: Member) => (await a.service.nodes()).find(({ node }) => node === TRIP)?.members.find(({ person }) => person === bea.key)

describe('a node shared with a handle', () => {
  it('waits with the other person, outside their workspace, until they accept', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    const request = await requestAt(b)
    expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', role: 'edit' })
    await until('Bea reads who it is from', async () => (await requestsOf(b))[0]?.from.handle === 'ana')
    expect((await requestsOf(b))[0]?.from).toEqual({
      person: ana.key,
      name: 'Ana Lima',
      handle: 'ana',
      domain: TEST_INSTANCE,
      known: false,
      blocked: false,
    })
    // Nothing of it is in Bea's index, her nodes, her folder or her app data: the request is read from the invitation alone.
    expect(b.text(TRIP)).toBeUndefined()
    expect(await b.service.nodes()).toEqual([])
    // The one note in her folder names her instance, for a computer she approves later.
    expect(readdirSync(b.folder, { recursive: true, encoding: 'utf8' }).sort()).toEqual([
      '.aleph',
      join('.aleph', 'inbox-notes'),
      join('.aleph', 'inbox-notes', `${beaLaptop.key}.json`),
      'home.org',
    ])
    expect(existsSync(join(b.indexDir, 'shared', TRIP))).toBe(false)
    // Ana reads that Bea hasn't accepted, and doesn't know Bea has it already.
    expect(await beaAtAna(a)).toMatchObject({ role: 'edit', handle: 'bea', domain: TEST_INSTANCE, waiting: true })

    expect(await accept(b, request)).toEqual({ ok: true, node: TRIP })
    expect(b.text(FERRY)).toBe('Book the ferry')
    expect(await requestsOf(b)).toEqual([])
    expect((await b.service.nodes())[0]).toMatchObject({ node: TRIP, title: 'Trip plan', owner: ana.key, role: 'edit' })
    // Her Aleph deletes the invitation she answered, and Ana's takes it back whole once it reads her accept.
    await until('Bea’s inbox is empty', async () => (await readAt(b)).length === 0 && instance.inbox(bea.key).length === 0)
    await until('Ana reads that Bea has it', async () => (await beaAtAna(a))?.waiting === undefined)
    await until('the invitation holds no place of Ana’s', async () => {
      await a.service.inbox()
      return instance.deleted(bea.key) === 0
    })

    // Each is someone the other shares with from then on, and typing goes both ways.
    expect((await a.service.state()).people).toMatchObject([{ handle: 'bea', known: true }])
    expect((await b.service.state()).people).toMatchObject([{ handle: 'ana', known: true }])
    b.window(TRIP).type(FERRY, 0, 'Today: ')
    await until('Ana’s index holds Bea’s words', () => a.text(FERRY) === 'Today: Book the ferry')
    expect(a.notes).toEqual([])
    expect(b.notes).toEqual([])
  }, 60_000)

  it('reaches someone whose Aleph wasn’t running, and naming them again changes nothing', async () => {
    const a = start('ana')
    await shareWithBea(a)
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: false, reason: 'already-member' })
    await until('Bea’s instance holds the invitation', () => instance.inbox(bea.key).length === 1)
    await a.service.stop()
    const b = start('bea')
    expect((await requestAt(b)).title).toBe('Trip plan')
  }, 60_000)

  it('is still a request when the other person’s Aleph starts again', async () => {
    const [a, first] = [start('ana'), start('bea')]
    await shareWithBea(a)
    await requestAt(first)
    await first.service.stop()
    const again = start('bea', first)
    const request = await requestAt(again)
    expect(again.text(TRIP)).toBeUndefined()
    expect(await beaAtAna(a)).toMatchObject({ waiting: true })
    expect(await accept(again, request)).toMatchObject({ ok: true })
    expect(again.text(FERRY)).toBe('Book the ferry')
  }, 60_000)

  it('keeps the yes in the room’s log, where its owner reads it on a computer that wasn’t running, and it is said once', async () => {
    const first = start('ana')
    await shareWithBea(first)
    const sent = () => first.service.peek(TRIP)?.state
    await until('the relay holds the node, the grant and Bea’s key', () => sent()?.pending.length === 0 && sent()?.seeded === true)
    await until('Bea’s instance holds the invitation', () => instance.inbox(bea.key).length === 1)
    // Ana's Aleph is closed when Bea accepts.
    await first.service.stop()
    const b = start('bea')
    await accept(b, await requestAt(b))
    await until('the relay holds Bea’s accept', () => acceptsAt(b).length === 1 && b.service.peek(TRIP)?.state.pending.length === 0)
    expect(acceptsAt(b)).toEqual([[bea.key, 1]])
    // The word names her grant, and is her own device's: nothing of the owner's signs it.
    expect(
      b.service
        .peek(TRIP)
        ?.roster()
        ?.members.find((one) => one.person === bea.key),
    ).toMatchObject({ seq: 1, accepted: true })

    const a = start('ana', first)
    await until('Ana reads that Bea has it', async () => (await beaAtAna(a))?.waiting === undefined && acceptsAt(a).length === 1)

    // A change of role asks for no new accept, and neither does Bea's Aleph starting again.
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    await until('Bea hears she can only view', async () => (await b.service.nodes())[0]?.role === 'view')
    await b.service.stop()
    const again = start('bea', b)
    await until('Bea’s Aleph holds the whole log again', () => again.service.peek(TRIP)?.caughtUp === true)
    await again.service.idle()
    await again.service.peek(TRIP)?.sending
    expect([acceptsAt(a), acceptsAt(again), again.service.peek(TRIP)?.state.pending]).toEqual([[[bea.key, 1]], [[bea.key, 1]], []])
    expect(await beaAtAna(a)).toMatchObject({ role: 'view' })
    expect((await beaAtAna(a))?.waiting).toBeUndefined()
    expect([a.notes, again.notes]).toEqual([[], []])
  }, 60_000)

  it('goes from their inbox when they decline, and its owner is told nothing', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    const request = await requestAt(b)
    // While it waits for her answer, and once she said no, her Aleph signs nothing: the room's log holds no word of hers.
    expect(acceptsAt(a)).toEqual([])
    expect(await b.service.network({ do: 'decline', room: request.room, from: ana.key })).toEqual({ ok: true })
    expect(await requestsOf(b)).toEqual([])
    expect(existsSync(join(b.indexDir, 'shared', TRIP))).toBe(false)
    // Her instance holds the invitation no more, and keeps its address for Ana, who is answered as before.
    await until('the invitation is deleted', async () => (await readAt(b)).length === 0 && instance.inbox(bea.key).length === 0)
    expect(instance.deleted(bea.key)).toBe(1)
    await a.service.inbox()
    expect(await beaAtAna(a)).toMatchObject({ waiting: true })
    expect(acceptsAt(a)).toEqual([])
    expect(instance.deleted(bea.key)).toBe(1)
    // It stays declined at the next start.
    await b.service.stop()
    const again = start('bea', b)
    await shareWithBea(a, NOTES)
    expect((await requestAt(again)).node).toBe(NOTES)
    expect(await requestsOf(again)).toHaveLength(1)
  }, 60_000)

  it('a node declined opens by a link its owner sends later', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    await b.service.network({ do: 'decline', room: (await requestAt(b)).room, from: ana.key })
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(FERRY) === 'Book the ferry')
    expect(await requestsOf(b)).toEqual([])
    await until('Ana reads that Bea has it', async () => (await beaAtAna(a))?.waiting === undefined)
    // The address her decline kept goes once Ana's Aleph reads the accept.
    await until('the invitation holds no place of Ana’s', async () => {
      await a.service.inbox()
      return instance.deleted(bea.key) === 0
    })
  }, 60_000)

  it('stays hidden with everything else of a person blocked, held back and out of the inbox, and shows once they are unblocked', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    const request = await requestAt(b)
    expect(await b.service.network({ do: 'block', room: request.room, from: ana.key })).toEqual({ ok: true })
    const state = await b.service.state()
    expect(state.requests).toEqual([])
    expect(state.people).toMatchObject([{ person: ana.key, name: 'Ana Lima', blocked: true, known: false }])
    // Her Aleph deleted the invitation, which keeps its address for Ana's instance to answer her as before.
    await until('the invitation left the inbox', async () => (await readAt(b)).length === 0 && instance.deleted(bea.key) === 1)
    // What Ana shares meanwhile reaches the inbox, shows nowhere, and is deleted at the next read.
    await shareWithBea(a, NOTES)
    await until('the second invitation left the inbox', async () => (await readAt(b)).length === 0 && instance.deleted(bea.key) === 2)
    expect(instance.inbox(bea.key)).toEqual([])
    // The block holds at a start, where the people met are read from their file, and so does what was held back.
    await b.service.stop()
    const again = start('bea', b)
    expect(await readAt(again)).toEqual([])
    expect(await again.service.network({ do: 'unblock', person: ana.key })).toEqual({ ok: true })
    await until('both show', async () => (await readAt(again)).length === 2)
    // Someone unblocked is not someone Bea shares with: what they shared is a request again.
    expect((await requestsOf(again)).map(({ from }) => from.known)).toEqual([false, false])
  }, 60_000)

  it('gives each the other’s name, where the instance has no card to give', async () => {
    instance = testInstance([
      { handle: 'ana', person: ana, device: anaDesktop, name: null },
      { handle: 'bea', person: bea, device: beaLaptop, name: null },
    ])
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    const request = await requestAt(b)
    // Ana's name is on the card in her invitation; Bea's handle is all Ana has of her.
    expect(request.from.name).toBe('Ana Lima')
    const names = (one: Member) => [...(one.service.peek(TRIP)?.document.members().values() ?? [])].map(({ profile }) => profile.name).sort()
    expect(names(a)).toEqual(['Ana Lima'])
    await accept(b, request)
    await until('Ana’s copy holds Bea’s card', () => names(a).length === 2)
    expect(names(a)).toEqual(['Ana Lima', 'Bea Sousa'])
    expect(names(b)).toEqual(names(a))
  }, 60_000)

  it('from someone already accepted is marked as from a person known', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    await shareWithBea(a, NOTES)
    const second = await requestAt(b)
    expect(second).toMatchObject({ node: NOTES, from: { known: true } })
    expect(b.text(NOTES)).toBeUndefined()
  }, 60_000)

  it('is only read by someone its owner gave a view of it, until they may edit it again', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    const roleAtBea = async () => (await b.service.nodes())[0]?.role
    const open = b.window(TRIP)

    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    // Ana reads it at once, before the relay has it.
    expect(await beaAtAna(a)).toMatchObject({ role: 'view' })
    await until('Bea hears she can only view', async () => (await roleAtBea()) === 'view')
    // What her open window sends is refused, and she reads what Ana writes all the same.
    open.type(FERRY, 0, 'Today: ')
    expect(b.text(FERRY)).toBe('Book the ferry')
    a.window(TRIP).type(FERRY, 'Book the ferry'.length, ' at noon')
    await until('Bea reads Ana’s words', () => b.text(FERRY) === 'Book the ferry at noon')
    expect(a.text(FERRY)).toBe('Book the ferry at noon')

    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    await until('Bea hears she can edit', async () => (await roleAtBea()) === 'edit')
    b.window(TRIP).type(FERRY, 0, 'Now: ')
    await until('Ana reads Bea’s words', () => a.text(FERRY) === 'Now: Book the ferry at noon')
    expect([a.notes, b.notes]).toEqual([[], ['[sharing] update: refused']])
  }, 60_000)

  it('is shared to view alone from the start, and the request says so', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await a.service.network({ do: 'find', typed: '@bea' })
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    const request = await requestAt(b)
    expect(request.role).toBe('view')
    await accept(b, request)
    expect((await b.service.nodes())[0]).toMatchObject({ node: TRIP, role: 'view' })
    expect(b.text(FERRY)).toBe('Book the ferry')
  }, 60_000)

  it('gives what its owner said last, when they changed their mind within the second', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    // The clock stands still here, so every statement carries one time: the number the node's key gives each is what orders them.
    for (const role of ['view', 'edit', 'view', 'edit'] as const) await a.service.network({ do: 'role', node: TRIP, person: bea.key, role })
    const state = () => a.service.peek(TRIP)?.state
    await until('the relay has them all', () => state()?.pending.length === 0)
    await until('Bea hears the last of them', async () => (await b.service.nodes())[0]?.role === 'edit' && b.service.peek(TRIP)?.roster()?.seq === 5)
    expect(await beaAtAna(a)).toMatchObject({ role: 'edit' })
    const aboutBea = (state()?.controls ?? []).flatMap(({ control }) => ('subject' in control && control.subject === bea.key ? [control] : []))
    expect(aboutBea.map((control) => ('seq' in control ? control.seq : null))).toEqual([1, 2, 3, 4, 5])
    expect(new Set(aboutBea.map((control) => control.issued_at)).size).toBe(1)
    // Said again as it stands, it is no statement at all.
    const before = state()?.controls.length
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    expect([state()?.controls.length, state()?.pending.length]).toEqual([before, 0])
  }, 60_000)

  it('changes what people may do for its owner alone, and never for the owner', async () => {
    const [a, b] = [start('ana'), start('bea')]
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: false, reason: 'not-found' })
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    const refusals = [
      await b.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'edit' }),
      await a.service.network({ do: 'role', node: TRIP, person: ana.key, role: 'view' }),
      await a.service.network({ do: 'role', node: TRIP, person: 'ca'.repeat(32), role: 'view' }),
    ]
    expect(refusals.map((answer) => !answer.ok && answer.reason)).toEqual(['not-owner', 'not-owner', 'not-found'])
  }, 60_000)

  it('is shared by the same step when it wasn’t yet, and not at all with oneself or by someone who doesn’t own it', async () => {
    const [a, b] = [start('ana'), start('bea')]
    expect(await a.service.network({ do: 'share', node: TRIP, person: ana.key, role: 'edit' })).toEqual({ ok: false, reason: 'yourself' })
    expect(await a.service.nodes()).toEqual([])
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    expect(await b.service.network({ do: 'share', node: TRIP, person: 'ca'.repeat(32), role: 'edit' })).toEqual({ ok: false, reason: 'not-owner' })
    expect(await b.service.network({ do: 'accept', room: 'ab'.repeat(32), from: ana.key })).toEqual({ ok: false, reason: 'not-found' })
  }, 60_000)
})

// Case 8 of docs/plans/accepted-stay.md: a room's log with no accept of Bea's, as a relay from before the accept holds
// one. The first computer of hers that holds the stay the log names signs it, and one that finds a later grant in the
// log, which she never said yes to, signs nothing.
describe('a room whose log holds no accept of Bea’s', () => {
  /** The grants Bea's accepts in the room's log name, as the relay stores them. */
  const acceptsInLog = (room: string): number[] =>
    relay.store
      .controls(room, 0)
      .map((held) => JSON.parse(new TextDecoder().decode(held.document)) as { accept?: { person: string; grant: number } })
      .flatMap(({ accept }) => (accept?.person === bea.key ? [accept.grant] : []))

  /** A desktop of Bea's with the folder's files and no document of the trip plan, holding it in the room and stay of `held`. */
  function desktopHolding(held: SharedRoom): Member {
    const actor = testActor(bea, beaDesktop, 'Bea Sousa', { holdsPersonKey: false })
    const d = member({ actor, relay: relay.address, text: TRIP_WORKSPACE, clock: () => Date.now(), roots, instance })
    members.push(d)
    asSharing(d.db, () => moveHomeToShared(d.ctx, TRIP, held))
    return d
  }

  it('gets one from a computer of hers that holds the stay, and none from one that finds itself granted again', async () => {
    const a = start('ana')
    // Bea's laptop never hears the relay say the log is whole, so it never judges its place, and never signs.
    const b = member({
      actor: testActor(bea, beaLaptop, 'Bea Sousa'),
      relay: relay.address,
      text: EMPTY_WORKSPACE,
      clock: () => Date.now(),
      roots,
      instance,
      hears: (message) => ((message as { type?: string }).type === 'caught-up' ? [] : [message]),
    })
    members.push(b)
    void b.service.settle()
    await shareWithBea(a)
    expect(await accept(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    const held = present(sharedRoomOf(b.db, TRIP))
    b.offline()
    expect(acceptsInLog(held.room)).toEqual([])
    const d = desktopHolding(held)
    await d.service.settle()
    await until('the desktop that holds her stay signed her accept', () => acceptsInLog(held.room).length === 1)
    expect(acceptsInLog(held.room)).toEqual([held.stay])
    await until('Ana reads that Bea has it', async () => (await beaAtAna(a))?.waiting === undefined)
    d.offline()
    // Ana takes her out and names her again, and a computer of hers that still holds the first stay finds the room.
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await shareWithBea(a)
    await until('Ana reads that Bea hasn’t accepted yet', async () => (await beaAtAna(a))?.waiting !== undefined)
    // The relay holds the new grant, so it lets that computer in: a refusal would hand it the removal instead.
    await until('the relay holds the new grant', () => a.service.peek(TRIP)?.state.pending.length === 0)
    const e = desktopHolding(held)
    await e.service.settle()
    await until('that computer ended the stay it held', async () => {
      await e.service.settle()
      return e.service.peek(TRIP) === null && keptCopyOf(e) === copyIdOf(held.room, held.stay, TRIP)
    })
    expect(acceptsInLog(held.room)).toEqual([held.stay])
    expect((await beaAtAna(a))?.waiting).toBeDefined()
  }, 60_000)
})
