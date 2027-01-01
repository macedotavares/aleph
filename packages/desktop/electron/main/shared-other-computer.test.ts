// A person's other computer and a shared node, while both run (docs/plans/shared-node.md, D9, D11, D23, D26).
// Two sessions over two copies of one folder with a sync service between them, as two of Ana's computers are,
// each with its own app data and its own sharing service, and one relay over a real socket.
//
// A node shared on one computer reaches the other while it runs: the workspace's document carries the node's
// room, so the other computer holds the node in its index, follows the room and, since Ana owns the node, reads
// the node's key. The order the sync service brings the files in changes none of it. A node shared on the
// computer that doesn't write the files reaches the one that does, which writes `shared/<id>.org` and the
// manifest, and a third computer that opens a copy of the folder finds the room. A node Ana joined on one
// computer reaches the other in the place the first gave it.
//
// Every name and every row is invented.

import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeDeviceStatement, publicKeyOf } from '@aleph/identity'
import { SHARED_BLOCK_ID, sharedFile } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, present, type PublicKeyHex } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, type Device } from '../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../relay/src/test-support/relay.js'
import type { FolderSync } from '../../test-support/folder-sync.js'
import { acceptOn, ctxOf, requestOn, startComputer, twoSynced, until, type Computer, type Computers } from '../../test-support/shared-computers.js'
import { asWindow } from './ipc/graph-changed.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { createPlacement, movePlacement } from './services/placement-edits.js'
import { positionAfterLast } from './services/positions.js'
import { asSharing } from './services/shared-guard.js'
import { trashBlock } from './services/trash.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  NOTES,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  heading,
  member,
  quickWait,
  removeRoots,
  testActor,
  type Member,
} from './sharing/test-support.js'
import { HELD_STOP_MS } from './sharing/held-stop.js'
import { copyIdOf } from './sharing/kept-copy-id.js'
import { nodeDir } from './sharing/node-store.js'
import type { Wait } from './sharing/relay-client.js'
import { testInstance } from './sharing/test-instance.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

let root: string
let relay: TestRelay
let sync: FolderSync | null = null
const computers: Computer[] = []
const listeners: Array<() => void> = []
/** Another person's computers, each a sharing service over an index of its own, and their temporary folders. */
const others: Member[] = []
const roots: string[] = []

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'aleph-shared-other-'))
  relay = await startTestRelay()
})

afterEach(async () => {
  sync?.stop()
  sync = null
  for (const stop of listeners.splice(0)) stop()
  for (const one of computers.splice(0)) {
    await one.service.stop()
    one.session.close()
  }
  for (const one of others.splice(0)) await one.close()
  instance = undefined
  wait = undefined
  await relay.close()
  removeRoots(roots)
  rmSync(root, { recursive: true, force: true })
})

/** The instance Ana and Bea hold handles on, for the test that shares by handle. */
let instance: typeof fetch | undefined
/** The computers' timer, for the test that holds a stop until it takes it back. */
let wait: Wait | undefined
const all = (): Computers => ({
  root,
  relay: relay.address,
  person: ana,
  name: 'Ana Lima',
  made: computers,
  listeners,
  ...(instance === undefined ? {} : { instance }),
  ...(wait === undefined ? {} : { wait }),
})

/** A computer of Ana's over the copy of the folder in `dir`, signing as `device`. */
const computer = (name: string, dir: string, device: Device, options: Parameters<typeof testActor>[3] = {}): Promise<Computer> =>
  startComputer(all(), name, dir, device, options)

/** Whether `one` holds the node in its index as a shared node, with every row under it. */
function holdsShared(one: Computer): boolean {
  const { db } = ctxOf(one)
  const shared = db.prepare('SELECT block_id FROM shared_blocks WHERE node_id = ? ORDER BY 1').pluck().all(TRIP) as string[]
  return [TRIP, FERRY, PACK, MAPS].every((id) => shared.includes(id))
}

/** Whether `one` holds the node's key, and that it is the key the room is named for. */
function holdsNodeKey(one: Computer, room: PublicKeyHex): boolean {
  const seed = one.service.peek(TRIP)?.keys.node ?? null
  return seed !== null && publicKeyOf(seed) === room
}

/** A third computer of Ana's, invented beside the relay's parties: its key, and Ana's statement that it signs as her. */
const anaTablet: Device = (() => {
  const seed = new Uint8Array(createHash('sha256').update('aleph desktop test device: the tablet', 'utf8').digest())
  const key = publicKeyOf(seed)
  return { seed, key, person: ana.key, proof: { device: key, statement: makeDeviceStatement(ana.seed, key, Date.parse('2026-12-01T09:00:00Z')) } }
})()

/** The rows `one` holds under `parent`, out of the Trash, in order, as their texts. */
const under = (one: Computer, parent: string): string[] =>
  ctxOf(one)
    .db.prepare(
      'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid',
    )
    .pluck()
    .all(parent) as string[]
/** The blocks of the shared node as `one` holds them, as their texts in order. */
const sharedTexts = (one: Computer): string[] =>
  ctxOf(one)
    .db.prepare('SELECT b.content FROM shared_blocks s JOIN blocks b ON b.id = s.block_id WHERE s.node_id = ? ORDER BY b.content')
    .pluck()
    .all(TRIP) as string[]
const addOn = (one: Computer, parent: string, words: string): string =>
  asWindow(1, () => createBlock(ctxOf(one), words, null, parent, positionAfterLast(ctxOf(one).db, parent)).block.id)
const moveOn = (one: Computer, id: string, parent: string): void => {
  const place = ctxOf(one).db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(id) as string
  asWindow(1, () => movePlacement(ctxOf(one), place, parent, positionAfterLast(ctxOf(one).db, parent)))
}
const text = (one: Computer, id: string) => ctxOf(one).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const typeOn = (one: Computer, id: string, words: string) => asWindow(1, () => updateBlock(ctxOf(one), id, words, null))
const manifest = (id: string) => join('.aleph', 'shared', `${id}.json`)

/** What the sync service holds back while the first computer shares, each order released whole after the wait. */
const ORDERS: ReadonlyArray<readonly [name: string, held: (path: string) => boolean]> = [
  ['everything together', () => false],
  ['the manifest last', (path) => path === manifest(TRIP).replaceAll('\\', '/')],
  ['the manifest first', (path) => !path.startsWith('.aleph/shared/')],
  ['the node’s file last', (path) => path === sharedFile(TRIP)],
  ['the other computer’s log last', (path) => path.startsWith('.aleph/devices/')],
]

/** Two computers of Ana's over two copies of the folder: the desktop writes the files, and the laptop runs beside it. */
async function twoComputers(
  laptopHoldsPersonKey = false,
  workspace = TRIP_WORKSPACE,
): Promise<{ desktop: Computer; laptop: Computer; dirs: readonly [string, string] }> {
  const made = await twoSynced(all(), workspace, [
    [anaDesktop, { devices: () => [anaLaptop.key, anaTablet.key] }],
    [anaLaptop, { holdsPersonKey: laptopHoldsPersonKey, devices: () => [anaDesktop.key, anaTablet.key] }],
  ])
  const { desktop, laptop, dirs } = made
  sync = made.sync
  // Ana types on the desktop, which makes it the computer that writes the files.
  typeOn(desktop, NOTES, 'Notes for the trip')
  await until('the desktop writes the files', () => desktop.session.writesFiles() && !laptop.session.writesFiles())
  await until('the laptop holds what the desktop typed', () => text(laptop, NOTES) === 'Notes for the trip')
  return { desktop, laptop, dirs }
}

describe('a node shared on one of a person’s computers while another runs', () => {
  for (const [order, held] of ORDERS) {
    it(`reaches the running computer, which follows the room and reads the node’s key: ${order}`, async () => {
      const { desktop, laptop, dirs } = await twoComputers()
      present(sync).held = held
      expect(await desktop.service.share(TRIP)).toEqual({ ok: true })
      const room = desktop.service.peek(TRIP)?.state.room ?? ''
      // The desktop writes the node's file and its manifest, as the computer that writes the files.
      await until(
        'the desktop wrote the node’s file and its manifest',
        () => existsSync(join(dirs[0], sharedFile(TRIP))) && existsSync(join(dirs[0], manifest(TRIP))),
      )
      await until('the relay holds the node’s rows', () => desktop.service.peek(TRIP)?.state.seeded === true)
      // What the service held back crosses now.
      const released = performance.now()
      present(sync).held = () => false
      await until('the laptop’s index holds the shared node', () => holdsShared(laptop))
      await until('the laptop holds the node’s document', () => laptop.service.peek(TRIP)?.state.stage === 'open')
      await until('the laptop holds the node’s key', () => holdsNodeKey(laptop, room))
      const took = performance.now() - released
      // The folder's poll is 5 s and the sync stand-in's step 0.1 s: the laptop holds the node well inside two polls.
      expect(took).toBeLessThan(10_000)
      expect((await laptop.service.nodes())[0]).toMatchObject({ node: TRIP, owner: ana.key, role: 'edit', opened: true })
      expect(await laptop.service.joins()).toEqual([])
      // Every row is there once, under the node, on both computers, and the laptop's copy of the folder holds both files.
      for (const one of [desktop, laptop]) {
        expect([TRIP, FERRY, PACK, MAPS].map((id) => text(one, id))).toEqual(['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map'])
        expect(ctxOf(one).db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Book the ferry')).toBe(1)
      }
      await until('the laptop’s folder holds both files', () => existsSync(join(dirs[1], sharedFile(TRIP))) && existsSync(join(dirs[1], manifest(TRIP))))
      expect(readFileSync(join(dirs[1], sharedFile(TRIP)), 'utf8')).toContain('Book the ferry')
      expect(desktop.notes).toEqual([])
      expect(laptop.notes).toEqual([])
    }, 90_000)
  }

  // docs/plans/private-rows.md, decision 4: a place made before the node's home would make the shared list its oldest one,
  // which is where a node's text is written and sent from.
  it('keeps a node of Ana’s out of the shared node when the shared list names it before her workspace brings it', async () => {
    const { desktop, laptop } = await twoComputers()
    expect(await desktop.service.share(TRIP)).toEqual({ ok: true })
    await until('the laptop holds the node’s document', () => laptop.service.peek(TRIP)?.state.stage === 'open' && holdsShared(laptop))
    // The folder is out of reach: the laptop hears of the clone through the relay alone.
    present(sync).up = false
    const safe = addOn(desktop, NOTES, 'The safe’s number')
    // The guard keeps a clone out of a node once it is shared, and the place travels the same way as one made before.
    asWindow(1, () => asSharing(ctxOf(desktop).db, () => createPlacement(ctxOf(desktop), safe, TRIP, positionAfterLast(ctxOf(desktop).db, TRIP))))
    const privates = (): unknown[] => ctxOf(laptop).db.prepare('SELECT parent_id, block_id FROM private_places').all()
    await until('the laptop keeps a private place for it', () => privates().length === 1)
    expect(privates()).toEqual([{ parent_id: TRIP, block_id: safe }])
    // An edit of the list on the laptop meanwhile leaves the clone in it.
    addOn(laptop, TRIP, 'Check the tide')
    await until('the desktop holds the laptop’s row', () => under(desktop, TRIP).includes('Check the tide'))
    expect(under(desktop, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'The safe’s number', 'Check the tide'])
    present(sync).up = true
    await until('the laptop shows the node where it stands', () => under(laptop, TRIP).includes('The safe’s number'))
    expect(under(laptop, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'The safe’s number', 'Check the tide'])
    expect(privates()).toEqual([])
    for (const one of [desktop, laptop]) {
      expect(one.service.peek(TRIP)?.document.has(safe)).toBe(false)
      expect(sharedTexts(one)).not.toContain('The safe’s number')
    }
  }, 90_000)

  it('takes the rows as they stood when the node was shared, when the edits before the share arrive with it', async () => {
    const { desktop, laptop } = await twoComputers()
    const old = addOn(desktop, TRIP, 'Last year’s plan')
    const blank = addOn(desktop, TRIP, '')
    await until('the laptop holds the rows the desktop made', () => text(laptop, old) === 'Last year’s plan' && text(laptop, blank) === '')
    // The laptop is out of reach while Ana works on the desktop: she deletes a row, retypes one, adds one, moves one out, then shares.
    present(sync).up = false
    asWindow(1, () => {
      trashBlock(ctxOf(desktop), old)
      // An empty row never reaches the Trash: it goes for good.
      trashBlock(ctxOf(desktop), blank)
    })
    expect(text(desktop, blank)).toBeUndefined()
    typeOn(desktop, FERRY, 'Book the night ferry')
    const tickets = addOn(desktop, TRIP, 'Print the tickets')
    moveOn(desktop, PACK, NOTES)
    expect(await desktop.service.share(TRIP)).toEqual({ ok: true })
    const room = desktop.service.peek(TRIP)?.state.room ?? ''
    await until('the relay holds the node’s rows', () => desktop.service.peek(TRIP)?.state.seeded === true)
    expect(under(desktop, TRIP)).toEqual(['Book the night ferry', 'Print the tickets'])
    expect(under(laptop, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Last year’s plan', ''])
    // Everything reaches the laptop in one go.
    present(sync).up = true
    await until('the laptop holds the node’s key', () => holdsNodeKey(laptop, room))
    await until('the laptop holds the node’s rows as the desktop does', () => JSON.stringify(under(laptop, TRIP)) === JSON.stringify(under(desktop, TRIP)))
    expect(text(laptop, tickets)).toBe('Print the tickets')
    for (const one of [desktop, laptop]) {
      expect(sharedTexts(one)).toEqual(['Book the night ferry', 'Print the tickets', 'Trip plan'])
      // The row moved out before the share is the workspace's own, with the row under it.
      expect(under(one, NOTES)).toEqual(['Pack the maps'])
      expect(under(one, PACK)).toEqual(['The harbour map'])
      // The row deleted before the share is in the Trash, and no block of the shared node.
      expect(ctxOf(one).db.prepare('SELECT count(*) FROM trash WHERE block_id = ?').pluck().get(old)).toBe(1)
      // The row that went for good before the share is in neither index.
      expect(text(one, blank)).toBeUndefined()
    }
    expect(desktop.notes).toEqual([])
    expect(laptop.notes).toEqual([])
  }, 90_000)

  it('keeps a row made on the other computer while the node was being shared, as the workspace’s own', async () => {
    const { desktop, laptop } = await twoComputers()
    present(sync).up = false
    const stamps = addOn(laptop, TRIP, 'Buy the stamps')
    expect(await desktop.service.share(TRIP)).toEqual({ ok: true })
    const room = desktop.service.peek(TRIP)?.state.room ?? ''
    await until('the relay holds the node’s rows', () => desktop.service.peek(TRIP)?.state.seeded === true)
    present(sync).up = true
    await until('the laptop holds the node’s key', () => holdsNodeKey(laptop, room))
    await until('the desktop holds the laptop’s row', () => text(desktop, stamps) === 'Buy the stamps')
    for (const one of [desktop, laptop]) {
      // The node holds what it held when it was shared, and the row is no part of it. It is still in the workspace, once.
      expect(sharedTexts(one)).toEqual(['Book the ferry', 'Pack the maps', 'The harbour map', 'Trip plan'])
      expect(under(one, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
      expect(ctxOf(one).db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Buy the stamps')).toBe(1)
      // It is filed in the Library, as a row a merge leaves standing nowhere is.
      const places = (): unknown[] => ctxOf(one).db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(stamps)
      await until(
        `the row is filed in the Library on ${one === desktop ? 'the desktop' : 'the laptop'}`,
        () => JSON.stringify(places()) === JSON.stringify([LIBRARY_BLOCK_ID]),
      )
    }
    expect(desktop.notes).toEqual([])
    expect(laptop.notes).toEqual([])
  }, 90_000)
})

describe('a node shared on the computer that doesn’t write the files', () => {
  it('reaches the computer that does, which writes the node’s file and its manifest, and a third computer finds the room', async () => {
    const { desktop, laptop, dirs } = await twoComputers(true)
    expect(laptop.session.writesFiles()).toBe(false)
    expect(await laptop.service.share(TRIP)).toEqual({ ok: true })
    const state = present(laptop.service.peek(TRIP)).state
    // Sharing a node moves no role: the desktop still writes the files, and it writes both.
    await until(
      'the desktop wrote the node’s file and its manifest',
      () => existsSync(join(dirs[0], sharedFile(TRIP))) && existsSync(join(dirs[0], manifest(TRIP))),
    )
    expect(desktop.session.writesFiles()).toBe(true)
    expect(laptop.session.writesFiles()).toBe(false)
    expect(JSON.parse(readFileSync(join(dirs[0], manifest(TRIP)), 'utf8'))).toEqual({
      v: 1,
      node: state.room,
      relay: relay.address,
      opened_at: state.opened_at,
      stay: 0,
    })
    await until('the node’s file holds its rows', () => readFileSync(join(dirs[0], sharedFile(TRIP)), 'utf8').includes('The harbour map'))
    await until('the home file holds a link line in the node’s place', () => !readFileSync(join(dirs[0], 'home.org'), 'utf8').includes('Book the ferry'))
    expect(readFileSync(join(dirs[0], 'home.org'), 'utf8')).toContain(`[[id:${TRIP}]`)
    // The desktop follows the room and holds the node's key, as an owner's other computer.
    await until('the desktop holds the node’s document', () => desktop.service.peek(TRIP)?.state.stage === 'open')
    await until('the desktop holds the node’s key', () => holdsNodeKey(desktop, state.room))
    expect(holdsShared(desktop)).toBe(true)
    await until('the laptop’s folder holds both files', () => existsSync(join(dirs[1], sharedFile(TRIP))) && existsSync(join(dirs[1], manifest(TRIP))))

    // A third computer of Ana's opens a copy of the folder as the desktop wrote it.
    desktop.session.flush()
    const copy = join(root, 'copy-c')
    cpSync(dirs[0], copy, { recursive: true })
    const tablet = await computer('tablet', copy, anaTablet, { holdsPersonKey: false, devices: () => [anaDesktop.key, anaLaptop.key] })
    await until('the tablet holds the node’s document', () => tablet.service.peek(TRIP)?.state.stage === 'open')
    await until('the tablet holds the node’s key', () => holdsNodeKey(tablet, state.room))
    expect((await tablet.service.nodes())[0]).toMatchObject({ node: TRIP, owner: ana.key, role: 'edit', opened: true })
    expect([TRIP, FERRY, PACK, MAPS].map((id) => text(tablet, id))).toEqual(['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map'])
    for (const one of [desktop, laptop, tablet]) expect(one.notes).toEqual([])
  }, 90_000)
})

describe('a node a person joined on one of their computers', () => {
  it('reaches their other computer while it runs, in the place the first gave it', async () => {
    const { desktop, laptop } = await twoComputers(true, EMPTY_WORKSPACE + heading(3, 'Notes', NOTES))
    // Bea shares her trip plan and sends Ana a link.
    const b = member({ actor: testActor(bea, beaLaptop, 'Bea Nunes'), relay: relay.address, text: TRIP_WORKSPACE, clock: Date.now, roots })
    others.push(b)
    expect(await b.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => b.service.peek(TRIP)?.state.seeded === true)
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    // Ana pastes it on her desktop: the node lands under the Shared node alone, in no place (docs/plans/network.md, rule 13).
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    await until('the desktop holds the node', () => holdsShared(desktop))
    const places = (one: Computer): string[] =>
      ctxOf(one).db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(TRIP) as string[]
    expect(places(desktop)).toEqual([SHARED_BLOCK_ID])
    // Her laptop follows the room on its own and makes the rows from the node's document, in no place either.
    await until('the laptop holds the node', () => holdsShared(laptop))
    await until('the laptop holds the node’s document', () => laptop.service.peek(TRIP)?.state.stage === 'open')
    expect(places(laptop)).toEqual([SHARED_BLOCK_ID])
    // She places it under her Notes on the desktop, and the laptop places it there too.
    asWindow(1, () => createPlacement(ctxOf(desktop), TRIP, NOTES, positionAfterLast(ctxOf(desktop).db, NOTES)))
    expect(places(desktop)).toEqual([NOTES, SHARED_BLOCK_ID].sort())
    await until('the laptop places the node where the desktop did', () => JSON.stringify(places(laptop)) === JSON.stringify(places(desktop)))
    expect((await laptop.service.nodes())[0]).toMatchObject({ node: TRIP, owner: bea.key, role: 'edit', opened: true })
    // It asked nobody to join: Ana was a member already.
    expect(await laptop.service.joins()).toEqual([])
    for (const one of [desktop, laptop]) {
      expect([TRIP, FERRY, PACK, MAPS].map((id) => text(one, id))).toEqual(['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map'])
      expect(one.notes).toEqual([])
    }
    expect(b.notes).toEqual([])
  }, 90_000)

  it('shared with their handle, waits in their inbox for both, and opens on the other once they accept on one', async () => {
    const held = testInstance([
      { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
      { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Nunes' },
    ])
    instance = held.fetch
    const { desktop, laptop } = await twoComputers(true, EMPTY_WORKSPACE + heading(3, 'Notes', NOTES))
    const b = member({ actor: testActor(bea, beaLaptop, 'Bea Nunes'), relay: relay.address, text: TRIP_WORKSPACE, clock: Date.now, roots, instance: held })
    others.push(b)
    expect(await b.service.network({ do: 'find', typed: '@ana' })).toMatchObject({ ok: true })
    expect(await b.service.network({ do: 'share', node: TRIP, person: ana.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    // Both read the request from the invitation: neither holds anything of the node.
    for (const one of [desktop, laptop]) {
      expect(await requestOn(one)).toMatchObject({ node: TRIP, title: 'Trip plan', from: { person: bea.key, known: false } })
      expect(one.service.peek(TRIP)).toBeNull()
      expect(text(one, TRIP)).toBeUndefined()
    }
    expect(await acceptOn(desktop, await requestOn(desktop))).toEqual({ ok: true, node: TRIP })
    await until('the laptop holds the node', () => laptop.service.peek(TRIP)?.state.stage === 'open' && holdsShared(laptop))
    expect((await laptop.service.state()).requests).toEqual([])
    // The invitation is deleted from Ana's inbox, and taken back whole once Bea's Aleph reads the yes.
    await until('Ana’s inbox holds nothing of it', () => held.inbox(ana.key).length === 0)
    // Bea reads the yes in the room's log, where either of Ana's computers put it, for the grant that named her.
    await until(
      'Bea reads that Ana has the node',
      () =>
        b.service
          .peek(TRIP)
          ?.roster()
          ?.members.find((one) => one.person === ana.key)?.accepted === true,
    )
    expect((await b.service.nodes())[0]?.members.find((one) => one.person === ana.key)?.waiting).toBeUndefined()
    const accepts = present(b.service.peek(TRIP)).state.controls.flatMap(({ control }) => ('accept' in control ? [control.accept] : []))
    expect(new Set(accepts.map(({ person, grant }) => `${person} ${grant}`))).toEqual(new Set([`${ana.key} 1`]))
    for (const one of [desktop, laptop]) {
      expect(sharedTexts(one)).toEqual(['Book the ferry', 'Pack the maps', 'The harbour map', 'Trip plan'])
      expect(one.notes).toEqual([])
    }
    expect(b.notes).toEqual([])
  }, 90_000)
})

describe('a node its owner stops sharing on one computer while another runs', () => {
  /** How `one` holds the trip plan: what its index keeps of the sharing, its places, and whether a document of it runs. */
  const held = (one: Computer): { shared: number; places: string[]; trashed: boolean; live: boolean; files: boolean } => {
    const { db } = ctxOf(one)
    const count = (table: string): number => db.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number
    return {
      shared: count('shared_nodes') + count('shared_rooms') + count('shared_blocks'),
      places: db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(TRIP) as string[],
      trashed: db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(TRIP) !== undefined,
      live: one.service.peek(TRIP) !== null,
      files: existsSync(nodeDir(present(ctxOf(one).indexDir), TRIP)),
    }
  }
  const TEXTS = ['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map']
  const texts = (one: Computer): Array<string | undefined> => [TRIP, FERRY, PACK, MAPS].map((id) => text(one, id))

  /** Ana's two computers with the trip plan shared from the desktop, and the laptop holding its document and its key. */
  async function shared(): Promise<{ desktop: Computer; laptop: Computer; dirs: readonly [string, string] }> {
    const made = await twoComputers()
    const { desktop, laptop } = made
    expect(await desktop.service.share(TRIP)).toEqual({ ok: true })
    const room = desktop.service.peek(TRIP)?.state.room ?? ''
    await until('the laptop’s index holds the shared node', () => holdsShared(laptop))
    await until('the laptop holds the node’s document and its key', () => laptop.service.peek(TRIP)?.state.stage === 'open' && holdsNodeKey(laptop, room))
    return made
  }

  it('is the person’s own again on both, with every row, and what is typed after crosses as any row’s does', async () => {
    const { desktop, laptop, dirs } = await shared()
    expect(await desktop.service.network({ do: 'stop', node: TRIP })).toMatchObject({ ok: true })
    const own = held(desktop)
    expect(own).toMatchObject({ shared: 0, trashed: false, live: false, files: false })
    expect(own.places).toHaveLength(1)
    await until('the laptop holds the node as Ana’s own, and lets its document go', () => JSON.stringify(held(laptop)) === JSON.stringify(own))
    typeOn(desktop, FERRY, 'Book the early ferry')
    await until('the laptop reads the desktop’s words', () => text(laptop, FERRY) === 'Book the early ferry')
    typeOn(laptop, PACK, 'Pack the tide tables')
    await until('the desktop reads the laptop’s words', () => text(desktop, PACK) === 'Pack the tide tables')
    // And it stays so: past the folder's next polls, no computer has taken a row away.
    await new Promise((done) => setTimeout(done, 12_000))
    for (const one of [desktop, laptop]) {
      expect(texts(one)).toEqual(['Trip plan', 'Book the early ferry', 'Pack the tide tables', 'The harbour map'])
      expect(held(one)).toEqual(own)
      expect(one.notes).toEqual([])
    }
    for (const dir of dirs) {
      expect(readFileSync(join(dir, 'home.org'), 'utf8')).toContain('Book the early ferry')
      expect(existsSync(join(dir, sharedFile(TRIP)))).toBe(false)
      expect(existsSync(join(dir, manifest(TRIP)))).toBe(false)
    }
    // Shared again, as an undo of the stop does, it reaches the laptop as a node shared for the first time does.
    expect(await desktop.service.share(TRIP)).toEqual({ ok: true })
    const room = desktop.service.peek(TRIP)?.state.room ?? ''
    await until('the laptop’s index holds the shared node again', () => holdsShared(laptop))
    await until('the laptop holds the node’s document and its new key', () => laptop.service.peek(TRIP)?.state.stage === 'open' && holdsNodeKey(laptop, room))
    for (const one of [desktop, laptop]) expect(texts(one)).toEqual(['Trip plan', 'Book the early ferry', 'Pack the tide tables', 'The harbour map'])
  }, 180_000)

  it('is the person’s own on a computer that was off through the stop, which opens no document of it at its start', async () => {
    const { desktop, laptop, dirs } = await shared()
    const { actor } = laptop
    computers.splice(computers.indexOf(laptop), 1)
    await laptop.service.stop()
    laptop.session.close()
    expect(await desktop.service.network({ do: 'stop', node: TRIP })).toMatchObject({ ok: true })
    const own = held(desktop)
    typeOn(desktop, FERRY, 'Book the early ferry')
    await until('the desktop’s file holds the node as Ana’s own', () => readFileSync(join(dirs[0], 'home.org'), 'utf8').includes('Book the early ferry'))
    await until('the laptop’s copy of the folder holds it too', () => readFileSync(join(dirs[1], 'home.org'), 'utf8').includes('Book the early ferry'))
    const again = await startComputer(all(), 'laptop', dirs[1], anaLaptop, { holdsPersonKey: false, devices: () => [anaDesktop.key, anaTablet.key] }, actor)
    await again.service.settle()
    await until('the laptop holds the node as Ana’s own', () => JSON.stringify(held(again)) === JSON.stringify(own))
    expect(texts(again)).toEqual(['Trip plan', 'Book the early ferry', 'Pack the maps', 'The harbour map'])
    typeOn(again, PACK, 'Pack the tide tables')
    await until('the desktop reads the laptop’s words', () => text(desktop, PACK) === 'Pack the tide tables')
    expect(held(desktop)).toEqual(own)
    expect(again.notes).toEqual([])
  }, 120_000)

  it('taken back by an Undo inside its notice, after the laptop let the node go, is followed by the laptop again in its own room', async () => {
    // The notice holds until the test takes the stop back: every other wait passes in a fiftieth of its time.
    wait = (ms, then) => (ms === HELD_STOP_MS ? () => undefined : quickWait(ms, then))
    const { desktop, laptop } = await shared()
    const room = desktop.service.peek(TRIP)?.state.room ?? ''
    expect(await desktop.service.network({ do: 'stop', node: TRIP, hold: true })).toMatchObject({ ok: true })
    await until('the laptop holds the node as Ana’s own, and lets its document go', () => held(laptop).shared === 0 && !held(laptop).live)
    expect(await desktop.service.network({ do: 'take-back-stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(desktop.service.peek(TRIP)?.state.room).toBe(room)
    await until('the laptop’s index holds the shared node again', () => holdsShared(laptop))
    await until('the laptop follows the same room, with the node’s key', () => laptop.service.peek(TRIP)?.state.stage === 'open' && holdsNodeKey(laptop, room))
    typeOn(desktop, FERRY, 'Book the early ferry')
    await until('the laptop reads the desktop’s words', () => text(laptop, FERRY) === 'Book the early ferry')
    for (const one of [desktop, laptop]) {
      expect(held(one)).toMatchObject({ trashed: false, live: true, files: true })
      expect(one.notes).toEqual([])
    }
  }, 120_000)

  it('is in the Trash on both when the stop was a delete, with every row under it', async () => {
    const { desktop, laptop } = await shared()
    expect(await desktop.service.network({ do: 'stop', node: TRIP, trash: true })).toMatchObject({ ok: true })
    const gone = held(desktop)
    expect(gone).toMatchObject({ shared: 0, trashed: true, live: false, files: false })
    await until('the laptop holds the node in its Trash, and lets its document go', () => JSON.stringify(held(laptop)) === JSON.stringify(gone))
    await new Promise((done) => setTimeout(done, 12_000))
    for (const one of [desktop, laptop]) {
      expect(texts(one)).toEqual(TEXTS)
      expect(held(one)).toEqual(gone)
      expect(one.notes).toEqual([])
    }
  }, 120_000)
})

describe('a node a person joined that holds a node they don’t have', () => {
  // The session's own triggers hear every write here, as in the app (docs/plans/private-rows.md).
  it('keeps its place on both of their computers', async () => {
    const { desktop, laptop } = await twoComputers(true, EMPTY_WORKSPACE + heading(3, 'Notes', NOTES))
    const b = member({ actor: testActor(bea, beaLaptop, 'Bea Nunes'), relay: relay.address, text: TRIP_WORKSPACE, clock: Date.now, roots })
    others.push(b)
    const safe = createBlock(b.ctx, 'The safe’s number', null, NOTES, positionAfterLast(b.db, NOTES)).block.id
    createPlacement(b.ctx, safe, TRIP, positionAfterLast(b.db, TRIP))
    // A row of the trip plan names it too: a name alone files a node in the Library, and there is no node here to file.
    updateBlock(b.ctx, FERRY, `Book the ferry, see [[id:${safe}][The safe’s number]]`, null)
    expect(await b.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => b.service.peek(TRIP)?.state.seeded === true)
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    const privates = (one: Computer): unknown[] => ctxOf(one).db.prepare('SELECT parent_id, block_id FROM private_places').all()
    await until('the desktop holds the node', () => holdsShared(desktop))
    expect(privates(desktop)).toEqual([{ parent_id: TRIP, block_id: safe }])
    await until('the laptop holds the node', () => holdsShared(laptop))
    await until('the laptop keeps the private place', () => privates(laptop).length === 1)
    for (const one of [desktop, laptop]) {
      expect(text(one, safe)).toBeUndefined()
      expect(one.notes).toEqual([])
    }
    expect(under(laptop, TRIP)).toHaveLength(2)
    // The files hold the node once it is placed.
    asWindow(1, () => createPlacement(ctxOf(desktop), TRIP, NOTES, positionAfterLast(ctxOf(desktop).db, NOTES)))
    const file = join(desktop.dir, sharedFile(TRIP))
    await until('the file holds its line', () => existsSync(file) && readFileSync(file, 'utf8').includes(`[[id:${safe}][private node]]`))
  }, 90_000)
})

describe('a node someone else shared, which ends for the person while two of their computers run', () => {
  /**
   * Ana's two computers holding Bea's trip plan, joined on the desktop by a link and followed by the laptop, each with its
   * document. The node lands in no place (docs/plans/network.md, rule 13): unless told otherwise, Ana places it on her
   * Home on the desktop, and the laptop takes that place.
   */
  async function joinedOnBoth({ prepare = () => {}, placed = true }: { prepare?: (owner: Member) => void; placed?: boolean } = {}): Promise<{
    desktop: Computer
    laptop: Computer
    b: Member
    room: string
  }> {
    const { desktop, laptop } = await twoComputers(true, EMPTY_WORKSPACE + heading(3, 'Notes', NOTES))
    const b = member({ actor: testActor(bea, beaLaptop, 'Bea Nunes'), relay: relay.address, text: TRIP_WORKSPACE, clock: Date.now, roots })
    others.push(b)
    prepare(b)
    expect(await b.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => b.service.peek(TRIP)?.state.seeded === true)
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    await until('the desktop holds the node', () => holdsShared(desktop))
    await until('the laptop holds the node and its document', () => holdsShared(laptop) && laptop.service.peek(TRIP)?.state.stage === 'open')
    if (placed) asWindow(1, () => createPlacement(ctxOf(desktop), TRIP, HOME_BLOCK_ID, positionAfterLast(ctxOf(desktop).db, HOME_BLOCK_ID)))
    await until('the laptop holds the place the desktop gave the node', () => JSON.stringify(parentsOf(laptop)) === JSON.stringify(parentsOf(desktop)))
    return { desktop, laptop, b, room: present(b.service.peek(TRIP)).state.room }
  }

  const parentsOf = (one: Computer): string[] =>
    ctxOf(one).db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(TRIP) as string[]
  /** What `one` still holds of the shared node: its rows, its row in `shared_nodes` and its room. */
  const sharedLeft = (one: Computer): number =>
    ctxOf(one)
      .db.prepare('SELECT (SELECT count(*) FROM shared_blocks) + (SELECT count(*) FROM shared_nodes) + (SELECT count(*) FROM shared_rooms)')
      .pluck()
      .get() as number
  const parents = (one: Computer, id: string): string[] =>
    ctxOf(one).db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(id) as string[]
  /** How many rows `one` holds with each of the trip plan's texts, and how many places a block of the copy has under one parent more than once. */
  const twice = (one: Computer, ids: readonly string[]): { texts: number[]; places: number } => {
    const { db } = ctxOf(one)
    const texts = ['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map'].map(
      (words) => db.prepare('SELECT count(*) FROM blocks WHERE content LIKE ?').pluck().get(`%${words}`) as number,
    )
    const places = db
      .prepare(
        'SELECT count(*) FROM (SELECT block_id, parent_id FROM placements WHERE block_id IN (SELECT value FROM json_each(?)) GROUP BY block_id, parent_id HAVING count(*) > 1)',
      )
      .pluck()
      .get(JSON.stringify(ids)) as number
    return { texts, places }
  }

  it('heard apart on each, makes one copy under the same ids, each row once and in order, once the logs meet', async () => {
    const { desktop, laptop, b, room } = await joinedOnBoth()
    const id = (old: string): string => copyIdOf(room, 1, old)
    const ids = [TRIP, FERRY, PACK, MAPS].map(id)
    present(sync).up = false
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    for (const [name, one] of [
      ['desktop', desktop],
      ['laptop', laptop],
    ] as const)
      await until(`the ${name} made the copy`, () => text(one, id(TRIP)) === 'Trip plan' && sharedLeft(one) === 0 && one.service.peek(TRIP) === null)
    const place = parents(desktop, id(TRIP))
    expect(place).toEqual([HOME_BLOCK_ID])
    present(sync).up = true
    // Each takes the other's log, past the folder's next polls.
    await new Promise((done) => setTimeout(done, 12_000))
    for (const one of [desktop, laptop]) {
      expect(twice(one, ids)).toEqual({ texts: [1, 1, 1, 1], places: 0 })
      expect(parents(one, id(TRIP))).toEqual(place)
      expect(under(one, id(TRIP))).toEqual(['Book the ferry', 'Pack the maps'])
      expect(under(one, id(PACK))).toEqual(['The harbour map'])
      expect(sharedLeft(one)).toBe(0)
      expect(one.notes).toEqual([])
    }
  }, 120_000)

  // A join places each list entry the document marks `r` whose block the person holds (`placeLinks`), and each computer
  // gives that place an id of its own, so the places the two copies make from it have ids that differ too. The
  // workspace's document keeps a place by its block, so the two still read as one. The owner here lists their "Notes"
  // under the id Ana's own "Notes" has: a line to a node of hers in a node she can't place one into herself.
  it('holds a node of her own that the node lists under the copy’s row once, where each computer’s join placed it', async () => {
    const { desktop, laptop, b, room } = await joinedOnBoth({
      prepare: (owner) => {
        createPlacement(owner.ctx, NOTES, FERRY, positionAfterLast(owner.db, FERRY))
      },
    })
    const placeOn = (one: Computer): unknown =>
      ctxOf(one).db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(NOTES, FERRY)
    for (const one of [desktop, laptop]) await until('her join placed her node in the shared node', () => placeOn(one) !== undefined)
    expect(placeOn(desktop)).not.toBe(placeOn(laptop))
    const ferry = copyIdOf(room, 1, FERRY)
    present(sync).up = false
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    for (const one of [desktop, laptop]) await until('each made the copy apart', () => text(one, ferry) === 'Book the ferry' && sharedLeft(one) === 0)
    for (const one of [desktop, laptop]) expect(under(one, ferry)).toEqual(['Notes for the trip'])
    present(sync).up = true
    // Each takes the other's log, past the folder's next polls.
    await new Promise((done) => setTimeout(done, 12_000))
    for (const one of [desktop, laptop]) {
      expect(under(one, ferry)).toEqual(['Notes for the trip'])
      expect(parents(one, NOTES).filter((parent) => parent === ferry)).toEqual([ferry])
      expect(one.notes).toEqual([])
    }
  }, 120_000)

  it('left on one computer, makes the copy on both and tells her on neither', async () => {
    const { desktop, laptop, room } = await joinedOnBoth()
    const id = (old: string): string => copyIdOf(room, 1, old)
    // The folder's sync is held back, so the laptop learns of it from the relay's leave.
    present(sync).up = false
    expect(await desktop.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP, copy: id(TRIP) })
    await until('the laptop made the copy', () => text(laptop, id(TRIP)) === 'Trip plan' && sharedLeft(laptop) === 0 && laptop.service.peek(TRIP) === null)
    expect((await desktop.service.state()).ended).toEqual([])
    expect((await laptop.service.state()).ended).toEqual([])
  }, 120_000)

  it('made on one, edited there, and taken by the other from its log while it can’t reach the relay: the edit stands and the other’s own link names the copy', async () => {
    const { desktop, laptop, b, room } = await joinedOnBoth()
    const id = (old: string): string => copyIdOf(room, 1, old)
    present(sync).up = false
    laptop.offline()
    // A row only the laptop holds, which links to a row of the node.
    const mine = addOn(laptop, NOTES, `Before we go: [[id:${FERRY}][Book the ferry]]`)
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    await until('the desktop made the copy', () => text(desktop, id(FERRY)) === 'Book the ferry' && sharedLeft(desktop) === 0)
    typeOn(desktop, id(FERRY), 'Book the night ferry')
    expect(laptop.service.peek(TRIP)?.state.stage).toBe('open')
    present(sync).up = true
    await until('the laptop let the node go and holds the copy', () => sharedLeft(laptop) === 0 && laptop.service.peek(TRIP) === null, 30_000)
    const linked = `Before we go: [[id:${id(FERRY)}][Book the ferry]]`
    await until('the laptop’s link names the copy’s row', () => text(laptop, mine) === linked)
    await until('the desktop holds the laptop’s link as it names the copy', () => text(desktop, mine) === linked, 30_000)
    for (const one of [desktop, laptop]) {
      expect(text(one, id(FERRY))).toBe('Book the night ferry')
      expect(twice(one, [TRIP, FERRY, PACK, MAPS].map(id)).places).toBe(0)
      expect(ctxOf(one).db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Book the night ferry')).toBe(1)
      expect(sharedLeft(one)).toBe(0)
    }
  }, 120_000)

  it('kept nothing on one, and placed by the other while away: the other makes the copy from its log, where it placed the node', async () => {
    // Neither computer places the node.
    const { desktop, laptop, b, room } = await joinedOnBoth({ placed: false })
    const id = (old: string): string => copyIdOf(room, 1, old)
    expect(parents(laptop, TRIP)).toEqual([SHARED_BLOCK_ID])
    present(sync).up = false
    laptop.offline()
    asWindow(1, () => createPlacement(ctxOf(laptop), TRIP, NOTES, positionAfterLast(ctxOf(laptop).db, NOTES)))
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    await until('the desktop let the node go with nothing kept', () => sharedLeft(desktop) === 0 && text(desktop, TRIP) === undefined)
    expect(text(desktop, id(TRIP))).toBeUndefined()
    // It tells her with no copy to open, until the laptop's copy arrives.
    expect((await desktop.service.state()).ended).toMatchObject([{ node: TRIP, copy: null }])
    present(sync).up = true
    await until('the laptop made the copy where it placed the node', () => JSON.stringify(parents(laptop, id(TRIP))) === JSON.stringify([NOTES]), 30_000)
    await until('the desktop holds the laptop’s copy', () => JSON.stringify(parents(desktop, id(TRIP))) === JSON.stringify([NOTES]), 30_000)
    expect((await desktop.service.state()).ended).toMatchObject([{ node: TRIP, copy: id(TRIP) }])
    for (const one of [desktop, laptop]) {
      expect(under(one, id(TRIP))).toEqual(['Book the ferry', 'Pack the maps'])
      expect(twice(one, [TRIP, FERRY, PACK, MAPS].map(id))).toEqual({ texts: [1, 1, 1, 1], places: 0 })
      expect(sharedLeft(one)).toBe(0)
    }
  }, 120_000)

  // Case 5 of docs/plans/accepted-stay.md: the desktop holds the room's row and no document, and ends the stay its row
  // holds from the mark the laptop's log brings, with no word from the relay, which hasn't heard the leave yet.
  it('left in a second stay on one computer while the leave waits there for the relay: the other, holding the row and no document, ends that stay by itself and tells her nothing', async () => {
    const { desktop, laptop, b, room } = await joinedOnBoth()
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    for (const one of [desktop, laptop])
      await until('each made the first copy', () => text(one, copyIdOf(room, 1, TRIP)) === 'Trip plan' && sharedLeft(one) === 0)
    // The notice of that removal stands on the desktop until she answers it.
    const told = (await desktop.service.state()).ended
    expect(told).toMatchObject([{ node: TRIP, copy: copyIdOf(room, 1, TRIP) }])
    // The desktop can't reach the relay from here on: it learns of the second stay from the laptop's log alone.
    desktop.offline()
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await laptop.service.join(invited.link)).toEqual({ ok: true })
    await until('the laptop holds the node again', () => laptop.service.peek(TRIP)?.state.stage === 'open' && text(laptop, FERRY) === 'Book the ferry')
    // It lands in no place again: she places it on the laptop, so her leave keeps a copy.
    asWindow(1, () => createPlacement(ctxOf(laptop), TRIP, HOME_BLOCK_ID, positionAfterLast(ctxOf(laptop).db, HOME_BLOCK_ID)))
    const stay = present(
      present(b.service.peek(TRIP))
        .roster()
        ?.members.find((one) => one.person === ana.key),
    ).seq
    expect(stay).toBeGreaterThan(1)
    const held = (): unknown => ctxOf(desktop).db.prepare('SELECT stay FROM shared_rooms WHERE node_id = ?').pluck().get(TRIP)
    await until('the desktop holds the second stay’s row', () => held() === stay)
    expect(desktop.service.peek(TRIP)).toBeNull()
    laptop.offline()
    const id = (old: string): string => copyIdOf(room, stay, old)
    expect(await laptop.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP, copy: id(TRIP) })
    expect(await laptop.service.owed()).toBe(1)
    await until('the desktop let the second stay go and holds its copy', () => sharedLeft(desktop) === 0 && text(desktop, id(TRIP)) === 'Trip plan', 30_000)
    expect(desktop.service.peek(TRIP)).toBeNull()
    expect((await desktop.service.state()).ended).toEqual(told)
    expect(twice(desktop, [TRIP, FERRY, PACK, MAPS].map(id))).toEqual({ texts: [2, 2, 2, 2], places: 0 })
    expect(under(desktop, id(TRIP))).toEqual(['Book the ferry', 'Pack the maps'])
    // Back online, the relay still lets the desktop into the second stay, since it hasn't heard the leave: the room it
    // followed with no document of it was forgotten with that stay, so nothing of the node goes live there again.
    desktop.online()
    await new Promise((done) => setTimeout(done, 3000))
    expect(desktop.service.peek(TRIP)).toBeNull()
    expect(sharedLeft(desktop)).toBe(0)
    expect(text(desktop, TRIP)).toBeUndefined()
    expect((await desktop.service.state()).ended).toEqual(told)
  }, 120_000)

  /**
   * Bea takes Ana out and shares the node with her again by a new link, which the desktop joins while the laptop is
   * away from the relay and the folder's sync is held back (docs/plans/accepted-stay.md, cases 2 and 3). The second
   * stay, once the relay holds Ana's accept of it.
   */
  async function rejoinedOnDesktop({ desktop, laptop, b }: Awaited<ReturnType<typeof joinedOnBoth>>): Promise<number> {
    present(sync).up = false
    laptop.offline()
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    await until('the desktop ended the first stay', () => desktop.service.peek(TRIP) === null && sharedLeft(desktop) === 0)
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    await until('the desktop holds the node again', () => desktop.service.peek(TRIP)?.state.stage === 'open' && text(desktop, FERRY) === 'Book the ferry')
    const ana2 = () =>
      present(b.service.peek(TRIP))
        .roster()
        ?.members.find((one) => one.person === ana.key)
    await until('the relay holds Ana’s accept of the second stay', () => ana2()?.accepted === true)
    return present(ana2()).seq
  }

  const stayOn = (one: Computer): unknown => ctxOf(one).db.prepare('SELECT stay FROM shared_rooms WHERE node_id = ?').pluck().get(TRIP)

  /** The laptop carried on in the stay `stay` in the document it had: no notice, no copy of its own, and `copies` copies of the first stay in all. */
  async function carriedOn(laptop: Computer, node: unknown, stay: number, room: string, copies: number): Promise<void> {
    await until('the laptop holds the second stay on a whole log', () => stayOn(laptop) === stay && laptop.service.peek(TRIP)?.caughtUp === true, 30_000)
    expect(laptop.service.peek(TRIP)).toBe(node)
    expect(laptop.service.peek(TRIP)?.state.stage).toBe('open')
    expect((await laptop.service.state()).ended).toEqual([])
    expect(
      twice(
        laptop,
        [TRIP, FERRY, PACK, MAPS].map((old) => copyIdOf(room, 1, old)),
      ).texts[0],
    ).toBe(1 + copies)
    expect(
      ctxOf(laptop)
        .db.prepare('SELECT count(*) FROM blocks WHERE id = ?')
        .pluck()
        .get(copyIdOf(room, stay, TRIP)),
    ).toBe(0)
  }

  // Case 2a: the desktop's log reaches the laptop before the relay does.
  it('accepted again on one while the other was away, carries on in the other: its log first, the relay after', async () => {
    const both = await joinedOnBoth()
    const { laptop, room } = both
    const node = laptop.service.peek(TRIP)
    const stay = await rejoinedOnDesktop(both)
    present(sync).up = true
    await until('the desktop’s log moved the laptop’s stay', () => stayOn(laptop) === stay, 30_000)
    expect(laptop.service.peek(TRIP)).toBe(node)
    laptop.online()
    await carriedOn(laptop, node, stay, room, 1)
  }, 120_000)

  // Case 2b: the relay reaches the laptop first, with the accept the desktop signed.
  it('accepted again on one while the other was away, carries on in the other: the relay first, its log after', async () => {
    const both = await joinedOnBoth()
    const { desktop, laptop, room } = both
    const node = laptop.service.peek(TRIP)
    const stay = await rejoinedOnDesktop(both)
    laptop.online()
    await carriedOn(laptop, node, stay, room, 0)
    present(sync).up = true
    await until('the laptop holds the desktop’s copy', () => text(laptop, copyIdOf(room, 1, TRIP)) === 'Trip plan', 30_000)
    await carriedOn(laptop, node, stay, room, 1)
    expect(desktop.service.peek(TRIP)?.state.stage).toBe('open')
  }, 120_000)

  // Case 3: the desktop kept no copy, so neither does the laptop.
  it('accepted again on one that kept no copy while the other was away, leaves no copy on either', async () => {
    // Neither computer places the node.
    const both = await joinedOnBoth({ placed: false })
    const { desktop, laptop, room } = both
    expect(parents(laptop, TRIP)).toEqual([SHARED_BLOCK_ID])
    const node = laptop.service.peek(TRIP)
    const stay = await rejoinedOnDesktop(both)
    present(sync).up = true
    laptop.online()
    await carriedOn(laptop, node, stay, room, 0)
    await new Promise((done) => setTimeout(done, 6000))
    for (const one of [desktop, laptop]) expect(text(one, copyIdOf(room, 1, TRIP))).toBeUndefined()
  }, 120_000)

  // The last-writer case: the laptop's mark of the first stay reaches the desktop after it accepted the second.
  it('ended on both, accepted again on one: the other’s late mark of the first stay ends nothing there, and the other follows the second', async () => {
    const { desktop, laptop, b, room } = await joinedOnBoth()
    present(sync).up = false
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    for (const one of [desktop, laptop])
      await until('each made the first copy', () => text(one, copyIdOf(room, 1, TRIP)) === 'Trip plan' && sharedLeft(one) === 0)
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    await until('the desktop holds the node again', () => desktop.service.peek(TRIP)?.state.stage === 'open' && text(desktop, FERRY) === 'Book the ferry')
    const node = desktop.service.peek(TRIP)
    const stay = stayOn(desktop)
    expect(stay).toBeGreaterThan(1)
    present(sync).up = true
    await until('the laptop follows the second stay', () => laptop.service.peek(TRIP)?.state.stage === 'open' && stayOn(laptop) === stay, 30_000)
    await new Promise((done) => setTimeout(done, 6000))
    expect(desktop.service.peek(TRIP)).toBe(node)
    expect(stayOn(desktop)).toBe(stay)
    for (const one of [desktop, laptop]) {
      expect(
        twice(
          one,
          [TRIP, FERRY, PACK, MAPS].map((old) => copyIdOf(room, 1, old)),
        ),
      ).toEqual({ texts: [2, 2, 2, 2], places: 0 })
      expect((await one.service.state()).ended).toMatchObject([{ node: TRIP, copy: copyIdOf(room, 1, TRIP) }])
    }
  }, 120_000)
})
