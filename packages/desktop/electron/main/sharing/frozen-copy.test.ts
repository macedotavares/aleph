// What someone keeps of a shared node once it is no longer shared with them (docs/plans/network.md, rules 18 and 19;
// docs/plans/network-1-people.md, 1d): where they opened it, a copy that stays as it was, read and never changed,
// marked as no longer shared, with its keys and its document gone from the computer. A node that still waited for
// their answer goes whole. Their Aleph ends a node only on a removal the node's key signed, read to the log's end.
// The relay runs in this process, over a real socket. Every name and text is invented.

import { existsSync } from 'node:fs'
import { makeMemberRemoval } from '@aleph/identity'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { SHARED_ENDED, type RoomControl } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bea, beaDesktop, garden } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay } from '../../../../relay/src/test-support/relay.js'
import { HANDLERS } from '../ipc/registry.js'
import { nodeDir } from './node-store.js'
import { heldAs, live, membersOf, trio, type Scene } from './test-endings.js'
import { sharedRoomOf } from '../db/shared-rows.js'
import { FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

let scene: Scene

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  scene = { relay: await startTestRelay(), roots: [], members: [] }
})

afterEach(async () => {
  for (const one of scene.members) await one.close()
  await scene.relay.close()
  removeRoots(scene.roots)
  vi.useRealTimers()
})

const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]

/** What a gesture on Bea's copy is answered: the refusal's words, or null when it went through. */
function refusalOf(one: Member, run: () => unknown): string | null {
  try {
    run()
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** Bea holds a copy that stays: the rows as they were, nothing live, nothing of the node in app data. */
async function expectFrozen(b: Member, rows: string[]): Promise<void> {
  await until('Bea’s node is no longer live', () => b.service.peek(TRIP) === null && heldAs(b)?.state === 'ended')
  expect(heldAs(b)).toEqual({ state: 'ended', role: 'view' })
  expect(sharedRows(b)).toEqual(rows)
  expect(existsSync(nodeDir(b.indexDir, TRIP))).toBe(false)
  expect((await b.service.state()).ended).toEqual([{ node: TRIP, title: 'Trip plan', owner: scene.members[0]?.actor.person, ownerName: 'Ana Lima' }])
  expect(await b.service.awaited()).toEqual([])
}

describe('Ana takes Bea out while Bea’s Aleph runs', () => {
  it('leaves Bea a copy that stays as it was, which takes no change and says why', async () => {
    const { a, b, c } = await trio(scene)
    const rows = sharedRows(b)
    const file = b.sharedFile(TRIP)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await expectFrozen(b, rows)
    expect(b.sharedFile(TRIP)).toBe(file)
    // What Ana writes after reaches Cai and never Bea.
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Cai reads Ana’s words', () => c.text(FERRY)?.startsWith('Early: ') === true)
    expect(b.text(FERRY)).toBe('Book the ferry')
    // Every change to the copy is refused in the words of a node no longer shared.
    const place = b.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(MAPS, PACK) as string
    const gestures: Array<() => unknown> = [
      () => HANDLERS['update_block']?.(b.ctx, { id: FERRY, content: 'Book the late ferry', blockType: null }),
      () => HANDLERS['create_block']?.(b.ctx, { content: 'Tide times', parentId: TRIP, position: 'a0' }),
      () => HANDLERS['trash_block']?.(b.ctx, { blockId: MAPS }),
      () => HANDLERS['remove_placement']?.(b.ctx, { placementId: place }),
    ]
    for (const gesture of gestures) expect(refusalOf(b, gesture)?.endsWith(SHARED_ENDED)).toBe(true)
    expect(b.text(FERRY)).toBe('Book the ferry')
  })

  it('lets Bea make a copy she can edit with Duplicate: rows of her own beside the copy, which stays as it is', async () => {
    const { a, b } = await trio(scene)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea keeps a copy', () => heldAs(b)?.state === 'ended' && b.service.peek(TRIP) === null)
    const rows = sharedRows(b)
    const place = b.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id != ?').pluck().get(TRIP, SHARED_BLOCK_ID) as string
    const made = HANDLERS['duplicate_rows']?.(b.ctx, { request: { rows: [{ placementId: place, blockId: TRIP }] } }) as { rows: Array<{ blockId: string }> }
    const copy = made.rows[0]?.blockId ?? ''
    expect(copy).not.toBe(TRIP)
    expect(b.text(copy)).toBe('Trip plan')
    // The copy's rows are Bea's own: none is a shared block, and they take her typing.
    const under = b.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(copy) as string[]
    expect(under.map((id) => b.text(id))).toEqual(
      b.db
        .prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position')
        .pluck()
        .all(TRIP)
        .map((id) => b.text(id as string)),
    )
    expect(sharedRows(b)).toEqual(rows)
    expect(refusalOf(b, () => HANDLERS['update_block']?.(b.ctx, { id: under[0] ?? '', content: 'Book the late ferry', blockType: null }))).toBeNull()
    expect(b.text(under[0] ?? '')).toBe('Book the late ferry')
    expect(b.text(FERRY)).toBe('Book the ferry')
  })

  it('keeps what Bea typed and had not sent in her copy, and sends none of it', async () => {
    const { a, b } = await trio(scene)
    b.offline()
    b.window(TRIP).type(PACK, 0, 'Tent first. ')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the relay took the removal', () => membersOf(a) === 2 && live(a).state.pending.length === 0)
    b.online()
    await expectFrozen(b, sharedRows(b))
    expect(b.text(PACK)).toBe('Tent first. Pack the maps')
    expect(a.text(PACK)).toBe('Pack the maps')
  })
})

describe('Bea’s Aleph was closed through the removal', () => {
  it('learns of it at its next start, from the removal the relay hands it, and keeps the copy', async () => {
    const { a, b } = await trio(scene)
    const rows = sharedRows(b)
    const workspace = { root: b.root, folder: b.folder, indexDir: b.indexDir, db: b.db, ctx: b.ctx }
    await b.service.stop()
    scene.members.splice(scene.members.indexOf(b), 1)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the relay took the removal', () => membersOf(a) === 2 && live(a).state.pending.length === 0)
    const { member } = await import('./test-support.js')
    const b2 = member({ actor: b.actor, relay: scene.relay.address, text: '', clock: () => Date.now(), roots: scene.roots, workspace })
    scene.members.push(b2)
    await b2.service.settle()
    await expectFrozen(b2, rows)
  })
})

describe('Bea’s other computer, which holds the folder’s files and no document of the node', () => {
  it('reads at its start that the node is no longer shared with her, and keeps the copy the files hold', async () => {
    const { a, b } = await trio(scene)
    const room = sharedRoomOf(b.db, TRIP)
    if (room === null) throw new Error('Bea’s index names no room')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea’s laptop keeps a copy', () => heldAs(b)?.state === 'ended')
    // Her desktop: an index built from the files her folder brought, with the room its manifest names.
    const d = member({
      actor: testActor(bea, beaDesktop, 'Bea Sousa', { holdsPersonKey: false }),
      relay: scene.relay.address,
      text: TRIP_WORKSPACE,
      clock: Date.now,
      roots: scene.roots,
    })
    scene.members.push(d)
    d.db.prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES (?, ?, ?, ?)').run(TRIP, room.room, room.relay, room.openedAt)
    await d.service.settle()
    await until('her desktop keeps a copy', () => heldAs(d)?.state === 'ended')
    expect(heldAs(d)).toEqual({ state: 'ended', role: 'view' })
    expect(d.service.peek(TRIP)).toBeNull()
    expect(await d.service.awaited()).toEqual([])
    expect((await d.service.state()).ended.map(({ node, title }) => ({ node, title }))).toEqual([{ node: TRIP, title: 'Trip plan' }])
    expect(refusalOf(d, () => HANDLERS['update_block']?.(d.ctx, { id: FERRY, content: 'Book the late ferry', blockType: null }))?.endsWith(SHARED_ENDED)).toBe(
      true,
    )
  })
})

describe('a relay that lies to Bea', () => {
  it('ends nothing with a refusal alone, nor with a removal the node’s key did not sign', async () => {
    const { b } = await trio(scene)
    const node = live(b)
    const forged = { ...makeMemberRemoval(garden.seed, { person: bea.key, seq: 9, at: AT + 3_600_000 }), issuer: node.room }
    node.hear({ type: 'control', room: node.room, n: node.state.heard.control + 1, records: 0, control: forged as RoomControl })
    node.hear({ type: 'error', room: node.room, code: 'not-allowed', message: 'Only the devices of the room’s members follow it.' })
    await node.idle()
    await new Promise((done) => setTimeout(done, 50))
    expect(b.service.peek(TRIP)).toBe(node)
    expect(heldAs(b)).toEqual({ state: 'open', role: 'edit' })
  })

  it('ends nothing in the middle of a log that takes Bea out and lets her back in', async () => {
    const { a, b } = await trio(scene)
    const seed = live(a).keys.node ?? new Uint8Array(32)
    const node = live(b)
    // The log is heard again from a line that just came up: the relay has not said `caught-up` on it.
    node.lineUp()
    const seq = node.roster()?.seq ?? 0
    const { makeMemberGrant } = await import('@aleph/identity')
    const n = node.state.heard.control
    node.hear({ type: 'control', room: node.room, n: n + 1, records: 0, control: makeMemberRemoval(seed, { person: bea.key, seq: seq + 1, at: AT + 600_000 }) })
    await node.idle()
    await new Promise((done) => setTimeout(done, 50))
    expect(b.service.peek(TRIP)).toBe(node)
    node.hear({
      type: 'control',
      room: node.room,
      n: n + 2,
      records: 0,
      control: makeMemberGrant(seed, { person: bea.key, role: 'edit', seq: seq + 2, at: AT + 1_200_000 }),
    })
    node.hear({ type: 'caught-up', room: node.room })
    await node.idle()
    await new Promise((done) => setTimeout(done, 50))
    expect(b.service.peek(TRIP)).toBe(node)
    expect(heldAs(b)?.state).toBe('open')
  })
})
