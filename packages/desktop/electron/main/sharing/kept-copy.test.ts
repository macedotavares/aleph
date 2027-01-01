// What someone keeps of a shared node once it is no longer shared with them (docs/plans/kept-copy.md, step 3): whoever
// placed it, pinned it, wrote in it or links to it keeps a copy that is an ordinary node of their own, editable at once,
// under ids derived from the room and the stay that ended, so every computer of theirs makes the same copy; anyone else
// keeps nothing. A node that still waited for its rows goes whole. Their Aleph ends a node only on a removal the
// node's key signed, read to the log's end. The relay runs in this process, over a real socket. Every name and text
// is invented.

import { existsSync } from 'node:fs'
import { makeMemberAccept, makeMemberGrant, makeMemberRemoval } from '@aleph/identity'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, present, type RoomControl } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaDesktop, garden } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay } from '../../../../relay/src/test-support/relay.js'
import { sharedRoomOf } from '../db/shared-rows.js'
import { HANDLERS } from '../ipc/registry.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { copyIdOf } from './kept-copy-id.js'
import { markEnded } from './manifest.js'
import { nodeDir } from './node-store.js'
import { SharedDocument, openSharedDocument } from './shared-document.js'
import { heldAs, keptCopyOf, live, membersOf, person, trio, type Scene } from './test-endings.js'
import { FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'
import { wroteIn } from './versions.js'

let scene: Scene

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  scene = { relay: await startTestRelay(), roots: [], members: [] }
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const one of scene.members) await one.close()
  await scene.relay.close()
  removeRoots(scene.roots)
  vi.useRealTimers()
})

/** The trio's grants: Bea's is the first statement of the node's key, Cai's the second. */
const BEA_STAY = 1
const CAI_STAY = 2

const parentsOf = (one: Member, id: string): string[] =>
  one.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(id) as string[]
const textsUnder = (one: Member, parent: string): string[] =>
  one.db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position, p.rowid')
    .pluck()
    .all(parent) as string[]
const count = (one: Member, sql: string, ...args: string[]): number =>
  one.db
    .prepare(sql)
    .pluck()
    .get(...args) as number
const sharedLeft = (one: Member): number =>
  count(one, 'SELECT (SELECT count(*) FROM shared_blocks) + (SELECT count(*) FROM shared_nodes) + (SELECT count(*) FROM shared_rooms)')

/** What a gesture on a row is answered: the refusal's words, or null when it went through. */
function refusalOf(run: () => unknown): string | null {
  try {
    run()
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** Bea's place of the trip plan in her outline, which she gave it once she joined (`trio`). */
const placeOf = (one: Member): { id: string; parent: string } =>
  present(
    one.db.prepare('SELECT id, parent_id AS parent FROM placements WHERE block_id = ? AND parent_id != ?').get(TRIP, SHARED_BLOCK_ID) as
      | { id: string; parent: string }
      | undefined,
  )

/** Bea's copy, whole: its root under `parent`, its rows in order with their texts, and nothing of the shared node left. */
async function expectCopy(one: Member, room: string, stay: number, parent: string | null): Promise<string> {
  await until('the copy is made', () => keptCopyOf(one) !== null)
  const copy = present(keptCopyOf(one))
  const id = (old: string): string => copyIdOf(room, stay, old)
  expect(copy).toBe(id(TRIP))
  if (parent !== null) expect(parentsOf(one, copy)).toEqual([parent])
  expect(textsUnder(one, copy)).toEqual(['Book the ferry', 'Pack the maps'])
  expect(textsUnder(one, id(PACK))).toEqual(['The harbour map'])
  expect(sharedLeft(one)).toBe(0)
  expect([TRIP, FERRY, PACK, MAPS].map((old) => one.text(old))).toEqual([undefined, undefined, undefined, undefined])
  expect(existsSync(nodeDir(one.indexDir, TRIP))).toBe(false)
  return copy
}

/** The mark of a document a test hands a node as its relay would. */
const MARK = 'ab'.repeat(16)

describe('Ana takes Bea out while Bea’s Aleph runs', () => {
  it('leaves Bea’s place holding a copy of her own, under ids of its own, which takes her typing at once', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    const { parent } = placeOf(b)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    const copy = await expectCopy(b, room, BEA_STAY, parent)
    const ferry = copyIdOf(room, BEA_STAY, FERRY)
    expect(refusalOf(() => HANDLERS['update_block']?.(b.ctx, { id: ferry, content: 'Book the late ferry', blockType: null }))).toBeNull()
    expect(b.text(ferry)).toBe('Book the late ferry')
    // She is told once, with the copy to open; what Ana writes after reaches Cai and never Bea.
    expect((await b.service.state()).ended).toEqual([{ node: TRIP, title: 'Trip plan', owner: ana.key, ownerName: 'Ana Lima', copy }])
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Cai reads Ana’s words', () => c.text(FERRY)?.startsWith('Early: ') === true)
    expect(b.text(ferry)).toBe('Book the late ferry')
    // Answered, the notice is told no more.
    expect(await b.service.network({ do: 'told', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect((await b.service.state()).ended).toEqual([])
  })

  it('keeps what Bea typed and had not sent in her copy, and sends none of it', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    b.offline()
    b.window(TRIP).type(PACK, 0, 'Tent first. ')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the relay took the removal', () => membersOf(a) === 2 && live(a).state.pending.length === 0)
    b.online()
    await until('the copy is made', () => keptCopyOf(b) !== null)
    expect(b.text(copyIdOf(room, BEA_STAY, PACK))).toBe('Tent first. Pack the maps')
    expect(a.text(PACK)).toBe('Pack the maps')
  })
})

describe('Ana stops sharing the trip plan', () => {
  it('leaves Bea and Cai each a copy of their own, under ids that differ', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    expect(await a.service.network({ do: 'stop', node: TRIP })).toMatchObject({ ok: true })
    const beas = await expectCopy(b, room, BEA_STAY, null)
    const cais = await expectCopy(c, room, CAI_STAY, null)
    expect(beas).not.toBe(cais)
    expect(a.text(TRIP)).toBe('Trip plan')
  })
})

describe('Bea leaves the trip plan', () => {
  it('keeps her a copy by the same rule, and tells her nothing: she chose it', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    const { parent } = placeOf(b)
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP, copy: copyIdOf(room, BEA_STAY, TRIP) })
    await expectCopy(b, room, BEA_STAY, parent)
    expect((await b.service.state()).ended).toEqual([])
  })

  it('answers with no copy where she only opened it, so nothing is kept to go to', async () => {
    const { b } = await trio(scene)
    HANDLERS['remove_placement']?.(b.ctx, { placementId: placeOf(b).id })
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP, copy: null })
    expect(keptCopyOf(b)).toBeNull()
  })
})

describe('what Bea keeps when Ana takes her out', () => {
  it('is nothing when she only opened it, and she is told with no copy', async () => {
    const { a, b } = await trio(scene)
    HANDLERS['remove_placement']?.(b.ctx, { placementId: placeOf(b).id })
    expect(parentsOf(b, TRIP)).toEqual([SHARED_BLOCK_ID])
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the node left her computer', () => heldAs(b) === null && b.service.peek(TRIP) === null)
    expect(count(b, "SELECT count(*) FROM blocks WHERE content IN ('Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map')")).toBe(0)
    expect(sharedLeft(b)).toBe(0)
    expect((await b.service.state()).ended).toEqual([{ node: TRIP, title: 'Trip plan', owner: ana.key, ownerName: 'Ana Lima', copy: null }])
  })

  // The notice is written before the copy her other computer made arrives by the workspace's log.
  it('names a copy her other computer made once its rows are here, and has the windows told then', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    HANDLERS['remove_placement']?.(b.ctx, { placementId: placeOf(b).id })
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the node left her computer', () => heldAs(b) === null && b.service.peek(TRIP) === null)
    expect((await b.service.state()).ended).toMatchObject([{ node: TRIP, copy: null }])
    const told = (): number => b.events.filter((event) => event.kind === 'changed').length
    const before = told()
    // Another change of the index says nothing: the copy isn't in it.
    b.indexChanged()
    expect(told()).toBe(before)
    const copy = copyIdOf(room, BEA_STAY, TRIP)
    createBlock(b.ctx, 'Trip plan', null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID), { id: copy })
    b.indexChanged()
    expect(told()).toBe(before + 1)
    expect((await b.service.state()).ended).toEqual([{ node: TRIP, title: 'Trip plan', owner: ana.key, ownerName: 'Ana Lima', copy }])
    // Named once, it is waited for no more.
    b.indexChanged()
    expect(told()).toBe(before + 1)
  })

  it('is a copy filed in her Library when she wrote a row and never placed it', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    HANDLERS['remove_placement']?.(b.ctx, { placementId: placeOf(b).id })
    b.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('her words are in her index', () => b.text(FERRY) === 'Early: Book the ferry')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the copy is made', () => keptCopyOf(b) !== null)
    expect(parentsOf(b, present(keptCopyOf(b)))).toEqual([LIBRARY_BLOCK_ID])
    expect(b.text(copyIdOf(room, BEA_STAY, FERRY))).toBe('Early: Book the ferry')
  })

  it('is a copy when a row of her own links to one of its rows, and the link names the copy’s row', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    HANDLERS['remove_placement']?.(b.ctx, { placementId: placeOf(b).id })
    const mine = createBlock(b.ctx, `Before we go: [[id:${FERRY}][Book the ferry]]`, null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID)).block.id
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the copy is made', () => keptCopyOf(b) !== null)
    const ferry = copyIdOf(room, BEA_STAY, FERRY)
    expect(b.text(mine)).toBe(`Before we go: [[id:${ferry}][Book the ferry]]`)
    expect(count(b, 'SELECT count(*) FROM block_links WHERE target = ?', ferry)).toBe(1)
  })

  it('is nothing of a node whose rows were still on their way: it goes whole', async () => {
    const a = person(scene, 'ana')
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const b = person(scene, 'bea')
    // Bea's rows can't be made: her node waits in the stage `joining`, as one does while its rows are on their way.
    const real = SharedDocument.prototype.rowContent
    vi.spyOn(SharedDocument.prototype, 'rowContent').mockImplementation(function (this: SharedDocument, id, labelOf) {
      if (this === b.service.peek(TRIP)?.document) throw new Error('not yet')
      return real.call(this, id, labelOf)
    })
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea is a member whose rows wait', () => membersOf(a) === 2 && b.service.peek(TRIP)?.state.stage === 'joining')
    expect(b.text(TRIP)).toBeUndefined()
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the node left her computer', () => b.service.peek(TRIP) === null)
    expect(existsSync(nodeDir(b.indexDir, TRIP))).toBe(false)
    expect(b.text(TRIP)).toBeUndefined()
    expect((await b.service.state()).ended).toMatchObject([{ node: TRIP, copy: null }])
  })
})

describe('Bea shared with again after a removal', () => {
  it('keeps a second copy under other ids when she is removed again, and the first stays as it is', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    const first = await expectCopy(b, room, BEA_STAY, null)
    HANDLERS['update_block']?.(b.ctx, { id: copyIdOf(room, BEA_STAY, FERRY), content: 'Book the late ferry', blockType: null })
    // Ana sends a new link, and Bea joins again: a node shared for the first time, beside her copy.
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea holds the node live again', () => b.service.peek(TRIP)?.state.stage === 'open' && b.text(FERRY) === 'Book the ferry')
    // It lands in Network alone again (docs/plans/network.md, rule 13): she places it, so she keeps a copy once more.
    b.place(TRIP)
    const stay = present(
      live(a)
        .roster()
        ?.members.find((one) => one.person === bea.key),
    ).seq
    expect(stay).toBeGreaterThan(BEA_STAY)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the second copy is made', () => b.text(copyIdOf(room, stay, TRIP)) === 'Trip plan' && heldAs(b) === null)
    expect(textsUnder(b, copyIdOf(room, stay, TRIP))).toEqual(['Book the ferry', 'Pack the maps'])
    expect(textsUnder(b, first)).toEqual(['Book the late ferry', 'Pack the maps'])
    expect(sharedLeft(b)).toBe(0)
  }, 30_000)
})

describe('Bea’s Aleph stopped while it made her copy', () => {
  it('finishes the copy at its next start, from the mark the index kept', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    const workspace = { root: b.root, folder: b.folder, indexDir: b.indexDir, db: b.db, ctx: b.ctx }
    const { parent } = placeOf(b)
    await b.service.stop()
    scene.members.splice(scene.members.indexOf(b), 1)
    // What a stop after the mark and before the copy's write leaves: the node marked, its rows and its files as they were.
    markEnded(b.db, TRIP)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    const b2 = member({ actor: b.actor, relay: scene.relay.address, text: '', clock: () => Date.now(), roots: scene.roots, workspace })
    scene.members.push(b2)
    await b2.service.settle()
    await expectCopy(b2, room, BEA_STAY, parent)
    expect((await b2.service.state()).ended).toMatchObject([{ node: TRIP, copy: copyIdOf(room, BEA_STAY, TRIP) }])
  })
})

/** Bea's desktop: an index of the folder's files, with the trip plan as a node someone else shared, its room the laptop's, and no document of it. */
function desktopOf(laptop: Member, hears?: (message: unknown) => unknown[], stay?: number): Member {
  const held = present(sharedRoomOf(laptop.db, TRIP))
  const room = stay === undefined ? held : { ...held, stay }
  const d = member({
    actor: testActor(bea, beaDesktop, 'Bea Sousa', { holdsPersonKey: false }),
    relay: scene.relay.address,
    text: TRIP_WORKSPACE,
    clock: Date.now,
    roots: scene.roots,
    ...(hears === undefined ? {} : { hears }),
  })
  scene.members.push(d)
  asSharing(d.db, () => moveHomeToShared(d.ctx, TRIP, room))
  return d
}

describe('Bea’s other computer, which holds the folder’s files and no document of the node', () => {
  it('reads from the relay that Bea left on her laptop, makes the same copy and tells her nothing', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    const d = desktopOf(b)
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP, copy: copyIdOf(room, BEA_STAY, TRIP) })
    const laptops = await expectCopy(b, room, BEA_STAY, null)
    await until('the relay took her leave', async () => (await b.service.owed()) === 0)
    await d.service.settle()
    expect(await expectCopy(d, room, BEA_STAY, HOME_BLOCK_ID)).toBe(laptops)
    expect((await d.service.state()).ended).toEqual([])
  })

  it('reads from the relay that the node ended, and makes the copy under the ids her laptop gave it', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    const d = desktopOf(b)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    const laptops = await expectCopy(b, room, BEA_STAY, null)
    await d.service.settle()
    const desktops = await expectCopy(d, room, BEA_STAY, HOME_BLOCK_ID)
    expect(desktops).toBe(laptops)
    expect((await d.service.state()).ended).toMatchObject([{ node: TRIP, copy: desktops }])
  })

  it('learns of it from her laptop’s log first: it makes no row twice, and points the link only it holds at the copy', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    const d = desktopOf(b)
    const mine = createBlock(d.ctx, `Before we go: [[id:${FERRY}][Book the ferry]]`, null, HOME_BLOCK_ID, positionAfterLast(d.db, HOME_BLOCK_ID)).block.id
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await expectCopy(b, room, BEA_STAY, null)
    // What the laptop's log brings: the copy's rows as new records, placed where the desktop places the node, and the room gone, which marks the node.
    const copied = [TRIP, FERRY, PACK, MAPS].map((old) => copyIdOf(room, BEA_STAY, old))
    const take = (table: string, key: string): void => {
      for (const row of b.db.prepare(`SELECT * FROM ${table} WHERE ${key} IN (SELECT value FROM json_each(?))`).all(JSON.stringify(copied)) as Array<
        Record<string, unknown>
      >) {
        const out = table === 'placements' && row['block_id'] === copied[0] ? { ...row, parent_id: HOME_BLOCK_ID } : row
        const columns = Object.keys(out)
        d.db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...Object.values(out))
      }
    }
    take('blocks', 'id')
    take('placements', 'block_id')
    markEnded(d.db, TRIP)
    await d.service.settle()
    await expectCopy(d, room, BEA_STAY, HOME_BLOCK_ID)
    expect(count(d, "SELECT count(*) FROM blocks WHERE content = 'Book the ferry'")).toBe(1)
    expect(d.text(mine)).toBe(`Before we go: [[id:${copyIdOf(room, BEA_STAY, FERRY)}][Book the ferry]]`)
  })

  it('makes the copy under the stay it holds with a relay that hands over no grant', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    const grant = (message: unknown): boolean =>
      typeof message === 'object' && message !== null && (message as { control?: { purpose?: string } }).control?.purpose === 'member-grant'
    const d = desktopOf(b, (message) => (grant(message) ? [] : [message]))
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await d.service.settle()
    await expectCopy(d, room, BEA_STAY, HOME_BLOCK_ID)
  })
})

describe('a relay that lies to Bea’s other computer', () => {
  /**
   * Bea's desktop holding the stay of the grant that let her in again after a removal, which she accepted, with a relay
   * that hands over `replayed(removal, grant)` in place of the room's open, then a refusal, and nothing after.
   */
  async function liedTo(replayed: (removal: unknown, grant: unknown) => unknown[]): Promise<Member> {
    const { a, b } = await trio(scene)
    const node = live(a)
    const seed = present(node.keys.node)
    const seq = present(node.roster()).seq
    const room = node.room
    const removal = { type: 'control', room, n: 90, records: 0, control: makeMemberRemoval(seed, { person: bea.key, seq: seq + 1, at: AT + 600_000 }) }
    const grant = {
      type: 'control',
      room,
      n: 91,
      records: 0,
      control: makeMemberGrant(seed, { person: bea.key, role: 'edit', seq: seq + 2, at: AT + 1_200_000 }),
    }
    const refusal = { type: 'error', room, code: 'not-allowed', message: 'Only the devices of the room’s members follow it.' }
    let lied = false
    const d = desktopOf(
      b,
      (message) => {
        const opens = (message as { control?: { purpose?: string } }).control?.purpose === 'room-open'
        if (lied || !opens) return lied ? [] : [message]
        lied = true
        return [...replayed(removal, grant), refusal]
      },
      seq + 2,
    )
    await d.service.settle()
    await until('the relay lied to the desktop', () => lied)
    await new Promise((done) => setTimeout(done, 200))
    await d.service.settle()
    return d
  }

  /** What `d` holds of the node's ending: whether it is marked ended, the node's row, a copy, the marks, its room's row and the notices. */
  const endingOn = async (d: Member) => ({
    ended: heldAs(d)?.state === 'ended',
    trip: d.text(TRIP),
    copy: keptCopyOf(d),
    marks: d.db.prepare('SELECT count(*) FROM shared_stays_ended').pluck().get(),
    room: sharedRoomOf(d.db, TRIP) !== null,
    told: (await d.service.state()).ended,
  })
  const NOTHING = { ended: false, trip: 'Trip plan', copy: null, marks: 0, room: true, told: [] }

  it('ends nothing with an old removal handed over before the grant that let her back in', async () => {
    expect(await endingOn(await liedTo((removal, grant) => [removal, grant]))).toEqual(NOTHING)
  })

  // Case 4 of docs/plans/accepted-stay.md (#2250): the relay holds back the later grant.
  it('ends nothing with an old removal replayed alone, the grant that let her back in held back', async () => {
    expect(await endingOn(await liedTo((removal) => [removal]))).toEqual(NOTHING)
  })
})

describe('a relay that lies to Bea', () => {
  it('ends nothing with a refusal alone, nor with a removal the node’s key did not sign', async () => {
    const { b } = await trio(scene)
    const node = live(b)
    const forged = { ...makeMemberRemoval(garden.seed, { person: bea.key, seq: 9, at: AT + 3_600_000 }), issuer: node.room }
    node.hear({ type: 'control', room: node.room, n: node.state.heard.control + 1, mark: MARK, records: 0, control: forged as RoomControl })
    node.hear({ type: 'error', room: node.room, code: 'not-allowed', message: 'Only the devices of the room’s members follow it.' })
    await node.idle()
    await new Promise((done) => setTimeout(done, 50))
    expect(b.service.peek(TRIP)).toBe(node)
    expect(heldAs(b)).toEqual({ state: 'open', role: 'edit' })
  })

  // She said yes to the grant that let her back in on another computer, so her laptop moves to that stay (docs/plans/accepted-stay.md, R2).
  it('ends nothing in the middle of a log that takes Bea out and lets her back in', async () => {
    const { a, b } = await trio(scene)
    const seed = live(a).keys.node ?? new Uint8Array(32)
    const node = live(b)
    b.window(TRIP).type(FERRY, 0, 'By Bea ')
    await until('the relay holds what Bea wrote', () => node.state.sent !== undefined)
    // The log is heard again from a line that just came up: the relay has not said `caught-up` on it. Bea's real line is
    // cut first, so that nothing the relay says on it falls between the documents this test hands her node.
    b.offline()
    await new Promise((done) => setTimeout(done, 100))
    node.lineUp()
    const seq = node.roster()?.seq ?? 0
    const n = node.state.heard.control
    node.hear({
      type: 'control',
      room: node.room,
      n: n + 1,
      mark: MARK,
      records: 0,
      control: makeMemberRemoval(seed, { person: bea.key, seq: seq + 1, at: AT + 600_000 }),
    })
    await node.idle()
    await new Promise((done) => setTimeout(done, 50))
    expect(b.service.peek(TRIP)).toBe(node)
    node.hear({
      type: 'control',
      room: node.room,
      n: n + 2,
      mark: MARK,
      records: 0,
      control: makeMemberGrant(seed, { person: bea.key, role: 'edit', seq: seq + 2, at: AT + 1_200_000 }),
    })
    const accept = makeMemberAccept({ room: node.room, grant: seq + 2, at: AT + 1_800_000 }, beaDesktop.seed, beaDesktop.proof)
    node.hear({ type: 'control', room: node.room, n: n + 3, mark: MARK, records: 0, control: accept })
    node.hear({ type: 'caught-up', room: node.room, control: { n: n + 3, mark: MARK }, record: node.state.sent ?? { n: 0, mark: null } })
    await node.idle()
    await new Promise((done) => setTimeout(done, 50))
    expect(b.service.peek(TRIP)).toBe(node)
    expect(heldAs(b)?.state).toBe('open')
    expect(sharedRoomOf(b.db, TRIP)?.stay).toBe(seq + 2)
  })
})

// The plan's section 5 asks how long `document.changes()` takes on a node of 5,000 rows, which a member's ending asks
// once when nothing in their index needs the node (whether they wrote in it). Logged, not held, as in
// `../services/kept-copy.test.ts`: `ALEPH_KEEP_MEASURE` names a file the number is added to.
describe('whether Bea wrote in a node of many rows', () => {
  it('is read from the document’s changes, at 5,000 rows', { timeout: 120_000 }, async () => {
    const { appendFileSync, mkdtempSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const root = mkdtempSync(join(tmpdir(), 'aleph-kept-wrote-'))
    try {
      const card = present(testActor(ana, anaDesktop, 'Ana Lima').card())
      const owners = openSharedDocument(join(root, 'ana.db'), 1n)
      const ids = Array.from({ length: 5000 }, (_, i) => `019b5a10-0000-7000-8000-${(0x100000 + i).toString(16).padStart(12, '0')}`)
      owners.seed(
        [
          { id: TRIP, created: AT, updated: AT, kind: null, content: 'Trip plan', children: ids.map((b) => ({ b })) },
          ...ids.map((id, i) => ({ id, created: AT, updated: AT, kind: null, content: `Row ${String(i)}`, children: [] })),
        ],
        card,
      )
      // Bea's computer holds Ana's rows and types in 200 of them.
      const beas = openSharedDocument(join(root, 'bea.db'), 2n)
      beas.take(owners.snapshot())
      for (const id of ids.slice(0, 200)) beas.setTextFrom(id, `Checked: ${id}`, null)
      const actor = testActor(bea, beaDesktop, 'Bea Sousa')
      const state = { own: { [beas.peer]: 0 }, peers: {} }
      const began = performance.now()
      const changes = beas.changes()
      const read = performance.now() - began
      const asked = performance.now()
      expect(wroteIn({ state, document: beas, actor })).toBe(true)
      const wrote = performance.now() - asked
      const line = `document.changes() at 5,000 rows: ${String(Math.round(read))} ms for ${String(changes.length)} changes; wroteIn ${String(Math.round(wrote))} ms`
      console.log(line)
      const measure = process.env['ALEPH_KEEP_MEASURE']
      if (measure !== undefined) appendFileSync(measure, `${line}\n`)
      owners.close()
      beas.close()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
