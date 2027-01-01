// A shared node's room in the index (`shared_rooms`, docs/plans/shared-node.md, D9, D11), as the sharing
// service reads and writes it: the manifest is written from the row by the computer that writes the files,
// whenever the role is there, and an index that names a room for a node it holds as the person's own takes the
// node as shared. Whose a node is travels in the same row (`owner` and `theirs`, docs/plans/network-1-people.md,
// 1b.1), so a computer that learnt of the node from the workspace's document alone knows its owner. The two
// computers of one person over a syncing folder are in `../shared-other-computer.test.ts`.
//
// Every name and every row is invented.

import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { publicKeyOf } from '@aleph/identity'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { exchange, settled, withDevices } from '../../../test-support/devices.js'
import { isTheirs, sharedCopyOf, sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { settleSharedNodes } from './manifest.js'
import { isSharedNode } from './rows.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
const members: Member[] = []

beforeEach(async () => {
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members.splice(0)) await one.close()
  await relay.close()
  removeRoots(roots)
})

const manifestOf = (one: Member): string => join(one.folder, '.aleph', 'shared', `${TRIP}.json`)

describe('a shared node’s room in the index', () => {
  it('is written with the share, and the manifest follows it once this computer writes the files', async () => {
    let writes = false
    const a = member({
      actor: testActor(ana, anaDesktop, 'Ana Lima'),
      relay: relay.address,
      text: TRIP_WORKSPACE,
      clock: Date.now,
      roots,
      writes: () => writes,
    })
    members.push(a)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    const state = a.service.peek(TRIP)?.state
    expect(sharedRoomOf(a.db, TRIP)).toEqual({ room: state?.room, relay: relay.address, openedAt: state?.opened_at, owner: ana.key, theirs: false, stay: 0 })
    // Another computer writes the files: this one writes no manifest (D11).
    await a.service.settle()
    expect(existsSync(manifestOf(a))).toBe(false)
    // The role comes here, and the next settle writes it from the row.
    writes = true
    await a.service.settle()
    expect(JSON.parse(readFileSync(manifestOf(a), 'utf8'))).toEqual({ v: 1, node: state?.room, relay: relay.address, opened_at: state?.opened_at, stay: 0 })
    // A manifest that holds the row is read no more.
    rmSync(manifestOf(a))
    await a.service.settle()
    expect(existsSync(manifestOf(a))).toBe(false)
    expect(a.notes).toEqual([])
  })

  it('records the stay Bea’s join by a link began, in her row and her manifest, and 0 for Ana’s own node', async () => {
    const a = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: relay.address, text: TRIP_WORKSPACE, clock: Date.now, roots })
    const b = member({ actor: testActor(bea, beaLaptop, 'Bea Sousa'), relay: relay.address, text: EMPTY_WORKSPACE, clock: Date.now, roots })
    members.push(a, b)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    // The grant that let Bea in is the first statement of the node's key after the open.
    expect(sharedRoomOf(b.db, TRIP)?.stay).toBe(1)
    // It lands in Network alone (docs/plans/network.md, rule 13), with no manifest until Bea places it.
    await b.service.settle()
    expect(existsSync(manifestOf(b))).toBe(false)
    b.place(TRIP)
    await b.service.settle()
    await a.service.settle()
    expect(JSON.parse(readFileSync(manifestOf(b), 'utf8'))).toMatchObject({ stay: 1 })
    expect(sharedRoomOf(a.db, TRIP)?.stay).toBe(0)
    expect(JSON.parse(readFileSync(manifestOf(a), 'utf8'))).toMatchObject({ stay: 0 })

    // A computer set up beside a copy of the folder holds no row, and reads the stay from the manifest.
    b.db.prepare('DELETE FROM shared_rooms').run()
    settleSharedNodes(b.db, b.folder)
    expect(sharedRoomOf(b.db, TRIP)?.stay).toBe(1)
    expect(a.notes).toEqual([])
    expect(b.notes).toEqual([])
  })

  it('makes a node the index holds as the person’s own a shared one, and its room is followed', async () => {
    const a = member({
      actor: testActor(ana, anaDesktop, 'Ana Lima', { devices: () => [anaLaptop.key] }),
      relay: relay.address,
      text: TRIP_WORKSPACE,
      clock: Date.now,
      roots,
    })
    members.push(a)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => a.service.peek(TRIP)?.state.seeded === true)
    const room = sharedRoomOf(a.db, TRIP)
    if (room === null) throw new Error('the share wrote no room')

    // Ana's laptop: an index built again from files written before the share, with the room the workspace's document gave it.
    const l = member({
      actor: testActor(ana, anaLaptop, 'Ana Lima', { holdsPersonKey: false }),
      relay: relay.address,
      text: TRIP_WORKSPACE,
      clock: Date.now,
      roots,
      writes: () => false,
    })
    members.push(l)
    l.db
      .prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at, owner, theirs) VALUES (?, ?, ?, ?, ?, 0)')
      .run(TRIP, room.room, room.relay, room.openedAt, room.owner)
    expect(isSharedNode(l.db, TRIP)).toBe(false)
    await l.service.settle()
    expect(isSharedNode(l.db, TRIP)).toBe(true)
    expect(l.db.prepare('SELECT block_id FROM shared_blocks WHERE node_id = ? ORDER BY 1').pluck().all(TRIP)).toEqual([TRIP, FERRY, PACK, MAPS])
    await until('the laptop holds the node’s document', () => l.service.peek(TRIP)?.state.stage === 'open')
    await until('the laptop holds the node’s key', () => {
      const seed = l.service.peek(TRIP)?.keys.node ?? null
      return seed !== null && publicKeyOf(seed) === room.room
    })
    expect(l.db.prepare('SELECT state FROM shared_nodes WHERE node_id = ?').pluck().get(TRIP)).toBe('open')
    expect(await l.service.joins()).toEqual([])
    // It writes no file of the folder: the computer that does writes the manifest.
    expect(existsSync(manifestOf(l))).toBe(false)
    expect(l.notes).toEqual([])
  })

  it('carries whose the node is to the person’s other computer through the workspace’s document', async () => {
    await withDevices((a, b) => {
      const node = createBlock(a.ctx, 'Trip to the coast', null, HOME_BLOCK_ID, positionAfterLast(a.ctx.db, HOME_BLOCK_ID)).block.id
      settled(a)
      exchange([a, b])
      expect(isTheirs(b.ctx.db, node)).toBe(false)
      // Bea shared the node with Ana, and Ana's first computer holds its room: whose it is goes in the same row.
      const room: SharedRoom = {
        room: 'cd'.repeat(32),
        relay: 'wss://relay.example',
        openedAt: '2026-12-30T09:00:00.000Z',
        owner: bea.key,
        theirs: true,
        stay: 3,
      }
      asSharing(a.ctx.db, () => moveHomeToShared(a.ctx, node, room))
      settled(a)
      expect(sharedCopyOf(a.ctx.db, node)).toEqual({ room: room.room, owner: bea.key, ended: false })

      // The second computer learns of the node from the document alone: no sharing service told it anything.
      exchange([a, b])
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(room)
      expect(sharedCopyOf(b.ctx.db, node)).toEqual({ room: room.room, owner: bea.key, ended: false })
      expect(isTheirs(b.ctx.db, node)).toBe(true)
    })
  })
})
