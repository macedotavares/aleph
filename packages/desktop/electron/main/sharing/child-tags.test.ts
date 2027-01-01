// A local tag's child-tag rule inside a shared node (backlog #2409): Bea carries a tag on a row of Ana's shared trip
// plan that only her files hold, as one typed in Emacs (#2394), and the tag gives the rows made under it another tag.
// A tag doesn't travel in a shared node until step 1c (docs/plans/network-1-people.md), so the rule has nothing to give
// there: rows Bea pastes under the row, and the row Enter makes under it, are made plain and reach Ana. What the window
// reads ahead for a row made there (`madeUnder`) says the same. Under the same tag outside the node, the rule still gives.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { randomUUID } from 'node:crypto'
import { HOME_BLOCK_ID, newBlockId } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { createBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { applyOutlineEdit, madeUnder } from '../services/outline-edit.js'
import { pasteRows } from '../services/paste-rows.js'
import { positionAfterLast } from '../services/positions.js'
import { getOrCreateTagBlock } from '../services/tag-blocks.js'
import { setTagChildTag } from '../services/tag-children.js'
import { addTag } from '../services/tag-edits.js'
import { EMPTY_WORKSPACE, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

const WEEKEND = '019b5a10-0000-7000-8000-00000000b041'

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

/**
 * Ana with the trip plan shared and Bea joined to it, the plan placed in Bea's outline. Bea's tag `camping` gives the
 * rows made under its rows `errand`; she carries it on a row of her own and on the plan's "Pack the maps", in her
 * index alone, as a load of her file puts a tag she typed in Emacs there.
 */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(PACK) !== undefined)
  b.place(TRIP)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))

  setTagChildTag(b.ctx, getOrCreateTagBlock(b.ctx, 'camping'), getOrCreateTagBlock(b.ctx, 'errand'))
  createBlock(b.ctx, 'Weekend away', null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID), { id: WEEKEND })
  addTag(b.ctx, WEEKEND, 'camping')
  b.db.prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)').run(PACK, 'camping', Date.now())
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

const tagsOf = (one: Member, id: string): string[] => one.db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY tag').pluck().all(id) as string[]

/** The row Enter makes last under `parent`, as the window sends it: a create op. Its id. */
function enterUnder(ctx: Ctx, parent: string, content: string): string {
  const blockId = newBlockId()
  applyOutlineEdit(ctx, {
    ops: [
      {
        kind: 'create',
        blockId,
        placementId: randomUUID(),
        parentId: parent,
        position: positionAfterLast(ctx.db, parent),
        content,
        at: Date.now(),
        task: null,
      },
    ],
  })
  return blockId
}

const TWO_ROWS = '* Buy a rope\n* Check the tide\n'

describe('a local tag’s child tag inside a shared node', () => {
  it('gives nothing to two rows Bea pastes under her tagged row of the node, and Ana sees them', async () => {
    const { a, b } = await pair()
    const pasted = pasteRows(b.ctx, { target: { kind: 'end', parentId: PACK }, payload: null, text: TWO_ROWS })
    const made = pasted.rows.map((row) => row.blockId)
    expect(under(b, PACK)).toEqual(['The harbour map', 'Buy a rope', 'Check the tide'])
    for (const id of made) expect(tagsOf(b, id)).toEqual([])
    await until('Ana’s index holds Bea’s rows', () => under(a, PACK).length === 3)
    expect(under(a, PACK, 'id')).toEqual(under(b, PACK, 'id'))
    for (const id of made) expect(tagsOf(a, id)).toEqual([])
    await a.service.idle()
    await b.service.idle()
    expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))
  }, 60_000)

  it('gives nothing to the row Enter makes under her tagged row of the node, and Ana sees it', async () => {
    const { a, b } = await pair()
    const made = enterUnder(b.ctx, PACK, 'Fold the chart')
    expect(under(b, PACK)).toEqual(['The harbour map', 'Fold the chart'])
    expect(tagsOf(b, made)).toEqual([])
    await until('Ana’s index holds Bea’s row', () => a.text(made) === 'Fold the chart')
    expect(under(a, PACK, 'id')).toEqual(under(b, PACK, 'id'))
    expect(tagsOf(a, made)).toEqual([])
  }, 60_000)

  it('reads ahead no tag for a row made under her tagged row of the node, and the child tag under her own row', async () => {
    const { b } = await pair()
    expect(madeUnder(b.ctx, PACK)).toBeNull()
    expect(madeUnder(b.ctx, WEEKEND)?.tags).toEqual(['errand'])
  }, 60_000)

  it('still gives the child tag to rows made under the same tag outside any shared node', async () => {
    const { b } = await pair()
    const entered = enterUnder(b.ctx, WEEKEND, 'Pack the stove')
    expect(tagsOf(b, entered)).toEqual(['errand'])
    const pasted = pasteRows(b.ctx, { target: { kind: 'end', parentId: WEEKEND }, payload: null, text: TWO_ROWS })
    for (const row of pasted.rows) expect(tagsOf(b, row.blockId)).toEqual(['errand'])
  }, 60_000)
})
