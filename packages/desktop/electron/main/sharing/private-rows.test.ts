// The grey "private node" rows between the document and the index (docs/plans/private-rows.md, step 6): Ana clones a
// node of her own, "Notes", into the trip plan she shares with Bea, who doesn't have it. Bea's index keeps a private
// place for it, which stands where Ana's row stands through each one's edits, online and offline. Nothing Bea does takes
// it out of Ana's outline. Once the node has a home in an index the place becomes the node, and nothing of the node's
// text goes into the trip plan.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { HOME_BLOCK_ID } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { createBlock } from '../services/block-edits.js'
import { createPlacement, movePlacement, removePlacement } from '../services/placement-edits.js'
import { neighbourPosition, positionAfterLast, positionBeforeFirst } from '../services/positions.js'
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
const GREY = '(private)'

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

const placeIn = (one: Member, block: string, parent: string): string =>
  one.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string

/** A key right after the row `block` under `parent`, before whatever follows it there: a row or a private place. */
const keyAfter = (one: Member, parent: string, block: string): string =>
  neighbourPosition(one.db, parent, '', {
    after: one.db
      .prepare('SELECT position FROM placements WHERE id = ?')
      .pluck()
      .get(placeIn(one, block, parent)) as string,
  })

/** The list under `parent` as a member's index orders it: each row's text, and a private place as `GREY`. */
const list = (one: Member, parent: string): string[] =>
  one.db
    .prepare(
      `SELECT text FROM (
         SELECT b.content AS text, p.position AS position, 0 AS after FROM placements p JOIN blocks b ON b.id = p.block_id
          WHERE p.parent_id = @parent AND p.block_id NOT IN (SELECT block_id FROM trash)
         UNION ALL SELECT '${GREY}', position, 1 FROM private_places WHERE parent_id = @parent)
       ORDER BY position, after`,
    )
    .pluck()
    .all({ parent }) as string[]

/** Ana's "Notes" under `parent`, after its row `after`. */
const cloneNotes = (a: Member, parent: string, after: string): void => {
  createPlacement(a.ctx, NOTES, parent, keyAfter(a, parent, after))
}

/** Ana's trip plan shared with her Notes between the ferry and the maps, and Bea, who has no such node, joined to it. */
async function pair(theirs = EMPTY_WORKSPACE, second = false): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', theirs)
  cloneNotes(a, TRIP, FERRY)
  if (second) cloneNotes(a, PACK, MAPS)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  // It lands in no place and in no file until she places it (docs/plans/network.md, rule 13).
  b.place(TRIP)
  await same(a, b)
  return { a, b }
}

const same = (a: Member, b: Member): Promise<void> => until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))

/** Both lists under the trip plan read `rows`, Bea's with the grey row where Ana's has her Notes. */
async function both(a: Member, b: Member, rows: string[], parent = TRIP): Promise<void> {
  await until(`both hold ${rows.join(', ')}`, () => list(a, parent).join() === rows.join() && list(b, parent).join() === grey(rows).join()).catch(
    () => undefined,
  )
  expect(list(a, parent)).toEqual(rows)
  expect(list(b, parent)).toEqual(grey(rows))
  await same(a, b)
}
const grey = (rows: string[]): string[] => rows.map((row) => (row === 'Notes' ? GREY : row))

/** No record of the Notes in the document `one` holds, and no more of it in the shared file than a link's line. */
function keptOut(one: Member): void {
  expect(one.service.peek(TRIP)?.document.has(NOTES)).toBe(false)
  const file = one.sharedFile(TRIP)
  expect(file).toContain(`[[id:${NOTES}]`)
  expect(file).not.toContain(`:ID: ${NOTES}`)
}

describe('a private node’s place in a member’s list', () => {
  it('stands between the two rows, with no block, and its line in the file', async () => {
    const { a, b } = await pair()
    await both(a, b, ['Book the ferry', 'Notes', 'Pack the maps'])
    expect(b.text(NOTES)).toBeUndefined()
    expect(b.sharedFile(TRIP)).toContain(`[[id:${NOTES}][private node]]`)
    keptOut(b)
    keptOut(a)
  }, 60_000)

  it('keeps its place while each adds and moves rows around it, and neither loses a row', async () => {
    const { a, b } = await pair()
    createBlock(b.ctx, 'Check the tide', null, TRIP, keyAfter(b, TRIP, FERRY), { id: TIDE })
    await both(a, b, ['Book the ferry', 'Check the tide', 'Notes', 'Pack the maps'])
    createBlock(a.ctx, 'Air the tent', null, TRIP, positionAfterLast(a.db, TRIP), { id: TENT })
    await both(a, b, ['Book the ferry', 'Check the tide', 'Notes', 'Pack the maps', 'Air the tent'])
    movePlacement(b.ctx, placeIn(b, PACK, TRIP), TRIP, positionBeforeFirst(b.db, TRIP))
    await both(a, b, ['Pack the maps', 'Book the ferry', 'Check the tide', 'Notes', 'Air the tent'])
    movePlacement(a.ctx, placeIn(a, NOTES, TRIP), TRIP, positionAfterLast(a.db, TRIP))
    await both(a, b, ['Pack the maps', 'Book the ferry', 'Check the tide', 'Air the tent', 'Notes'])
    expect([...a.notes, ...b.notes]).toEqual([])
  }, 60_000)

  it('agrees once both are back from offline edits beside it', async () => {
    const { a, b } = await pair()
    for (const one of [a, b]) one.offline()
    createBlock(b.ctx, 'Check the tide', null, TRIP, positionBeforeFirst(b.db, TRIP), { id: TIDE })
    createBlock(a.ctx, 'Air the tent', null, TRIP, positionAfterLast(a.db, TRIP), { id: TENT })
    for (const one of [a, b]) one.online()
    await both(a, b, ['Check the tide', 'Book the ferry', 'Notes', 'Pack the maps', 'Air the tent'])
    expect([...a.notes, ...b.notes]).toEqual([])
  }, 60_000)

  it('follows Ana’s row to another list, and goes when she takes it away', async () => {
    const { a, b } = await pair()
    movePlacement(a.ctx, placeIn(a, NOTES, TRIP), PACK, positionBeforeFirst(a.db, PACK))
    await both(a, b, ['Book the ferry', 'Pack the maps'])
    await both(a, b, ['Notes', 'The harbour map'], PACK)
    removePlacement(a.ctx, placeIn(a, NOTES, PACK))
    await both(a, b, ['The harbour map'], PACK)
    expect(b.db.prepare('SELECT count(*) FROM private_places').pluck().get()).toBe(0)
    expect(a.text(NOTES)).toBe('Notes')
  }, 60_000)

  it('comes back when its line is deleted from Bea’s file, and a line written there goes: Ana’s outline never changes', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    b.db.prepare('DELETE FROM private_places').run()
    await until('the grey row is back', () => list(b, TRIP).includes(GREY))
    await both(a, b, ['Book the ferry', 'Notes', 'Pack the maps'])
    b.db.prepare('INSERT INTO private_places (parent_id, block_id, position) VALUES (?, ?, ?)').run(PACK, NOTES, 'z')
    await until('the stray line is gone', () => !list(b, PACK).includes(GREY))
    expect(list(a, PACK)).toEqual(['The harbour map'])
    expect(documentOf(a, TRIP)).toBe(before)
  }, 60_000)

  it('goes to the Trash with the row that holds it and comes back with it', async () => {
    const { a, b } = await pair(EMPTY_WORKSPACE, true)
    await both(a, b, ['The harbour map', 'Notes'], PACK)
    trashBlock(b.ctx, PACK)
    await both(a, b, ['Book the ferry', 'Notes'])
    expect(a.text(NOTES)).toBe('Notes')
    restoreBlock(b.ctx, PACK)
    await both(a, b, ['Book the ferry', 'Notes', 'Pack the maps'])
    await until('the grey row under it is back', () => list(b, PACK).includes(GREY))
    await both(a, b, ['The harbour map', 'Notes'], PACK)
  }, 60_000)

  it('stands in two lists at once, and an edit of either keeps both', async () => {
    const { a, b } = await pair(EMPTY_WORKSPACE, true)
    createBlock(b.ctx, 'Check the tide', null, PACK, positionBeforeFirst(b.db, PACK), { id: TIDE })
    await both(a, b, ['Check the tide', 'The harbour map', 'Notes'], PACK)
    await both(a, b, ['Book the ferry', 'Notes', 'Pack the maps'])
    expect([...a.notes, ...b.notes]).toEqual([])
  }, 60_000)

  it('becomes the node where it stands once Ana shares the node and Bea joins it', async () => {
    const { a, b } = await pair()
    expect(await a.service.share(NOTES)).toEqual({ ok: true })
    await until('the relay holds both rooms', async () => (await a.service.nodes()).filter((node) => node.opened).length === 2)
    const invited = await a.service.invite(NOTES)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    const before = documentOf(a, TRIP)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('the grey row is the node', () => list(b, TRIP).includes('Notes'))
    expect(list(b, TRIP)).toEqual(['Book the ferry', 'Notes', 'Pack the maps'])
    expect(b.db.prepare('SELECT count(*) FROM private_places').pluck().get()).toBe(0)
    expect(documentOf(b, TRIP)).toBe(before)
    for (const one of [a, b]) keptOut(one)
  }, 60_000)
})

describe('a node whose block comes after the shared list that names it', () => {
  it('is never written into the shared node, whatever order its block and its home come in', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    // The block first, with no place anywhere: an edit of the list meanwhile writes nothing of it.
    b.db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, ?, ?)').run(NOTES, 'The safe’s number', AT, AT)
    b.db.prepare('UPDATE private_places SET position = position').run()
    await b.service.settle()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(list(b, TRIP)).toEqual(['Book the ferry', GREY, 'Pack the maps'])
    // Then its home.
    createPlacement(b.ctx, NOTES, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID))
    await until('the grey row is the node', () => list(b, TRIP).includes('The safe’s number'))
    createBlock(b.ctx, 'Check the tide', null, TRIP, positionAfterLast(b.db, TRIP), { id: TIDE })
    await until('Ana holds Bea’s row', () => a.text(TIDE) === 'Check the tide')
    await same(a, b)
    expect(before).not.toContain('safe')
    for (const one of [a, b]) {
      keptOut(one)
      expect(documentOf(one, TRIP)).not.toContain('safe')
      expect(one.sharedFile(TRIP)).not.toContain(`:ID: ${NOTES}`)
    }
    expect(list(a, TRIP)).toEqual(['Book the ferry', 'Notes', 'Pack the maps', 'Check the tide'])
    expect(b.db.prepare('SELECT 1 FROM shared_blocks WHERE block_id = ?').get(NOTES)).toBeUndefined()
  }, 60_000)

  it('stays a grey row while the node is in Bea’s Trash, and Ana’s row stays', async () => {
    const { a, b } = await pair()
    b.db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, ?, ?)').run(NOTES, 'Old notes', AT, AT)
    b.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(NOTES, AT)
    createPlacement(b.ctx, NOTES, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID))
    createBlock(b.ctx, 'Check the tide', null, TRIP, positionAfterLast(b.db, TRIP), { id: TIDE })
    await until('Ana holds Bea’s row', () => a.text(TIDE) === 'Check the tide')
    expect(list(a, TRIP)).toEqual(['Book the ferry', 'Notes', 'Pack the maps', 'Check the tide'])
    keptOut(a)
  }, 60_000)
})
