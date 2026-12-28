// A shared node's room in the index (`shared_rooms`, docs/plans/shared-node.md, D9, D11), as the sharing
// service reads and writes it: the manifest is written from the row by the computer that writes the files,
// whenever the role is there, and an index that names a room for a node it holds as the person's own takes the
// node as shared. The two computers of one person over a syncing folder are in `../shared-other-computer.test.ts`.
//
// Every name and every row is invented.

import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { publicKeyOf } from '@aleph/identity'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop, anaLaptop } from '../../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { sharedRoomOf } from '../db/shared-rows.js'
import { isSharedNode } from './rows.js'
import { FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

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
    expect(sharedRoomOf(a.db, TRIP)).toEqual({ room: state?.room, relay: relay.address, openedAt: state?.opened_at })
    // Another computer writes the files: this one writes no manifest (D11).
    await a.service.settle()
    expect(existsSync(manifestOf(a))).toBe(false)
    // The role comes here, and the next settle writes it from the row.
    writes = true
    await a.service.settle()
    expect(JSON.parse(readFileSync(manifestOf(a), 'utf8'))).toEqual({ v: 1, node: state?.room, relay: relay.address, opened_at: state?.opened_at })
    // A manifest that holds the row is read no more.
    rmSync(manifestOf(a))
    await a.service.settle()
    expect(existsSync(manifestOf(a))).toBe(false)
    expect(a.notes).toEqual([])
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
    l.db.prepare('INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES (?, ?, ?, ?)').run(TRIP, room.room, room.relay, room.openedAt)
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
})
