// Rows pasted and duplicated in a shared node travel (docs/plans/shared-node.md, SN2; backlog #2393): Ana shares a
// trip plan and Bea, who can edit, pastes two rows into it, one with a row under it, duplicates a row of it, and
// pastes a row she cut from her own outline. Each reaches Ana with its ids, in its place, and both documents, both
// indexes and both `shared/` files agree after. A pasted row that carries a tag or a field is refused until they
// travel (step 1c), and so is every paste and Duplicate of a member who can only view: nothing is made on either side.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { HOME_BLOCK_ID, SHARED_NOT_YET, SHARED_VIEW_ONLY } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { createBlock } from '../services/block-edits.js'
import { duplicateRows, pasteRows, redoPasteRows, undoPasteRows } from '../services/paste-rows.js'
import { positionAfterLast } from '../services/positions.js'
import { copyRows } from '../services/rows-clipboard.js'
import { trashBlock } from '../services/trash.js'
import { EMPTY_WORKSPACE, MAPS, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

const ROPE = '019b5a10-0000-7000-8000-00000000b031'
const KNOTS = '019b5a10-0000-7000-8000-00000000b032'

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

/** The rows under `parent` in a member's index, out of the Trash, in order: their ids, or their text. */
function under(one: Member, parent: string, what: 'id' | 'text' = 'text'): string[] {
  return one.db
    .prepare(
      `SELECT ${what === 'id' ? 'b.id' : 'b.content'} FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid`,
    )
    .pluck()
    .all(parent) as string[]
}

const placeOf = (one: Member, block: string): string => one.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(block) as string
const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]
const blocks = (one: Member): number => one.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number

/**
 * The node's file as a member's index writes it, without the lines that say where a row came from (`:ORIGIN:`): the
 * shared document carries none yet, so only the member who pasted text from outside Aleph writes `pasted`, as only the
 * member whose connection wrote a row writes its app (`./connection-rows.test.ts`).
 */
const fileOf = (one: Member): string =>
  one
    .sharedFile(TRIP)
    .split('\n')
    .filter((line) => !line.startsWith(':ORIGIN: '))
    .join('\n')

/** Everything that holds the node agrees, once quiet: the documents, the lists, the files, and `shared_blocks` as the whole fill names it. */
async function agree(a: Member, b: Member): Promise<void> {
  await a.service.idle()
  await b.service.idle()
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP)).catch(() => undefined)
  expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))
  await until('both files agree', () => fileOf(a) === fileOf(b)).catch(() => undefined)
  expect(fileOf(b)).toBe(fileOf(a))
  expect(sharedRows(b)).toEqual(sharedRows(a))
  for (const one of [a, b]) expect(fillSharedBlocks(one.db)).toEqual({ joined: [], left: [] })
  expect(a.notes).toEqual([])
  expect(b.notes).toEqual([])
}

/** Two rows as Org text, the first with a row under it. */
const TWO_ROWS = '* Check the tide\n** At six in the morning\n* Air the tent\n'

describe('rows pasted and duplicated in a shared node', () => {
  it('two rows Bea pastes, one with a row under it, reach Ana with their ids, and the paste’s undo and redo reach her too', async () => {
    const { a, b } = await pair()
    const pasted = pasteRows(b.ctx, { target: { kind: 'end', parentId: TRIP }, payload: null, text: TWO_ROWS })
    const [tide, tent] = pasted.rows.map((row) => row.blockId)
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Check the tide', 'Air the tent'])
    await until('Ana’s index holds Bea’s rows', () => under(a, TRIP).length === 4 && under(a, tide ?? '').length === 1)
    expect(under(a, TRIP, 'id')).toEqual(under(b, TRIP, 'id'))
    expect(under(a, TRIP, 'id').slice(2)).toEqual([tide, tent])
    expect(under(a, tide ?? '', 'id')).toEqual(under(b, tide ?? '', 'id'))
    expect(under(a, tide ?? '')).toEqual(['At six in the morning'])
    await agree(a, b)

    undoPasteRows(b.ctx, pasted.receipt)
    await until('Ana’s index holds the plan without them', () => under(a, TRIP).length === 2)
    expect(under(a, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    await agree(a, b)

    redoPasteRows(b.ctx, pasted.receipt)
    await until('Ana’s index holds them again', () => under(a, TRIP).length === 4 && under(a, tide ?? '').length === 1)
    expect(under(a, TRIP, 'id').slice(2)).toEqual([tide, tent])
    await agree(a, b)
  }, 60_000)

  it('a row Bea duplicates in the node, with the row under it, reaches Ana right after the row it copies', async () => {
    const { a, b } = await pair()
    const made = duplicateRows(b.ctx, { rows: [{ placementId: placeOf(b, PACK), blockId: PACK }] })
    const copy = made.rows[0]?.blockId ?? ''
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Pack the maps'])
    await until('Ana’s index holds the copy', () => under(a, TRIP).length === 3 && under(a, copy).length === 1)
    expect(under(a, TRIP, 'id')).toEqual(under(b, TRIP, 'id'))
    expect(under(a, TRIP, 'id')[2]).toBe(copy)
    expect(under(a, copy, 'id')).toEqual(under(b, copy, 'id'))
    expect(under(a, copy)).toEqual(['The harbour map'])
    await agree(a, b)
  }, 60_000)

  // A cut's paste moves the row it cut (`bringBack`): out of Bea's own outline into the node, as a drag moves it.
  it('a row Bea cuts from her own outline and pastes into the node joins it for Ana with its id', async () => {
    const { a, b } = await pair()
    createBlock(b.ctx, 'Pack a rope', null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID), { id: ROPE })
    createBlock(b.ctx, 'Learn two knots', null, ROPE, positionAfterLast(b.db, ROPE), { id: KNOTS })
    const cut = copyRows(b.ctx, { rows: [{ placementId: placeOf(b, ROPE), blockId: ROPE }], mode: 'cut' })
    trashBlock(b.ctx, ROPE)
    pasteRows(b.ctx, { target: { kind: 'end', parentId: TRIP }, payload: JSON.stringify(cut.payload), text: cut.plain })
    expect(under(b, TRIP, 'id').at(-1)).toBe(ROPE)
    await until('Ana’s index holds Bea’s rope', () => a.text(ROPE) === 'Pack a rope' && a.text(KNOTS) === 'Learn two knots')
    expect(under(a, TRIP, 'id')).toEqual(under(b, TRIP, 'id'))
    expect(under(a, ROPE, 'id')).toEqual([KNOTS])
    await agree(a, b)
  }, 60_000)
})

describe('rows a shared node refuses to take by a paste or a Duplicate', () => {
  /** `run` refused in `words`: what it made on either side, which is nothing. */
  async function madeByRefused(a: Member, b: Member, words: string, run: () => unknown): Promise<string[]> {
    const before = { a: under(a, TRIP, 'id'), b: under(b, TRIP, 'id'), blocks: blocks(b), shared: sharedRows(b) }
    expect(run).toThrow(words)
    await agree(a, b)
    const made: string[] = []
    if (JSON.stringify(under(b, TRIP, 'id')) !== JSON.stringify(before.b)) made.push('rows in Bea’s node')
    if (blocks(b) !== before.blocks) made.push('blocks in Bea’s index')
    if (JSON.stringify(sharedRows(b)) !== JSON.stringify(before.shared)) made.push('shared blocks in Bea’s index')
    if (JSON.stringify(under(a, TRIP, 'id')) !== JSON.stringify(before.a)) made.push('rows in Ana’s node')
    return made
  }

  it('refuses a pasted row that carries a tag, or a field, in the guard’s words', async () => {
    const { a, b } = await pair()
    const paste = (text: string) => () => pasteRows(b.ctx, { target: { kind: 'end', parentId: TRIP }, payload: null, text })
    expect(await madeByRefused(a, b, SHARED_NOT_YET, paste('* Buy a rope  :errand:\n'))).toEqual([])
    expect(await madeByRefused(a, b, SHARED_NOT_YET, paste('* Buy a rope\n:PROPERTIES:\n:mood: calm\n:END:\n'))).toEqual([])
    // A row under the one pasted carries it.
    expect(await madeByRefused(a, b, SHARED_NOT_YET, paste('* Buy a rope\n** At the harbour  :errand:\n'))).toEqual([])
  }, 60_000)

  it('refuses a paste and a Duplicate of a member who can only view', async () => {
    const { a, b } = await pair()
    b.db.prepare("UPDATE shared_nodes SET role = 'view' WHERE node_id = ?").run(TRIP)
    expect(
      await madeByRefused(a, b, SHARED_VIEW_ONLY, () => pasteRows(b.ctx, { target: { kind: 'end', parentId: TRIP }, payload: null, text: TWO_ROWS })),
    ).toEqual([])
    expect(await madeByRefused(a, b, SHARED_VIEW_ONLY, () => duplicateRows(b.ctx, { rows: [{ placementId: placeOf(b, PACK), blockId: PACK }] }))).toEqual([])
  }, 60_000)
})
