// A shared node can never write to a row outside it (docs/plans/network.md, section 5, the table's row on a hostile
// node): a row that arrives with the id of a block this person holds elsewhere is refused, however late it comes. Ana's
// Aleph is the hostile one here: she makes a row in her trip plan under the id of Bea's own Notes, whose id a mention
// would have told her.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID } from '@aleph/org'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { createBlock } from '../services/block-edits.js'
import { sharedRoomOf } from '../db/shared-rows.js'
import { createPlacement, movePlacement, removePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { asSharing } from '../services/shared-guard.js'
import { trashBlock } from '../services/trash.js'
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
const OWN = '019b5a10-0000-7000-8000-00000000b021'
const BENEATH = '019b5a10-0000-7000-8000-00000000b022'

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

/** Ana's trip plan shared, and Bea joined to it by a link, whose own Notes hold a row. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE.replace(heading(3, 'Notes', NOTES), ''))
  const b = join('bea', EMPTY_WORKSPACE + heading(3, 'Notes', NOTES) + heading(4, 'My own words', OWN))
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  // It lands in Network alone (docs/plans/network.md, rule 13): Bea places it in her outline, so her files hold it.
  b.place(TRIP)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  return { a, b }
}

/** The rows under `parent` in a member's index, in order, by their text. */
const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position, p.rowid')
    .pluck()
    .all(parent) as string[]

/** Ana's row under Bea's id, with a row of its own beneath, and Bea's computer told of it. */
async function clash(a: Member, b: Member): Promise<void> {
  createBlock(a.ctx, 'Not Bea’s words', null, PACK, positionAfterLast(a.db, PACK), { id: NOTES })
  createBlock(a.ctx, 'A row beneath', null, NOTES, positionAfterLast(a.db, NOTES), { id: BENEATH })
  await until('both documents agree', () => documentOf(a, TRIP).includes(BENEATH) && documentOf(a, TRIP) === documentOf(b, TRIP))
}

const sharedAs = (one: Member, id: string): unknown => one.db.prepare('SELECT node_id FROM shared_blocks WHERE block_id = ?').pluck().get(id)

/** A block gone from a member's index for good, with its places, as the workspace's applier drops one. */
function gone(one: Member, id: string): void {
  one.db.prepare('DELETE FROM placements WHERE block_id = ?').run(id)
  one.db.prepare('DELETE FROM blocks WHERE id = ?').run(id)
}

/** `one` adds "Check the tide" at the end of the list under `parent`, and the other sees it. */
async function tide(one: Member, other: Member, parent: string): Promise<void> {
  createBlock(one.ctx, 'Check the tide', null, parent, positionAfterLast(one.db, parent), { id: TIDE })
  await until('the other sees the tide', () => other.text(TIDE) === 'Check the tide')
  await until('both documents agree', () => documentOf(one, TRIP) === documentOf(other, TRIP))
}

describe('a row that arrives under the id of a block this person holds elsewhere', () => {
  it('leaves the block as it stands, out of the shared node, and stays in the owner’s own', async () => {
    const { a, b } = await pair()
    await clash(a, b)
    await tide(b, a, PACK)
    expect(b.text(NOTES)).toBe('Notes')
    expect(under(b, NOTES)).toEqual(['My own words'])
    expect(under(b, PACK)).toEqual(['The harbour map', 'Check the tide'])
    expect(sharedAs(b, NOTES)).toBeUndefined()
    // Bea's edit beside it takes nothing of Ana's away.
    expect(under(a, PACK)).toEqual(['The harbour map', 'Not Bea’s words', 'Check the tide'])
    expect(under(a, NOTES)).toEqual(['A row beneath'])
  })

  it('takes nothing of the block when its last place in the outline goes', async () => {
    const { a, b } = await pair()
    await clash(a, b)
    const place = b.db.prepare('SELECT id FROM placements WHERE block_id = ? ORDER BY created_at, rowid LIMIT 1').pluck().get(NOTES) as string
    removePlacement(b.ctx, place)
    await tide(b, a, PACK)
    expect(b.text(NOTES)).toBe('Notes')
    expect(sharedAs(b, OWN)).toBeUndefined()
    expect(documentOf(a, TRIP)).not.toContain('My own words')
  })

  it('leaves a block in the Trash there', async () => {
    const { a, b } = await pair()
    trashBlock(b.ctx, NOTES)
    await clash(a, b)
    await tide(b, a, PACK)
    expect(b.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(NOTES)).toBeDefined()
    expect(b.text(NOTES)).toBe('Notes')
    expect(documentOf(a, TRIP)).not.toContain('My own words')
  })

  it('sends nothing of the block when the node lists it as a line and its place in the outline goes', async () => {
    const { a, b } = await pair()
    // Ana's index holds a stand-in under Bea's id, and she places it, which her own app's guard would refuse: the document lists a line, with no record.
    createBlock(a.ctx, 'A stand-in', null, HOME_BLOCK_ID, positionAfterLast(a.db, HOME_BLOCK_ID), { id: NOTES })
    asSharing(a.db, () => createPlacement(a.ctx, NOTES, PACK, positionAfterLast(a.db, PACK)))
    await until('Bea sees the line', () => under(b, PACK).includes('Notes'))
    const place = b.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(NOTES, HOME_BLOCK_ID) as string
    removePlacement(b.ctx, place)
    fillSharedBlocks(b.db)
    createBlock(b.ctx, 'More of my words', null, NOTES, positionAfterLast(b.db, NOTES))
    await tide(b, a, PACK)
    expect(b.text(NOTES)).toBe('Notes')
    expect(sharedAs(b, OWN)).toBeUndefined()
    expect(documentOf(a, TRIP)).not.toContain('my words')
    expect(documentOf(a, TRIP)).not.toContain('My own words')
  })

  it('keeps refusing after a restart, and takes the row once the id is free', async () => {
    const { a, b } = await pair()
    await clash(a, b)
    await b.service.stop()
    const again = member({ actor: b.actor, relay: relay.address, text: '', clock: Date.now, roots, workspace: b })
    b.service = again.service
    await b.service.settle()
    await until('the node is open again', () => b.service.peek(TRIP)?.state.stage === 'open')
    await tide(b, a, PACK)
    expect(under(b, PACK)).toEqual(['The harbour map', 'Check the tide'])
    expect(under(a, PACK)).toEqual(['The harbour map', 'Not Bea’s words', 'Check the tide'])
    gone(b, NOTES)
    await until('Bea’s index takes Ana’s row', () => b.text(NOTES) === 'Not Bea’s words')
    await until('and the row beneath', () => under(b, NOTES).includes('A row beneath'))
    expect(under(b, PACK)).toEqual(['The harbour map', 'Not Bea’s words', 'Check the tide'])
    await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  })
})

describe('a node of the owner’s own that stands in the node they share', () => {
  it('stays private when its place in their outline goes', async () => {
    const a = join('ana', TRIP_WORKSPACE + heading(4, 'My own words', OWN))
    createPlacement(a.ctx, NOTES, PACK, positionAfterLast(a.db, PACK))
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => a.service.peek(TRIP)?.state.seeded === true)
    const place = a.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(NOTES, HOME_BLOCK_ID) as string
    removePlacement(a.ctx, place)
    fillSharedBlocks(a.db)
    createBlock(a.ctx, 'Check the tide', null, PACK, positionAfterLast(a.db, PACK), { id: TIDE })
    await until('the document holds the tide', () => documentOf(a, TRIP).includes(TIDE))
    expect(sharedAs(a, NOTES)).toBeUndefined()
    expect(documentOf(a, TRIP)).not.toContain('My own words')
  })
})

describe('a row the person moved into the node on their other computer', () => {
  it('waits until the outline here lets the row go, and is then the node’s', async () => {
    const text = TRIP_WORKSPACE + heading(4, 'My own words', OWN)
    const a = join('ana', text)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => a.service.peek(TRIP)?.state.seeded === true)
    const room = sharedRoomOf(a.db, TRIP)
    if (room === null) throw new Error('the share wrote no room')
    const l = member({
      actor: testActor(ana, anaLaptop, 'Ana Lima', { holdsPersonKey: false }),
      relay: relay.address,
      text,
      clock: Date.now,
      roots,
      writes: () => false,
    })
    members.push(l)
    l.db
      .prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at, owner, theirs) VALUES (?, ?, ?, ?, ?, 0)')
      .run(TRIP, room.room, room.relay, room.openedAt, room.owner)
    await l.service.settle()
    await until('the laptop holds the node’s document', () => l.service.peek(TRIP)?.state.stage === 'open')

    const place = a.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(NOTES) as string
    movePlacement(a.ctx, place, PACK, positionAfterLast(a.db, PACK))
    await until('the laptop’s document lists the row', () => documentOf(l, TRIP).includes(OWN) && documentOf(a, TRIP) === documentOf(l, TRIP))
    expect(under(l, PACK)).toEqual(['The harbour map'])
    await tide(l, a, PACK)
    expect(under(a, PACK)).toEqual(['The harbour map', 'Notes', 'Check the tide'])

    // The workspace's document reaches the laptop: the outline there no longer holds the rows.
    gone(l, OWN)
    gone(l, NOTES)
    await until('the laptop holds the rows in the node', () => under(l, NOTES).includes('My own words'))
    expect(under(l, PACK)).toEqual(['The harbour map', 'Notes', 'Check the tide'])
    expect(sharedAs(l, NOTES)).toBe(TRIP)
    expect(sharedAs(l, OWN)).toBe(TRIP)
  })
})
