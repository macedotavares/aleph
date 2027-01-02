// A row moved out of a shared node on one of the person's computers, as their other computer learns of it
// (docs/plans/moved-out-row.md, section 6.6, cases 14, 15, 16 and the two-computer half of 19), and the same row once
// the node takes its old id back. Bea shares a trip plan, and Ana holds it on her desktop and her laptop: two sessions
// over two copies of one folder with a sync service between them, each with its own app data and its own sharing
// service, and one relay over a real socket.
//
// When Ana moves a row out on the desktop, the laptop hears of it twice: the node's document drops the row, and the
// workspace's document brings the new rows with the mark in `shared_taken_out`. Whichever comes first, the laptop
// ends with the new ids, nothing of the old ones, and nothing in its Trash. When Bea restores the row into the plan,
// the mark goes from both, so what Bea does to the row after reaches Ana's computers as any row's change does.
//
// Every name and every row is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type TakenOut } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop } from '../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../relay/src/test-support/relay.js'
import type { FolderSync } from '../../test-support/folder-sync.js'
import { ctxOf, startComputer, twoSynced, until, type Computer, type Computers } from '../../test-support/shared-computers.js'
import { markTakenOut, unmarkTakenOut } from './db/shared-rows.js'
import { asWindow } from './ipc/graph-changed.js'
import { fillSharedBlocks } from './org-sync/shared-blocks.js'
import { updateBlock } from './services/block-edits.js'
import { settleDayRows } from './services/day-rows.js'
import { settleGraph } from './services/graph-kept.js'
import { settleCounts } from './services/kept-counts.js'
import { settlePins } from './services/place-pins.js'
import { createPlacement, movePlacement } from './services/placement-edits.js'
import { positionAfterLast } from './services/positions.js'
import { settleOwedFields } from './services/tag-fields.js'
import { restoreBlock, trashBlock } from './services/trash.js'
import { copyIdOf } from './sharing/kept-copy-id.js'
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
  removeRoots,
  testActor,
  type Member,
} from './sharing/test-support.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

let root: string
let relay: TestRelay
let sync: FolderSync | null = null
const computers: Computer[] = []
const listeners: Array<() => void> = []
/** Bea, who owns the trip plan: a sharing service over an index of her own. */
const others: Member[] = []
const roots: string[] = []

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'aleph-shared-taken-out-'))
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
  await relay.close()
  removeRoots(roots)
  rmSync(root, { recursive: true, force: true })
})

const all = (): Computers => ({ root, relay: relay.address, person: ana, name: 'Ana Lima', made: computers, listeners })
const LAPTOP = [anaLaptop, { holdsPersonKey: true, devices: () => [anaDesktop.key] }] as const

const text = (one: Computer, id: string) => ctxOf(one).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const inTrash = (one: Computer, id: string): boolean => ctxOf(one).db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
const trashed = (one: Computer): number => ctxOf(one).db.prepare('SELECT count(*) FROM trash').pluck().get() as number
const marked = (one: Computer): unknown[] => ctxOf(one).db.prepare('SELECT node_id, block_id FROM shared_taken_out').raw().all()
const placeOf = (one: Computer, id: string): string => ctxOf(one).db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(id) as string
const positionOf = (one: Computer, id: string): string => ctxOf(one).db.prepare('SELECT position FROM placements WHERE block_id = ?').pluck().get(id) as string

/** The rows `one` holds under `parent`, out of the Trash, in order, as their texts. */
const under = (one: Computer, parent: string): string[] =>
  ctxOf(one)
    .db.prepare(
      'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid',
    )
    .pluck()
    .all(parent) as string[]

/**
 * Every column of `one`'s index that names one of `ids`, as `table.column`, once the tables the index keeps from a log
 * are brought up to it, as any reader of them does first: the counts, the day rows, the Graph, the pins and the fields
 * owed. The mark in `shared_taken_out` names the old root by design, and a table kept for search (a virtual table) is
 * read through its own tables.
 */
function namedIn(one: Computer, ids: readonly string[]): string[] {
  const { db } = ctxOf(one)
  settleCounts(db)
  settleDayRows(db)
  settleGraph(db)
  settlePins(db)
  settleOwedFields(db)
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql NOT LIKE 'CREATE VIRTUAL%'")
    .pluck()
    .all() as string[]
  const found: string[] = []
  for (const table of tables.filter((name) => name !== 'shared_taken_out')) {
    for (const { name } of db.pragma(`table_info("${table}")`) as Array<{ name: string }>) {
      const names = db.prepare(`SELECT 1 FROM "${table}" WHERE instr(CAST("${name}" AS TEXT), ?) > 0 LIMIT 1`)
      if (ids.some((id) => names.get(id) !== undefined)) found.push(`${table}.${name}`)
    }
  }
  return found
}

/** Ana's two computers holding Bea's trip plan, joined on the desktop by a link and followed by the laptop, each with its document. */
async function joinedOnBoth(plan = TRIP_WORKSPACE): Promise<{ desktop: Computer; laptop: Computer; b: Member; room: string; dirs: readonly [string, string] }> {
  const made = await twoSynced(all(), EMPTY_WORKSPACE + heading(3, 'Notes', NOTES), [[anaDesktop, { devices: () => [anaLaptop.key] }], LAPTOP])
  const { desktop, laptop, dirs } = made
  sync = made.sync
  // Ana types on the desktop, which makes it the computer that writes the files.
  asWindow(1, () => updateBlock(ctxOf(desktop), NOTES, 'Notes for the trip', null))
  await until('the desktop writes the files', () => desktop.session.writesFiles() && !laptop.session.writesFiles())
  await until('the laptop holds what the desktop typed', () => text(laptop, NOTES) === 'Notes for the trip')
  const b = member({ actor: testActor(bea, beaLaptop, 'Bea Nunes'), relay: relay.address, text: plan, clock: Date.now, roots })
  others.push(b)
  expect(await b.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the node’s rows', () => b.service.peek(TRIP)?.state.seeded === true)
  const invited = await b.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
  await until('the desktop holds the node', () => text(desktop, MAPS) === 'The harbour map')
  await until('the laptop holds the node and its document', () => text(laptop, MAPS) === 'The harbour map' && laptop.service.peek(TRIP)?.state.stage === 'open')
  return { desktop, laptop, b, room: present(b.service.peek(TRIP)).state.room, dirs }
}

/** The maps moved out of the trip plan into Ana's notes on `one`: what the take-out changed. */
function moveMapsOut(one: Computer): TakenOut {
  const moved = asWindow(1, () => movePlacement(ctxOf(one), placeOf(one, PACK), NOTES, positionAfterLast(ctxOf(one).db, NOTES)))
  return present(moved.takenOut)
}

/**
 * `one` holds the maps under their new ids in Ana's notes, with nothing of the old ids and nothing in its Trash, and
 * its `shared_blocks` as the whole fill names it.
 */
async function holdsTheMoveOnly(one: Computer, t: TakenOut): Promise<void> {
  const [pack, maps] = [present(t.blocks[0])[1], present(t.blocks[1])[1]]
  await until(
    'the computer holds the maps under their new ids and nothing of the old ones',
    () => text(one, pack) === 'Pack the maps' && text(one, PACK) === undefined && text(one, MAPS) === undefined && trashed(one) === 0,
    30_000,
  )
  expect(under(one, NOTES)).toEqual(['Pack the maps'])
  expect(under(one, pack)).toEqual(['The harbour map'])
  expect(text(one, maps)).toBe('The harbour map')
  expect(under(one, TRIP)).toEqual(['Book the ferry'])
  expect(namedIn(one, [PACK, MAPS])).toEqual([])
  expect(trashed(one)).toBe(0)
  expect(marked(one)).toEqual([[TRIP, PACK]])
  expect(fillSharedBlocks(ctxOf(one).db)).toEqual({ joined: [], left: [] })
  expect(one.notes).toEqual([])
}

/** The place of `id` in Bea's index. */
const placeOfIn = (b: Member, id: string): string => b.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(id) as string

/** Whether Bea's index holds `id` in its Trash. */
const inBeasTrash = (b: Member, id: string): boolean => b.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined

/**
 * Bea restores the maps Ana moved out of the trip plan on her desktop, and both of Ana's computers hold them back in
 * the plan under their old ids, beside Ana's copy, with no mark left: the node took the old ids back. With `apart`,
 * the laptop is away from the relay while Bea restores them.
 */
async function restoredByBea(desktop: Computer, laptop: Computer, b: Member, t: TakenOut, apart = false): Promise<void> {
  await until('Bea holds the maps in her Trash', () => inBeasTrash(b, PACK), 30_000)
  if (apart) laptop.offline()
  restoreBlock(b.ctx, PACK)
  if (apart) {
    // The laptop can't reach the relay, so its mark can only go by the desktop's delete, which the folder carries.
    await until('the laptop lost its mark by the desktop’s log', () => marked(laptop).length === 0, 30_000)
    expect(under(laptop, TRIP)).toEqual(['Book the ferry'])
    laptop.online()
  }
  for (const one of [desktop, laptop]) {
    await until(
      'the computer holds the maps back in the plan, and no mark',
      () => under(one, TRIP).length === 2 && text(one, MAPS) === 'The harbour map' && marked(one).length === 0,
      30_000,
    )
    expect(under(one, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    expect(under(one, t.root[1])).toEqual(['The harbour map'])
    expect(trashed(one)).toBe(0)
  }
}

/** Both of Ana's computers hold the maps Bea took out of the plan in their Trash, under their old ids, and no mark. */
async function inBothTrashes(desktop: Computer, laptop: Computer): Promise<void> {
  for (const one of [desktop, laptop]) {
    await until('the computer holds the maps in its Trash', () => inTrash(one, PACK) && inTrash(one, MAPS), 30_000)
    expect(under(one, TRIP)).toEqual(['Book the ferry'])
    expect(text(one, PACK)).toBe('Pack the maps')
    expect(marked(one)).toEqual([])
  }
}

describe('a row moved out of a shared node on one of the person’s computers', () => {
  it('reaches the other when the node’s document comes first: the row it sent to its Trash goes for good once the mark arrives', async () => {
    const { desktop, laptop, b } = await joinedOnBoth()
    present(sync).up = false
    const t = moveMapsOut(desktop)
    await until('the laptop sent the maps to its Trash, as the node’s document dropped them', () => inTrash(laptop, PACK) && inTrash(laptop, MAPS), 30_000)
    expect(marked(laptop)).toEqual([])
    present(sync).up = true
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
    // Bea keeps the old rows in her Trash.
    await until('Bea holds the maps in her Trash', () => b.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(PACK) !== undefined)
  }, 120_000)

  it('reaches the other when the workspace’s document comes first: the node’s document then takes the old rows away outright', async () => {
    const { desktop, laptop } = await joinedOnBoth()
    laptop.offline()
    const t = moveMapsOut(desktop)
    const pack = present(t.blocks[0])[1]
    await until('the laptop holds the new rows and the mark', () => text(laptop, pack) === 'Pack the maps' && marked(laptop).length === 1, 30_000)
    // The node's document hasn't reached the laptop: the old rows still stand in the trip plan there.
    expect(under(laptop, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
    laptop.online()
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
  }, 120_000)

  it('sent to the other’s Trash before it heard of the move, reaches the mover by that computer’s log, which drops it there too', async () => {
    const { desktop, laptop, dirs } = await joinedOnBoth()
    present(sync).up = false
    const t = moveMapsOut(desktop)
    await until('the laptop sent the maps to its Trash, as the node’s document dropped them', () => inTrash(laptop, PACK) && inTrash(laptop, MAPS), 30_000)
    // The laptop stops before the folder carries anything: its log, with the maps in its Trash, reaches the desktop alone.
    const { actor } = laptop
    computers.splice(computers.indexOf(laptop), 1)
    await laptop.service.stop()
    laptop.session.close()
    present(sync).up = true
    // Past the folder's next polls, the desktop holds nothing of the old rows, though no later write of the laptop's deletes them.
    await new Promise((done) => setTimeout(done, 12_000))
    await holdsTheMoveOnly(desktop, t)
    const again = await startComputer(all(), 'laptop', dirs[1], ...LAPTOP, actor)
    await again.service.settle()
    for (const one of [again, desktop]) await holdsTheMoveOnly(one, t)
    expect(again.service.peek(TRIP)?.state.stage).toBe('open')
  }, 120_000)

  it('reaches the other when it was off through the move, at its next start', async () => {
    const { desktop, laptop, dirs } = await joinedOnBoth()
    const { actor } = laptop
    computers.splice(computers.indexOf(laptop), 1)
    await laptop.service.stop()
    laptop.session.close()
    const t = moveMapsOut(desktop)
    await until('Bea’s relay carried the move', () => desktop.service.peek(TRIP)?.document.has(PACK) === false)
    await new Promise((done) => setTimeout(done, 1000))
    const again = await startComputer(all(), 'laptop', dirs[1], ...LAPTOP, actor)
    await again.service.settle()
    for (const one of [again, desktop]) await holdsTheMoveOnly(one, t)
    expect(again.service.peek(TRIP)?.state.stage).toBe('open')
  }, 120_000)

  it('taken back by an Undo on one computer, is back in the node on the other, and a Redo takes it out there again', async () => {
    const { desktop, laptop, b } = await joinedOnBoth()
    const at = positionOf(desktop, PACK)
    const t = moveMapsOut(desktop)
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
    asWindow(1, () => movePlacement(ctxOf(desktop), t.place[1], TRIP, at, false, false, undefined, t))
    for (const one of [desktop, laptop]) {
      await until(
        'the computer holds the maps back in the trip plan, and nothing of the new ids',
        () => under(one, TRIP).length === 2 && text(one, t.root[1]) === undefined && marked(one).length === 0,
        30_000,
      )
      expect(under(one, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
      expect(under(one, PACK)).toEqual(['The harbour map'])
      expect(under(one, NOTES)).toEqual([])
      expect(
        namedIn(
          one,
          t.blocks.map(([, now]) => now),
        ),
      ).toEqual([])
      expect(trashed(one)).toBe(0)
    }
    await until('Bea holds the maps back in the plan', () => b.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(PACK) === undefined)
    const redone = moveMapsOut(desktop)
    expect(redone.blocks).toEqual(t.blocks)
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
  }, 120_000)

  // A mark says Ana's copy of an id left the node. When the node's document brings the id back, the mark goes, so a
  // later delete or move out by Bea reaches Ana's computers as any row's does.
  it('restored into the node by its owner after the move, and then deleted by her, is in the Trash of both and restores', async () => {
    const { desktop, laptop, b } = await joinedOnBoth()
    const t = moveMapsOut(desktop)
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
    await restoredByBea(desktop, laptop, b, t, true)
    trashBlock(b.ctx, PACK)
    await inBothTrashes(desktop, laptop)
    // Ana's own copy stays where she put it.
    for (const one of [desktop, laptop]) expect(under(one, NOTES)).toEqual(['Pack the maps'])
    asWindow(1, () => restoreBlock(ctxOf(desktop), PACK))
    await until('Bea holds the maps back in the plan', () => !inBeasTrash(b, PACK) && b.text(PACK) === 'Pack the maps', 30_000)
    for (const one of [desktop, laptop]) {
      await until('the computer holds the maps back in the plan', () => under(one, TRIP).length === 2 && trashed(one) === 0, 30_000)
      expect(under(one, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
      expect(under(one, PACK)).toEqual(['The harbour map'])
      expect(marked(one)).toEqual([])
      expect(one.notes).toEqual([])
    }
  }, 120_000)

  it('restored into the node by its owner after the move, and then moved out by her, is in the Trash of both', async () => {
    const { desktop, laptop, b } = await joinedOnBoth()
    const t = moveMapsOut(desktop)
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
    await restoredByBea(desktop, laptop, b, t)
    movePlacement(b.ctx, placeOfIn(b, PACK), NOTES, positionAfterLast(b.db, NOTES))
    expect(b.text(PACK)).toBeUndefined()
    await inBothTrashes(desktop, laptop)
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)

  // Each computer deletes the mark as the node brings the row back, and a move out on the desktop before the laptop's
  // delete reaches it writes a mark of its own beside that delete. The folder holds both logs back until then, and the
  // laptop first writes and deletes marks of the trip plan's, which raises its time in the plan's part of the
  // workspace's document above the desktop's: where a mark meets a delete there, the later time wins. The invented
  // marks carry a point already, so the desktop never stamps one it takes before their delete: a stamp is a write of
  // its own, which would outlast that delete and keep the invented marks.
  it('restored into the node by its owner after the move, and moved out again at once, leaves both computers clean', async () => {
    const { desktop, laptop, b } = await joinedOnBoth()
    const t = moveMapsOut(desktop)
    for (const one of [laptop, desktop]) await holdsTheMoveOnly(one, t)
    present(sync).up = false
    const { db } = ctxOf(laptop)
    const invented = Array.from({ length: 50 }, (_, i) => `invented-${i + 1}`)
    db.transaction(() => {
      for (const id of invented) markTakenOut(db, TRIP, id, Date.now())
      db.prepare("UPDATE shared_taken_out SET point = '[]' WHERE node_id = ? AND block_id LIKE 'invented-%'").run(TRIP)
    })()
    laptop.session.flush()
    db.transaction(() => {
      for (const id of invented) unmarkTakenOut(db, TRIP, id)
    })()
    laptop.session.flush()
    await restoredByBea(desktop, laptop, b, t)
    const again = moveMapsOut(desktop)
    await until('the laptop holds the maps in its Trash', () => inTrash(laptop, PACK), 30_000)
    present(sync).up = true
    // The counter: the first copy's ids are in the index, so the second take-out derives others.
    const firsts = new Set(t.blocks.flatMap((pair) => pair))
    for (const [old, now] of again.blocks) {
      expect(firsts.has(old)).toBe(true)
      expect(firsts.has(now)).toBe(false)
    }
    const [pack, maps] = [present(again.blocks[0])[1], present(again.blocks[1])[1]]
    for (const one of [laptop, desktop]) {
      await until(
        'the computer holds both copies and nothing of the old ids',
        () => text(one, pack) === 'Pack the maps' && text(one, PACK) === undefined && text(one, MAPS) === undefined && trashed(one) === 0,
        30_000,
      )
      expect(under(one, NOTES)).toEqual(['Pack the maps', 'Pack the maps'])
      expect(under(one, pack)).toEqual(['The harbour map'])
      expect(text(one, maps)).toBe('The harbour map')
      expect(under(one, TRIP)).toEqual(['Book the ferry'])
      expect(namedIn(one, [PACK, MAPS])).toEqual([])
      expect(marked(one)).toEqual([[TRIP, PACK]])
      expect(fillSharedBlocks(ctxOf(one).db)).toEqual({ joined: [], left: [] })
      expect(one.notes).toEqual([])
    }
    await until('Bea holds the maps in her Trash again', () => inBeasTrash(b, PACK), 30_000)
  }, 120_000)

  // The laptop takes the restored row back before the mark reaches it, and the desktop that made the mark never writes
  // again. The mark that comes afterwards is stale, so Bea's later delete reaches the laptop's Trash as any row's does.
  it('taken back on the other computer before the mark came, with the mover’s computer gone for good, lets the owner’s later delete reach that computer’s Trash', async () => {
    const { desktop, laptop, b } = await joinedOnBoth()
    present(sync).up = false
    const t = moveMapsOut(desktop)
    await until('the laptop sent the maps to its Trash, as the node’s document dropped them', () => inTrash(laptop, PACK), 30_000)
    // Bea holding the maps in her Trash means the relay carried the drop the desktop's translator wrote.
    await until('Bea holds the maps in her Trash', () => inBeasTrash(b, PACK), 30_000)
    desktop.session.flush()
    computers.splice(computers.indexOf(desktop), 1)
    await desktop.service.stop()
    desktop.session.close()
    restoreBlock(b.ctx, PACK)
    await until(
      'the laptop holds the maps back in the plan, out of its Trash',
      () => under(laptop, TRIP).join('|') === 'Book the ferry|Pack the maps' && !inTrash(laptop, PACK),
      30_000,
    )
    present(sync).up = true
    await until('the desktop’s log reached the laptop', () => text(laptop, t.root[1]) === 'Pack the maps', 30_000)
    await laptop.service.settle()
    await until('the laptop holds no mark', () => marked(laptop).length === 0, 30_000)
    trashBlock(b.ctx, PACK)
    await until('the laptop holds the maps in its Trash', () => inTrash(laptop, PACK), 30_000)
    expect(under(laptop, TRIP)).toEqual(['Book the ferry'])
    expect(under(laptop, NOTES)).toEqual(['Pack the maps'])
  }, 120_000)

  // The kept copy gives a row sent to the Trash from the node a copy id (docs/plans/moved-out-row.md, step 6), the same
  // on each computer, so a restore on one reaches the other under it.
  it('sent to the Trash before the node ends, restores into the copy under the same copy id on both computers', async () => {
    const { desktop, laptop, b, room } = await joinedOnBoth()
    const id = (old: string): string => copyIdOf(room, 1, old)
    // She places the node, so she keeps a copy of it: a row in her Trash alone keeps none (#2287).
    asWindow(1, () => createPlacement(ctxOf(desktop), TRIP, NOTES, positionAfterLast(ctxOf(desktop).db, NOTES)))
    await until('the laptop holds the place', () => under(laptop, NOTES).includes('Trip plan'), 30_000)
    asWindow(1, () => {
      trashBlock(ctxOf(desktop), FERRY)
    })
    await until('the laptop holds the ferry in its Trash', () => inTrash(laptop, FERRY), 30_000)
    expect(await b.service.network({ do: 'remove', node: TRIP, person: ana.key })).toMatchObject({ ok: true })
    for (const one of [desktop, laptop]) await until('each made the copy', () => text(one, id(TRIP)) === 'Trip plan', 30_000)
    for (const one of [desktop, laptop]) {
      await until('the Trash holds the ferry under its copy id', () => inTrash(one, id(FERRY)), 30_000)
      expect(namedIn(one, [FERRY])).toEqual([])
    }
    // Each computer made the copy as it heard of the ending, and wrote the ferry's Trash entry under its copy id. A
    // restore on the desktop before the laptop's entry reaches it can lose to that entry once it arrives, so the
    // laptop types a line after its copy, and the desktop holding that line has taken the laptop's copy too.
    asWindow(1, () => updateBlock(ctxOf(laptop), NOTES, 'Notes for the trip, packed', null))
    await until('the desktop took the laptop’s copy', () => text(desktop, NOTES) === 'Notes for the trip, packed', 30_000)
    asWindow(1, () => restoreBlock(ctxOf(desktop), id(FERRY)))
    for (const one of [desktop, laptop]) {
      await until('the ferry is back under the copy', () => under(one, id(TRIP)).includes('Book the ferry'), 30_000)
      expect(under(one, id(TRIP))).toEqual(['Book the ferry', 'Pack the maps'])
    }
  }, 120_000)
})

// Backlog #2436: Bea's row mentions her camping list, which she hasn't shared, and Ana moves the row out on her desktop.
describe('a mention of a node its author keeps private, in a row moved out on one computer', () => {
  const CAMPING = '019b5a10-0000-7000-8000-00000000b077'
  const MENTION = `See [[id:${CAMPING}][Camping list]] and maps`

  it('makes no node on either computer, and takes the node’s name on both once Bea shares it, the one that was away included', async () => {
    const plan = TRIP_WORKSPACE.replace('Pack the maps', MENTION) + heading(3, 'Camping list', CAMPING)
    const { desktop, laptop, b } = await joinedOnBoth(plan)
    const own = present(moveMapsOut(desktop).blocks[0])[1]
    await until('the laptop holds the row', () => text(laptop, own) !== undefined, 30_000)
    await until('the laptop let go of the old one', () => text(laptop, PACK) === undefined, 30_000)
    for (const one of [desktop, laptop]) expect(text(one, CAMPING)).toBeUndefined()
    expect(text(desktop, own)).toBe(`See [[id:${CAMPING}][private node]] and maps`)
    laptop.offline()
    expect(await b.service.share(CAMPING)).toEqual({ ok: true })
    await until('the relay holds the list', () => b.service.peek(CAMPING)?.state.seeded === true)
    const invited = await b.service.invite(CAMPING)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    await until('the desktop’s link takes the name', () => text(desktop, own) === MENTION, 30_000)
    laptop.online()
    await until('the laptop’s link takes the name', () => text(laptop, own) === MENTION && text(laptop, CAMPING) === 'Camping list', 30_000)
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)
})
