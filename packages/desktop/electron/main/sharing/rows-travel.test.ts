// Rows made, moved and taken away in a shared node travel (docs/plans/shared-node.md, SN2 step 2): Ana shares a trip
// plan and Bea joins, then each of them adds a row, moves one and sends one to the Trash, online and offline, they
// move one row to two places at once, and they put two rows under each other at once. After each, both documents,
// both indexes and both `shared/` files agree, and the rows of the node are the ones the whole fill of `shared_blocks`
// would name.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { createBlock } from '../services/block-edits.js'
import { getOrCreateToday } from '../services/calendar-dates.js'
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast, positionBeforeFirst } from '../services/positions.js'
import { takeAwayMade } from '../services/take-away.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  NOTES,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  documentOf,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from './test-support.js'

const TIDE = '019b5a10-0000-7000-8000-00000000b011'
const TENT = '019b5a10-0000-7000-8000-00000000b012'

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

/** Ana with the trip plan shared, and Bea joined to it by a link, both holding the same document. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  // It lands in Network alone (docs/plans/network.md, rule 13): Bea places it in her outline, so her files hold it.
  b.place(TRIP)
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

const placeOf = (one: Member, block: string): string => one.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(block) as string
const inTrash = (one: Member, block: string): boolean => one.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(block) !== undefined
const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]

/** Everything that holds the node agrees, once quiet: the documents, the lists, the files, and `shared_blocks` as the whole fill names it. */
async function agree(a: Member, b: Member): Promise<void> {
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP)).catch(() => undefined)
  expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))
  await until('both files agree', () => a.sharedFile(TRIP) === b.sharedFile(TRIP)).catch(() => undefined)
  expect(b.sharedFile(TRIP)).toBe(a.sharedFile(TRIP))
  expect(sharedRows(b)).toEqual(sharedRows(a))
  for (const one of [a, b]) expect(fillSharedBlocks(one.db)).toEqual({ joined: [], left: [] })
  expect(a.notes).toEqual([])
  expect(b.notes).toEqual([])
}

describe('rows made, moved and taken away in a shared node', () => {
  it('a row the owner adds reaches the member, and one the member adds reaches the owner', async () => {
    const { a, b } = await pair()
    createBlock(a.ctx, 'Check the tide', null, TRIP, positionAfterLast(a.db, TRIP), { id: TIDE })
    await until('Bea’s index holds Ana’s row', () => b.text(TIDE) === 'Check the tide')
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Check the tide'])
    expect(b.sharedFile(TRIP)).toContain('Check the tide')

    createBlock(b.ctx, 'Air the tent', null, PACK, positionBeforeFirst(b.db, PACK), { id: TENT })
    await until('Ana’s index holds Bea’s row', () => a.text(TENT) === 'Air the tent')
    expect(under(a, PACK)).toEqual(['Air the tent', 'The harbour map'])
    await agree(a, b)
    expect(sharedRows(a)).toEqual([TRIP, FERRY, PACK, MAPS, TIDE, TENT].sort())

    // The new row's text is the node's from then on: a change of it on either side reaches the other.
    const wb = b.window(TRIP)
    wb.type(TIDE, 0, 'Bea: ')
    await until('Ana’s index holds Bea’s words in Ana’s row', () => a.text(TIDE) === 'Bea: Check the tide')
    await agree(a, b)
  }, 60_000)

  // The undo of an Enter, and an empty row's Backspace, take a row away outright: no Trash holds it after.
  it('a row Ana made and took away outright leaves the node for both, and its record goes', async () => {
    const { a, b } = await pair()
    const wa = a.window(TRIP)
    wa.make(TIDE, '', AT)
    createBlock(a.ctx, '', null, TRIP, positionAfterLast(a.db, TRIP), { id: TIDE })
    await until('Bea’s index holds Ana’s row', () => b.text(TIDE) === '')
    expect(takeAwayMade(a.ctx, TIDE)).toBe('taken')
    await until('Bea’s index holds the plan without it', () => under(b, TRIP).length === 2)
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    for (const one of [a, b]) expect(one.service.peek(TRIP)?.document.has(TIDE)).toBe(false)
    await agree(a, b)
  }, 60_000)

  // SN2 step 4: the window's copy writes the record of a row Enter makes before the edit reaches the index.
  it('a row whose record Ana’s window wrote first reaches Bea once, with the words typed in it before its place was written', async () => {
    const { a, b } = await pair()
    const wa = a.window(TRIP)
    wa.make(TIDE, 'Check the tide', AT)
    createBlock(a.ctx, 'Check the tide', null, TRIP, positionAfterLast(a.db, TRIP), { id: TIDE })
    // Typed in its editor, bound as it mounted, before the translator's pass.
    wa.type(TIDE, 'Check the tide'.length, ' at six')
    await until('Bea’s index holds Ana’s row with its words', () => b.text(TIDE) === 'Check the tide at six')
    await until('Ana’s index holds them', () => a.text(TIDE) === 'Check the tide at six')
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Check the tide at six'])
    const document = a.service.peek(TRIP)?.document
    expect(document?.children(TRIP).filter((entry) => entry.b === TIDE)).toHaveLength(1)
    expect(document?.facts(TIDE)).toMatchObject({ created: Math.floor(AT / 60_000) * 60_000 })
    await agree(a, b)
    expect(sharedRows(b)).toEqual([TRIP, FERRY, PACK, MAPS, TIDE].sort())
  }, 60_000)

  // D45: the window asks who besides Ana changed a step's rows since the step, before its undo runs.
  it('names Bea, and Bea alone, as the one who changed a row of Ana’s step since it was made', async () => {
    const { a, b } = await pair()
    const wa = a.window(TRIP)
    const point = wa.doc.oplogVersion().encode()
    wa.make(TIDE, 'Check the tide', AT)
    createBlock(a.ctx, 'Check the tide', null, TRIP, positionAfterLast(a.db, TRIP), { id: TIDE })
    wa.type(TIDE, 'Check the tide'.length, ' at six')
    await until('Bea holds Ana’s row', () => b.text(TIDE) === 'Check the tide at six')
    await a.service.idle()
    // Ana's own window and her index's writes are hers.
    expect(await a.service.later(TRIP, point, [TIDE, TRIP])).toEqual([])
    // Bea types in the row.
    b.window(TRIP).type(TIDE, 0, 'Now ')
    await until('Ana’s index holds Bea’s words', () => a.text(TIDE) === 'Now Check the tide at six')
    expect(await a.service.later(TRIP, point, [TIDE])).toEqual([b.actor.person])
    expect(await a.service.later(TRIP, point, [FERRY])).toEqual([])
    // From a point after Bea's words, nobody.
    expect(await a.service.later(TRIP, a.window(TRIP).doc.oplogVersion().encode(), [TIDE])).toEqual([])
    // A node this computer holds no document of, and bytes that are no version, say nobody.
    expect(await a.service.later(PACK, point, [TIDE])).toEqual([])
    expect(await a.service.later(TRIP, new Uint8Array([9, 9]), [TIDE])).toEqual([])
  }, 60_000)

  it('a row the owner moves, and one the member moves, stand in the same place for both', async () => {
    const { a, b } = await pair()
    // Ana puts the harbour map under the ferry; Bea puts the ferry after the maps.
    movePlacement(a.ctx, placeOf(a, MAPS), FERRY, positionAfterLast(a.db, FERRY))
    await until('Bea’s index holds the map under the ferry', () => under(b, FERRY).length === 1)
    expect(under(b, FERRY)).toEqual(['The harbour map'])
    expect(under(b, PACK)).toEqual([])
    const kept = placeOf(b, MAPS)
    movePlacement(b.ctx, placeOf(b, FERRY), TRIP, positionAfterLast(b.db, TRIP))
    await until('Ana’s index holds the ferry last', () => under(a, TRIP).at(-1) === 'Book the ferry')
    expect(under(a, TRIP)).toEqual(['Pack the maps', 'Book the ferry'])
    expect(under(a, FERRY)).toEqual(['The harbour map'])
    // A row moved keeps its place's id in the index that took the move.
    expect(placeOf(b, MAPS)).toBe(kept)
    await agree(a, b)
  }, 60_000)

  it('a row sent to the Trash leaves the node for everyone, and comes back for everyone when it is restored', async () => {
    const { a, b } = await pair()
    trashBlock(a.ctx, PACK)
    await until('Bea’s index holds the row in her Trash', () => inTrash(b, PACK))
    expect(under(b, TRIP)).toEqual(['Book the ferry'])
    expect(sharedRows(a)).toEqual([TRIP, FERRY])
    expect((JSON.parse(documentOf(b, TRIP)) as { rows: unknown[] }).rows).toHaveLength(2)
    await agree(a, b)

    restoreBlock(a.ctx, PACK)
    await until('Bea’s index holds the row again', () => !inTrash(b, PACK) && under(b, TRIP).length === 2)
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    expect(under(b, PACK)).toEqual(['The harbour map'])
    await agree(a, b)
    expect(sharedRows(b)).toEqual([TRIP, FERRY, PACK, MAPS])

    // The member takes a row away too.
    trashBlock(b.ctx, FERRY)
    await until('Ana’s index holds the ferry in her Trash', () => inTrash(a, FERRY))
    expect(under(a, TRIP)).toEqual(['Pack the maps'])
    await agree(a, b)
  }, 60_000)

  it('what each does offline reaches the other when the line is back, and a row one added stays when the other removed another', async () => {
    const { a, b } = await pair()
    b.offline()
    createBlock(b.ctx, 'Air the tent', null, TRIP, positionAfterLast(b.db, TRIP), { id: TENT })
    movePlacement(b.ctx, placeOf(b, MAPS), TRIP, positionBeforeFirst(b.db, TRIP))
    createBlock(a.ctx, 'Check the tide', null, TRIP, positionBeforeFirst(a.db, TRIP), { id: TIDE })
    trashBlock(a.ctx, FERRY)
    await until('each document holds its own changes', () => documentOf(a, TRIP).includes(TIDE) && documentOf(b, TRIP).includes(TENT))
    expect(a.text(TENT)).toBeUndefined()
    expect(b.text(TIDE)).toBeUndefined()
    b.online()
    await until('Ana holds Bea’s row and Bea holds Ana’s', () => a.text(TENT) === 'Air the tent' && b.text(TIDE) === 'Check the tide')
    await until('Bea’s index holds the ferry in her Trash', () => inTrash(b, FERRY))
    await agree(a, b)
    expect([...under(a, TRIP)].sort()).toEqual(['Air the tent', 'Check the tide', 'Pack the maps', 'The harbour map'])
    expect(under(a, TRIP)).toEqual(under(b, TRIP))
    expect(under(a, PACK)).toEqual([])
  }, 60_000)

  it('two people move the same row at once, and it stands in one place for both: the later move’s', async () => {
    const { a, b } = await pair()
    b.offline()
    // Ana moves the harbour map under the ferry; a minute later Bea, who hasn't heard, moves it to the top of the plan.
    movePlacement(a.ctx, placeOf(a, MAPS), FERRY, positionAfterLast(a.db, FERRY))
    await until('Ana’s document holds her move', () => documentOf(a, TRIP).includes('"from"'))
    vi.setSystemTime(AT + 60_000)
    movePlacement(b.ctx, placeOf(b, MAPS), TRIP, positionBeforeFirst(b.db, TRIP))
    await until('Bea’s document holds her move', () => documentOf(b, TRIP).includes('"from"'))
    b.online()
    await until('both hold the map at the top of the plan', () => under(a, TRIP)[0] === 'The harbour map' && under(b, TRIP)[0] === 'The harbour map')
    await agree(a, b)
    for (const one of [a, b]) {
      expect(under(one, TRIP)).toEqual(['The harbour map', 'Book the ferry', 'Pack the maps'])
      expect(under(one, FERRY)).toEqual([])
      expect(under(one, PACK)).toEqual([])
      expect(one.db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(MAPS)).toBe(1)
    }
  }, 60_000)

  // D1: the workspace's repairs break the loop, as they break one in the workspace (`../document/repairs.ts`).
  it('two people put two rows under each other at once, and the later move goes back to where it came from', async () => {
    const { a, b } = await pair()
    b.offline()
    // Ana puts the ferry under the maps; a minute later Bea, who hasn't heard, puts the maps under the ferry.
    movePlacement(a.ctx, placeOf(a, FERRY), PACK, positionAfterLast(a.db, PACK))
    await until('Ana’s document holds her move', () => documentOf(a, TRIP).includes('"from"'))
    vi.setSystemTime(AT + 60_000)
    movePlacement(b.ctx, placeOf(b, PACK), FERRY, positionAfterLast(b.db, FERRY))
    await until('Bea’s document holds her move', () => documentOf(b, TRIP).includes('"from"'))
    b.online()
    await until('both hold the maps back in the plan', () => under(a, TRIP).join() === 'Pack the maps' && under(b, TRIP).join() === 'Pack the maps')
    await agree(a, b)
    for (const one of [a, b]) {
      expect(under(one, TRIP)).toEqual(['Pack the maps'])
      expect(under(one, PACK)).toEqual(['The harbour map', 'Book the ferry'])
      expect(under(one, FERRY)).toEqual([])
      for (const row of [FERRY, PACK]) expect(one.db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(row)).toBe(1)
    }
  }, 60_000)

  it('a row moved into the node joins it for everyone, with the rows under it, and a row moved out leaves it', async () => {
    const { a, b } = await pair()
    // Ana gives her Notes a row, then moves the Notes into the trip plan.
    createBlock(a.ctx, 'Ask about the tide', null, NOTES, positionAfterLast(a.db, NOTES), { id: TIDE })
    movePlacement(a.ctx, placeOf(a, NOTES), TRIP, positionAfterLast(a.db, TRIP))
    await until('Bea’s index holds the Notes and the row under them', () => b.text(NOTES) === 'Notes' && b.text(TIDE) === 'Ask about the tide')
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Notes'])
    expect(under(b, NOTES)).toEqual(['Ask about the tide'])
    await agree(a, b)
    expect(sharedRows(a)).toEqual([TRIP, FERRY, PACK, MAPS, NOTES, TIDE].sort())

    // Bea moves the maps out, to her own page for today: she keeps the row and the row under it under ids of their
    // own (docs/plans/moved-out-row.md), and Ana finds both in her Trash under the old ones.
    const own = getOrCreateToday(b.ctx).dayId
    const moved = movePlacement(b.ctx, placeOf(b, PACK), own, positionAfterLast(b.db, own))
    const pack = moved.takenOut?.root[1]
    const maps = moved.takenOut?.blocks.find(([old]) => old === MAPS)?.[1]
    if (pack === undefined || maps === undefined) throw new Error('the move took nothing out')
    expect([pack, maps]).not.toContain(PACK)
    expect([pack, maps]).not.toContain(MAPS)
    await until('Ana’s index holds the maps in her Trash', () => inTrash(a, PACK))
    expect(under(a, TRIP)).toEqual(['Book the ferry', 'Notes'])
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Notes'])
    expect(under(b, own).at(-1)).toBe('Pack the maps')
    expect(b.text(pack)).toBe('Pack the maps')
    expect(under(b, pack)).toEqual(['The harbour map'])
    expect(b.text(maps)).toBe('The harbour map')
    for (const old of [PACK, MAPS]) expect(b.text(old)).toBeUndefined()
    expect(inTrash(a, MAPS)).toBe(true)
    for (const one of [a, b]) for (const old of [PACK, MAPS]) expect(one.service.peek(TRIP)?.document.has(old)).toBe(false)
    await agree(a, b)
    expect(sharedRows(b)).toEqual([TRIP, FERRY, NOTES, TIDE].sort())
    expect((JSON.parse(documentOf(a, TRIP)) as { rows: unknown[] }).rows).toHaveLength(4)
  }, 60_000)

  it('leaves a row of the member’s own out of the node, and a node of rows no one changed as it was', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    createBlock(a.ctx, 'Water the plants', null, NOTES, positionAfterLast(a.db, NOTES))
    await a.service.idle()
    await b.service.idle()
    expect(documentOf(a, TRIP)).toBe(before)
    await agree(a, b)
  }, 60_000)
})
