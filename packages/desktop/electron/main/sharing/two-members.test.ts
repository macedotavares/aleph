// Two members, one relay, one process (docs/plans/shared-node.md, step
// 6): Ana shares a node, Bea joins by the link, both type, Bea goes offline
// and types, Ana types, Bea returns, and then everything that holds the node
// agrees: both documents, both windows' copies, both indexes and both
// `shared/` files.
//
// The relay is step 4's, over a real socket on this computer. `Date` is
// pinned, so both indexes stamp their writes with the same minute and the
// two files can be compared whole.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  documentOf as documentOfNode,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
  type TestWindow,
} from './test-support.js'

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
  const made = member({ actor, relay: relay.address, text, clock: () => AT, roots })
  members.push(made)
  return made
}

const documentOf = (one: Member): string => documentOfNode(one, TRIP)
const plain = (window: TestWindow): string => window.plain()

const ROWS = [TRIP, FERRY, PACK, MAPS]
const texts = (one: Member): Array<string | undefined> => ROWS.map((id) => one.text(id))

describe('two members of one shared node', () => {
  it('share, join by link, type both ways, type offline, and every copy agrees', async () => {
    const a = join('ana', TRIP_WORKSPACE)
    const b = join('bea', EMPTY_WORKSPACE)

    // Ana shares the trip plan and makes a link once the relay holds the room.
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)

    // Bea joins by the link: the node lands under the Shared node alone, in no place, with its three rows
    // (docs/plans/network.md, rule 13). She places it on her Home, so her files hold it.
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    expect(texts(b)).toEqual(['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map'])
    const places = () => b.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(TRIP)
    expect(places()).toEqual([SHARED_BLOCK_ID])
    expect(b.sharedFile(TRIP)).toBe('')
    expect(await b.service.joins()).toEqual([])
    b.place(TRIP)
    expect(places()).toEqual([HOME_BLOCK_ID, SHARED_BLOCK_ID].sort())
    await until('both see two members', async () => (await a.service.nodes())[0]?.members.length === 2 && (await b.service.nodes())[0]?.members.length === 2)
    expect((await b.service.nodes())[0]).toMatchObject({ owner: ana.key, role: 'edit', you: bea.key })

    // Both type, each in a window of their own.
    const wa = a.window(TRIP)
    const wb = b.window(TRIP)
    wa.type(FERRY, 0, 'Today: ')
    wb.type(PACK, 13, ' and the tent')
    await until('each index holds the other’s words', () => b.text(FERRY) === 'Today: Book the ferry' && a.text(PACK) === 'Pack the maps and the tent')

    // Ana's caret reaches Bea's window with Ana's name on it, sealed on the way and stored nowhere (D18).
    a.service.presence(TRIP, new Uint8Array([7, 7, 7]))
    await until('Bea’s window hears Ana’s caret', () => b.events.some((event) => event.kind === 'presence'))
    const caret = b.events.find((event) => event.kind === 'presence')
    expect(caret).toMatchObject({ presence: { node: TRIP, person: ana.key, device: anaDesktop.key }, to: [wb.id] })
    expect(caret?.kind === 'presence' ? [...caret.presence.bytes] : []).toEqual([7, 7, 7])
    expect(a.events.filter((event) => event.kind === 'presence')).toEqual([])

    // Bea goes offline and types; Ana types in the same row; Bea returns.
    b.offline()
    wb.type(FERRY, wb.text(FERRY).length, ' at dawn')
    wb.type(MAPS, 0, 'Fold ')
    wa.type(FERRY, 0, 'Ana: ')
    wa.bold(PACK, 0, 4)
    await until('Ana’s index holds her own words', () => a.text(FERRY) === 'Ana: Today: Book the ferry' && a.text(PACK) === '*Pack* the maps and the tent')
    expect(b.text(FERRY)).toBe('Today: Book the ferry at dawn')
    b.online()
    const whole = ['Trip plan', 'Ana: Today: Book the ferry at dawn', '*Pack* the maps and the tent', 'Fold The harbour map']
    await until('both indexes hold every word', () => JSON.stringify(texts(a)) === JSON.stringify(whole) && JSON.stringify(texts(b)) === JSON.stringify(whole))

    // Everything that holds the node agrees.
    await until('both documents agree', () => documentOf(a) === documentOf(b)).catch(() => undefined)
    expect(documentOf(a)).toBe(documentOf(b))
    expect((JSON.parse(documentOf(a)) as { rows: unknown[]; members: unknown[] }).rows).toHaveLength(4)
    expect((JSON.parse(documentOf(a)) as { rows: unknown[]; members: unknown[] }).members).toHaveLength(2)
    await until('both windows agree', () => plain(wa) === plain(wb)).catch(() => undefined)
    expect(plain(wa)).toBe(plain(wb))
    expect(wa.text(FERRY)).toBe('Ana: Today: Book the ferry at dawn')
    expect(texts(a)).toEqual(texts(b))
    expect(a.sharedFile(TRIP)).not.toBe('')
    expect(b.sharedFile(TRIP)).toBe(a.sharedFile(TRIP))
    expect(a.notes).toEqual([])
    expect(b.notes).toEqual([])
  }, 60_000)

  it('a window the owner opened before Bea joined shows her card and her words', async () => {
    const a = join('ana', TRIP_WORKSPACE)
    const b = join('bea', EMPTY_WORKSPACE)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    // Ana's window shows the node from the moment it is shared, as the Share window leaves it on screen.
    const wa = a.window(TRIP)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    // Ana's computer wrote Bea's card into the document when it let her in: her window holds it too.
    await until('Ana’s window holds Bea’s card', () => wa.members().includes(bea.key))
    const wb = b.window(TRIP)
    wb.type(PACK, 13, ' and the tent')
    await until('Ana’s index holds Bea’s words', () => a.text(PACK) === 'Pack the maps and the tent')
    // Her words stand on the card's operation: a window without it would hold them back.
    await until('Ana’s window holds Bea’s words', () => wa.text(PACK) === 'Pack the maps and the tent')
    expect(plain(wa)).toBe(plain(wb))
    expect(a.notes).toEqual([])
    expect(b.notes).toEqual([])
  }, 60_000)

  it('shows a window the words that waited for another record, once that record comes', async () => {
    const a = join('ana', TRIP_WORKSPACE)
    const b = join('bea', EMPTY_WORKSPACE)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    await until('Bea holds the document as Ana does', () => documentOf(a) === documentOf(b)).catch(() => undefined)
    expect(documentOf(b)).toBe(documentOf(a))
    const wb = b.window(TRIP)

    // Ana types in two windows while offline, each window building on the other's words. A record carries one
    // window's operations (D7), and the second window's record leaves first, so its later words reach Bea
    // before the first window's, which they stand on.
    a.offline()
    const first = a.window(TRIP)
    const second = a.window(TRIP)
    second.type(FERRY, 0, 'One. ')
    await a.service.idle()
    first.type(FERRY, 5, 'Two. ')
    await a.service.idle()
    second.type(FERRY, 10, 'Three. ')
    await a.service.idle()
    expect(first.text(FERRY)).toBe('One. Two. Three. Book the ferry')
    a.online()

    await until('Bea’s index holds every word', () => b.text(FERRY) === 'One. Two. Three. Book the ferry')
    await until('Bea’s window holds every word', () => wb.text(FERRY) === 'One. Two. Three. Book the ferry')
    expect(plain(wb)).toBe(plain(first))
    expect(plain(wb)).toBe(plain(second))
    expect(documentOf(a)).toBe(documentOf(b))
    expect(a.notes).toEqual([])
    expect(b.notes).toEqual([])
  }, 60_000)
})
