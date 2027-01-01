// Leaving a shared node, stopping its sharing, and its owner's delete (docs/plans/shared-node.md, SN4 step 3;
// docs/plans/network.md, rules 18 to 20; docs/plans/kept-copy.md), on each side: what the person who did it holds
// after, what the others hold (a copy of their own), and what the room's log says. Each is signed and kept on the computer until the relay takes it, so it holds through
// a line that is down and a start in between. The owner's stop held while its Undo notice shows (#2361) reaches
// nobody until the notice closes, and an Undo meanwhile changes nothing for them. The relay runs in this process,
// over a real socket. Every name and text is invented.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openKeyWrap } from '@aleph/identity'
import { HOME_BLOCK_ID, present, type KeyWrap } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop, cai } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, startTestRelay } from '../../../../relay/src/test-support/relay.js'
import { HANDLERS } from '../ipc/registry.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { sharedNodeOf } from '../services/shared-guard.js'
import { Endings } from './endings.js'
import { HELD_STOP_MS } from './held-stop.js'
import { nodeDir } from './node-store.js'
import { copyIdOf } from './kept-copy-id.js'
import type { Wait } from './relay-client.js'
import { controlsOf, heldAs, keptCopyOf, live, membersOf, person as personOf, purposesOf as purposes, trio, type Scene } from './test-endings.js'
import { acceptRequest, readInbox, requestAt, testInstance } from './test-instance.js'
import { FERRY, MAPS, PACK, TRIP, member, quickWait, removeRoots, until, type Member } from './test-support.js'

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

const purposesOf = (room: string): string[] => purposes(scene, room)
const keeps = (one: Member): boolean => keptCopyOf(one) !== null
const inTrash = (one: Member, id: string): boolean => one.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]
const manifestOf = (one: Member): string => join(one.folder, '.aleph', 'shared', `${TRIP}.json`)

/** The same computer started again over its workspace, in place of `one`. */
async function startedAgain(one: Member): Promise<Member> {
  const workspace = { root: one.root, folder: one.folder, indexDir: one.indexDir, db: one.db, ctx: one.ctx }
  await one.service.stop()
  scene.members.splice(scene.members.indexOf(one), 1)
  const again = member({ actor: one.actor, relay: scene.relay.address, text: '', clock: () => Date.now(), roots: scene.roots, workspace })
  scene.members.push(again)
  await again.service.settle()
  return again
}

describe('Bea leaves the trip plan', () => {
  it('keeps a copy of her own, tells the room with a leave her computer signed, and Ana’s Aleph starts a new key', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    expect(await b.service.network({ do: 'leave', node: TRIP })).toMatchObject({ ok: true, node: TRIP })
    // Her side: at once, whatever the relay does.
    expect(keeps(b)).toBe(true)
    expect(existsSync(nodeDir(b.indexDir, TRIP))).toBe(false)
    const ferry = copyIdOf(room, 1, FERRY)
    expect(b.text(ferry)).toBe('Book the ferry')
    // The others: two members, and a key Bea never held.
    await until('Ana and Cai read two members at epoch 1', () => [a, c].every((one) => membersOf(one) === 2 && live(one).writing()?.epoch === 1))
    await until('the relay took everything Ana signed', () => live(a).state.pending.length === 0)
    const purposes = purposesOf(room)
    expect(purposes.indexOf('epoch')).toBeGreaterThan(purposes.indexOf('member-leave'))
    // The leave gives up the membership her grant gave, by that grant's number: her device can take none of the node's key.
    const grants = controlsOf(scene, room).filter((doc) => doc['purpose'] === 'member-grant')
    expect(grants.map((doc) => [doc['subject'], doc['seq']])).toEqual([
      [bea.key, 1],
      [cai.key, 2],
    ])
    expect(controlsOf(scene, room).flatMap((doc) => (doc['leave'] === undefined ? [] : [doc['leave']]))).toMatchObject([{ person: bea.key, grant: 1 }])
    // Ana's new key takes the next number of the node's key.
    expect(controlsOf(scene, room).find((doc) => doc['purpose'] === 'epoch')).toMatchObject({ epoch: 1, seq: 3 })
    const wraps = controlsOf(scene, room).filter(
      (doc): doc is Record<string, unknown> & KeyWrap => (doc['wrap'] as { epoch?: number } | undefined)?.epoch === 1,
    )
    expect(wraps.every((wrap) => wrap.wrap.to !== bea.key && wrap.wrap.to !== beaLaptop.key && openKeyWrap(wrap, bea.seed) === null)).toBe(true)
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Cai reads Ana’s words', () => c.text(FERRY)?.startsWith('Early: ') === true)
    expect(b.text(ferry)).toBe('Book the ferry')
  })

  it('offline: the copy is kept at once, and the leave reaches the room after a start in between', async () => {
    const { a, b } = await trio(scene)
    b.offline()
    expect(await b.service.network({ do: 'leave', node: TRIP })).toMatchObject({ ok: true, node: TRIP })
    expect(keeps(b)).toBe(true)
    expect(membersOf(a)).toBe(3)
    b.online()
    const b2 = await startedAgain(b)
    await until('Ana reads that Bea left', () => membersOf(a) === 2)
    expect(keeps(b2)).toBe(true)
    await until('Bea’s computer has nothing left to send', async () => (await b2.service.owed()) === 0)
  })

  // A grant that changes a role names the grant it changes (docs/plans/kept-copy.md, step 3, second amendment), so the
  // leave gives up the role change Ana signed before she heard of it: it holds at once, and is never said twice.
  it('holds when Ana changed what Bea may do before the leave reached the room, with one leave and nothing said again', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    b.offline()
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    await until('the relay took Ana’s word', () => live(a).state.pending.length === 0)
    // Bea hasn't heard it. Her leave gives up grant 1, and Ana's grant 3 names grant 1 as the one it changes.
    const changed = controlsOf(scene, room).find((doc) => doc['purpose'] === 'member-grant' && doc['subject'] === bea.key && doc['changes'] !== undefined)
    expect(changed).toMatchObject({ role: 'view', changes: 1 })
    expect(await b.service.network({ do: 'leave', node: TRIP })).toMatchObject({ ok: true, node: TRIP })
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Ana’s words are in her index', () => a.text(FERRY)?.startsWith('Early: ') === true)
    b.online()
    await until('Bea’s computer has nothing left to send', async () => (await b.service.owed()) === 0)
    // The one leave holds over grant 3 in the roster every computer reads, Ana's and Cai's and the relay's.
    await until('Ana and Cai read two members', () => [a, c].every((one) => membersOf(one) === 2))
    const leaves = (): unknown[] => controlsOf(scene, room).flatMap((doc) => (doc['leave'] === undefined ? [] : [(doc['leave'] as { grant: number }).grant]))
    expect(leaves()).toEqual([1])
    // Her copy stayed hers throughout: nothing Ana wrote after reached it.
    const ferry = copyIdOf(room, 1, FERRY)
    expect(keeps(b)).toBe(true)
    expect(b.text(ferry)).toBe('Book the ferry')
    // The relay turns a follow of hers away, and her computer, started again, says nothing more.
    const line = await connect(scene.relay, beaLaptop)
    line.send({ type: 'follow', room, control: 0, record: 0 })
    const heard = await line.drain()
    line.close()
    expect(heard.at(-1)).toMatchObject({ type: 'error', code: 'not-allowed', room })
    const b2 = await startedAgain(b)
    await until('Bea’s computer is at rest', async () => (await b2.service.owed()) === 0)
    expect(keeps(b2)).toBe(true)
    expect(b2.text(ferry)).toBe('Book the ferry')
    expect(leaves()).toEqual([1])
  }, 20_000)

  it('tells her nothing, and leaves a copy that is an ordinary node of hers: her delete sends it to the Trash, and it comes back', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    expect(await b.service.network({ do: 'leave', node: TRIP })).toMatchObject({ ok: true, node: TRIP })
    expect((await b.service.state()).ended).toEqual([])
    // The node is no longer hers to stop, in either way.
    expect(await b.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: false, reason: 'not-found' })
    expect(await b.service.network({ do: 'stop', node: TRIP, trash: true })).toEqual({ ok: false, reason: 'not-found' })
    const copy = present(keptCopyOf(b))
    HANDLERS['trash_block']?.(b.ctx, { blockId: copy })
    expect(inTrash(b, copy)).toBe(true)
    expect(sharedRows(b)).toEqual([])
    await until('Ana reads that Bea left', () => membersOf(a) === 2)
    HANDLERS['restore_block']?.(b.ctx, { blockId: copy })
    HANDLERS['update_block']?.(b.ctx, { id: copyIdOf(room, 1, FERRY), content: 'Book the late ferry', blockType: null })
    expect(b.text(copyIdOf(room, 1, FERRY))).toBe('Book the late ferry')
  })

  it('is not for the owner, who stops sharing the node', async () => {
    const { a } = await trio(scene)
    expect(await a.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: false, reason: 'is-owner' })
    expect(membersOf(a)).toBe(3)
  })
})

describe('Ana stops sharing the trip plan', () => {
  it('makes it her own node again, where it was, and leaves Bea and Cai each a copy of their own', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    a.saveFiles()
    expect(existsSync(manifestOf(a))).toBe(true)
    expect(await a.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    // Ana's side: an ordinary node under Home with its rows, no file in `shared/`, no manifest, nothing of the node in app data.
    expect(a.service.peek(TRIP)).toBeNull()
    expect(heldAs(a)).toBeNull()
    expect(sharedRows(a)).toEqual([])
    expect(sharedNodeOf(a.db, FERRY)).toBeNull()
    expect(a.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(TRIP)).toEqual([HOME_BLOCK_ID])
    expect(a.sharedFile(TRIP)).toBe('')
    expect(existsSync(manifestOf(a))).toBe(false)
    expect(existsSync(nodeDir(a.indexDir, TRIP))).toBe(false)
    expect((await a.service.state()).nodes).toEqual([])
    // She edits it as any node of hers.
    HANDLERS['update_block']?.(a.ctx, { id: FERRY, content: 'Book the late ferry', blockType: null })
    HANDLERS['add_tag']?.(a.ctx, { blockId: PACK, tag: 'errand' })
    expect(a.text(FERRY)).toBe('Book the late ferry')
    // The files hold it as one: its heading and its rows are written in her Notebook's file, and none in `shared/`.
    a.saveFiles()
    expect(readFileSync(join(a.folder, 'home.org'), 'utf8')).toContain('Book the late ferry')
    expect(a.sharedFile(TRIP)).toBe('')
    // The others: a removal each, signed by the node's key, and a copy of their own.
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    expect(purposesOf(room).filter((purpose) => purpose === 'member-removal')).toHaveLength(2)
    // The node's key numbered them above the grants they take back (1 and 2), and started no epoch after: nothing is written in the room again.
    const numbered = controlsOf(scene, room).flatMap((doc) => (doc['purpose'] === 'member-removal' ? [[doc['subject'], doc['seq']]] : []))
    expect(numbered).toEqual([
      [bea.key, 3],
      [cai.key, 4],
    ])
    expect(purposesOf(room)).not.toContain('epoch')
    expect(b.text(copyIdOf(room, 1, FERRY))).toBe('Book the ferry')
    expect(c.text(copyIdOf(room, 2, MAPS))).toBe('The harbour map')
    await until('Ana’s computer has nothing left to send', async () => (await a.service.owed()) === 0)
  })

  it('tells Bea’s windows once her copy is made, with the copy to open', async () => {
    const { a, b } = await trio(scene)
    const room = live(a).room
    expect(await a.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    await until('Bea keeps a copy', () => keeps(b))
    expect(b.events.some((event) => event.kind === 'changed')).toBe(true)
    expect((await b.service.state()).ended).toMatchObject([{ node: TRIP, title: 'Trip plan', copy: copyIdOf(room, 1, TRIP) }])
  })

  it('offline: her node is hers at once, and the removals reach the room after a start in between', async () => {
    const { a, b, c } = await trio(scene)
    a.offline()
    // The key Ana's computer wraps for a device that just joined may still wait for the relay: it goes ahead of the two removals.
    await live(a).idle()
    const waiting = live(a).state.pending.length
    expect(await a.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(heldAs(a)).toBeNull()
    expect(await a.service.owed()).toBe(waiting + 2)
    a.online()
    const a2 = await startedAgain(a)
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    await until('Ana’s computer has nothing left to send', async () => (await a2.service.owed()) === 0)
    expect(a2.service.peek(TRIP)).toBeNull()
  })

  it('is the owner’s alone to do', async () => {
    const { a, b } = await trio(scene)
    expect(await b.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: false, reason: 'not-owner' })
    expect(membersOf(a)).toBe(3)
    expect(heldAs(b)).toEqual({ state: 'open', role: 'edit' })
  })
})

describe('Ana deletes the trip plan she shares', () => {
  it('stops sharing it and sends it to the Trash in one write, and it comes back from the Trash as her own node', async () => {
    const { a, b, c } = await trio(scene)
    expect(await a.service.network({ do: 'stop', node: TRIP, trash: true })).toEqual({ ok: true, node: TRIP })
    expect(inTrash(a, TRIP)).toBe(true)
    expect(heldAs(a)).toBeNull()
    expect(sharedRows(a)).toEqual([])
    expect(a.service.peek(TRIP)).toBeNull()
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    HANDLERS['restore_block']?.(a.ctx, { blockId: TRIP })
    expect(inTrash(a, TRIP)).toBe(false)
    expect(a.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(TRIP)).toEqual([HOME_BLOCK_ID])
    expect(a.text(FERRY)).toBe('Book the ferry')
    expect(sharedNodeOf(a.db, FERRY)).toBeNull()
  })

  it('shared again after an undo, it reaches them as a new share: Bea’s copy is unchanged, and the node waits for her', async () => {
    const instance = testInstance([
      { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
      { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
    ])
    // Both by the handles the instance names them by, so the second share reaches Bea's inbox.
    const [a, b] = [personOf(scene, 'ana', { instance }), personOf(scene, 'bea', { instance })]
    await Promise.all([a.service.settle(), b.service.settle()])
    const found = await a.service.network({ do: 'find', typed: '@bea' })
    if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
    const share = { do: 'share', node: TRIP, person: bea.key, role: 'edit' } as const
    expect(await a.service.network(share)).toEqual({ ok: true, node: TRIP })
    expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    createBlock(b.ctx, `Packing: [[id:${TRIP}][Trip plan]]`, null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID))
    const room = live(a).room
    expect(await a.service.network({ do: 'stop', node: TRIP, trash: true })).toMatchObject({ ok: true })
    await until('Bea keeps a copy', () => keeps(b))
    const copy = present(keptCopyOf(b))
    // What the window's undo does: the node out of the Trash, then shared with whom it was shared with.
    HANDLERS['restore_block']?.(a.ctx, { blockId: TRIP })
    expect(await a.service.network(share)).toEqual({ ok: true, node: TRIP })
    expect(live(a).room).not.toBe(room)
    const request = await requestAt(b)
    expect(request.node).toBe(TRIP)
    expect(b.service.peek(TRIP)).toBeNull()
    expect(keptCopyOf(b)).toBe(copy)
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    expect(await acceptRequest(b, request)).toEqual({ ok: true, node: TRIP })
    await until('Bea reads Ana’s words in the node', () => b.text(FERRY) === 'Early: Book the ferry')
    expect(b.text(copy)).toBe('Trip plan')
    const inCopy = b.db.prepare("SELECT count(*) FROM blocks WHERE content = 'Book the ferry'").pluck().get()
    expect(inCopy).toBe(1)
  }, 30_000)

  it('cut short by a stop of the computer, after the removals were kept and before her index changed, is finished at the next start', async () => {
    const { a, b, c } = await trio(scene)
    // The next write of the index fails, as on a computer that stops there.
    const cut = vi.spyOn(a.db, 'transaction').mockImplementationOnce(() => {
      throw new Error('the computer stopped')
    })
    await a.service.network({ do: 'stop', node: TRIP, trash: true }).catch(() => null)
    cut.mockRestore()
    expect(heldAs(a)).not.toBeNull()
    expect(inTrash(a, TRIP)).toBe(false)
    const a2 = await startedAgain(a)
    expect(heldAs(a2)).toBeNull()
    expect(inTrash(a2, TRIP)).toBe(true)
    expect(a2.service.peek(TRIP)).toBeNull()
    expect(existsSync(nodeDir(a2.indexDir, TRIP))).toBe(false)
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    await until('Ana’s computer has nothing left to send or to finish', async () => (await a2.service.owed()) === 0)
    // And the start after that finds nothing to do.
    const a3 = await startedAgain(a2)
    expect(inTrash(a3, TRIP)).toBe(true)
    expect(a3.service.peek(TRIP)).toBeNull()
  }, 30_000)

  it('by a member is refused: only their own place of it could go, which waits for a later stage', async () => {
    const { a, b } = await trio(scene)
    expect(await b.service.network({ do: 'stop', node: TRIP, trash: true })).toEqual({ ok: false, reason: 'not-owner' })
    expect(membersOf(a)).toBe(3)
    expect(inTrash(b, TRIP)).toBe(false)
  })
})

describe('Ana’s stop waits for its Undo notice to close (#2361)', () => {
  /** A timer on which the notice holds until the test says it closed: every other wait passes in a fiftieth of its time. */
  const noticeHolds: Wait = (ms, then) => (ms === HELD_STOP_MS ? () => undefined : quickWait(ms, then))
  const holding = { wait: noticeHolds }
  const removalsIn = (room: string): number => purposesOf(room).filter((purpose) => purpose === 'member-removal').length
  /** Long enough for a stop that went to reach Bea, which takes well under a second here. */
  const aMoment = () => new Promise((done) => setTimeout(done, 400))

  it('changes nothing for Bea and Cai when Ana undoes inside it: their node stays live, and hers is shared again in its room', async () => {
    const { a, b, c } = await trio(scene, holding)
    const room = live(a).room
    const [beas, cais] = [live(b), live(c)]
    expect(await a.service.network({ do: 'stop', node: TRIP, trash: true, hold: true })).toEqual({ ok: true, node: TRIP })
    // Ana's side at once: the node is in her Trash, and nothing of its sharing runs.
    expect(inTrash(a, TRIP)).toBe(true)
    expect(heldAs(a)).toBeNull()
    expect(a.service.peek(TRIP)).toBeNull()
    await aMoment()
    expect(removalsIn(room)).toBe(0)
    // What the window's undo does: the node out of the Trash, then the stop taken back.
    HANDLERS['restore_block']?.(a.ctx, { blockId: TRIP })
    expect(await a.service.network({ do: 'take-back-stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(live(a).room).toBe(room)
    expect(heldAs(a)).toEqual({ state: 'open', role: 'edit' })
    expect(sharedNodeOf(a.db, FERRY)).toBe(TRIP)
    expect(inTrash(a, TRIP)).toBe(false)
    await until('Ana reads three members again', () => membersOf(a) === 3)
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Bea and Cai read Ana’s words in the node', () => [b, c].every((one) => one.text(FERRY) === 'Early: Book the ferry'))
    // Nothing reached the room: the same node ran on Bea's and Cai's computers throughout, with no copy and no notice.
    expect(removalsIn(room)).toBe(0)
    expect([live(b), live(c)]).toEqual([beas, cais])
    expect(keeps(b) || keeps(c)).toBe(false)
    expect((await b.service.state()).ended).toEqual([])
    await until('Ana’s computer has nothing left to send', async () => (await a.service.owed()) === 0)
    // The notice that closes after the Undo lets nothing go.
    expect(await a.service.network({ do: 'release-stop', node: TRIP })).toEqual({ ok: false, reason: 'not-found' })
    await aMoment()
    expect(removalsIn(room)).toBe(0)
  }, 30_000)

  it('sends the stop once the notice closes, and Bea and Cai each keep a copy', async () => {
    const { a, b, c } = await trio(scene, holding)
    const room = live(a).room
    const beas = live(b)
    expect(await a.service.network({ do: 'stop', node: TRIP, hold: true })).toEqual({ ok: true, node: TRIP })
    expect(heldAs(a)).toBeNull()
    // The node's files wait with the stop, for an Undo to make it live again from them.
    expect(existsSync(nodeDir(a.indexDir, TRIP))).toBe(true)
    await aMoment()
    expect(removalsIn(room)).toBe(0)
    expect(live(b)).toBe(beas)
    expect(await a.service.network({ do: 'release-stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(existsSync(nodeDir(a.indexDir, TRIP))).toBe(false)
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    expect(removalsIn(room)).toBe(2)
    await until('Ana’s computer has nothing left to send', async () => (await a.service.owed()) === 0)
    // Too late for an Undo to take it back: the window's Undo shares the node anew.
    expect(await a.service.network({ do: 'take-back-stop', node: TRIP })).toEqual({ ok: false, reason: 'not-found' })
  }, 30_000)

  it('sends the stop by itself once its time is long past, as for a window that closed without saying so', async () => {
    const { a, b, c } = await trio(scene)
    expect(await a.service.network({ do: 'stop', node: TRIP, hold: true })).toEqual({ ok: true, node: TRIP })
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    expect(existsSync(nodeDir(a.indexDir, TRIP))).toBe(false)
    await until('Ana’s computer has nothing left to send', async () => (await a.service.owed()) === 0)
  }, 30_000)

  it('sends the stop when Ana quits inside the notice: the node’s files go at the quit, and the next start sends what waits', async () => {
    const { a, b, c } = await trio(scene, holding)
    const room = live(a).room
    expect(await a.service.network({ do: 'stop', node: TRIP, trash: true, hold: true })).toEqual({ ok: true, node: TRIP })
    await a.service.stop()
    expect(existsSync(nodeDir(a.indexDir, TRIP))).toBe(false)
    // Nothing is begun as the line closes, so nothing can reach the relay twice.
    expect(removalsIn(room)).toBe(0)
    const a2 = await startedAgain(a)
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    expect(removalsIn(room)).toBe(2)
    expect(inTrash(a2, TRIP)).toBe(true)
    expect(a2.service.peek(TRIP)).toBeNull()
    await until('Ana’s computer has nothing left to send', async () => (await a2.service.owed()) === 0)
  }, 30_000)

  it('sends the stop at the next start after a crash inside the notice, which left it held', async () => {
    const { a, b, c } = await trio(scene, holding)
    const room = live(a).room
    const beas = live(b)
    expect(await a.service.network({ do: 'stop', node: TRIP, trash: true, hold: true })).toEqual({ ok: true, node: TRIP })
    // A crash: Aleph ends without its quit's work.
    const crash = vi.spyOn(Endings.prototype, 'letHeldGo').mockImplementation(() => undefined)
    await a.service.stop()
    crash.mockRestore()
    expect(existsSync(nodeDir(a.indexDir, TRIP))).toBe(true)
    await aMoment()
    expect(removalsIn(room)).toBe(0)
    expect(live(b)).toBe(beas)
    const a2 = await startedAgain(a)
    expect(existsSync(nodeDir(a2.indexDir, TRIP))).toBe(false)
    expect(a2.service.peek(TRIP)).toBeNull()
    expect(heldAs(a2)).toBeNull()
    expect(inTrash(a2, TRIP)).toBe(true)
    await until('Bea and Cai each keep a copy', () => keeps(b) && keeps(c))
    expect(removalsIn(room)).toBe(2)
    await until('Ana’s computer has nothing left to send', async () => (await a2.service.owed()) === 0)
  }, 30_000)

  it('leaves the invitation Bea hasn’t answered in her inbox through an Undo inside the notice, and she can still accept it', async () => {
    const instance = testInstance([
      { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
      { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
    ])
    const [a, b] = [personOf(scene, 'ana', { instance, ...holding }), personOf(scene, 'bea', { instance })]
    await Promise.all([a.service.settle(), b.service.settle()])
    const found = await a.service.network({ do: 'find', typed: '@bea' })
    if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    const request = await requestAt(b)
    expect(await a.service.network({ do: 'stop', node: TRIP, hold: true })).toEqual({ ok: true, node: TRIP })
    expect(await a.service.network({ do: 'take-back-stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    await a.service.inbox()
    await aMoment()
    expect(await readInbox(b)).toMatchObject([{ room: request.room }])
    expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    await until('Bea reads the node', () => b.text(FERRY) === 'Book the ferry')
  }, 30_000)

  it('takes back the invitation Bea hasn’t answered once the held stop goes', async () => {
    const instance = testInstance([
      { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
      { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
    ])
    const [a, b] = [personOf(scene, 'ana', { instance, ...holding }), personOf(scene, 'bea', { instance })]
    await Promise.all([a.service.settle(), b.service.settle()])
    const found = await a.service.network({ do: 'find', typed: '@bea' })
    if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    await requestAt(b)
    expect(await a.service.network({ do: 'stop', node: TRIP, hold: true })).toEqual({ ok: true, node: TRIP })
    await a.service.inbox()
    expect(await readInbox(b)).toHaveLength(1)
    expect(await a.service.network({ do: 'release-stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    await until('the invitation left Bea’s inbox', async () => {
      await a.service.inbox()
      return (await readInbox(b)).length === 0
    })
  }, 30_000)
})

// Each ending writes the mark that its stay ended, which the workspace's document carries to the person's other
// computers (docs/plans/accepted-stay.md, R3): chosen at a leave or the owner's own stop, not at a removal. Bea's
// grant is the node key's first statement and Cai's its second.
describe('the mark an ending leaves for the person’s other computers', () => {
  const marks = (one: Member): unknown[] => one.db.prepare('SELECT node_id, room, stay, by_choice FROM shared_stays_ended ORDER BY stay').all()

  it('is Bea’s choice at her leave, and no one’s at Ana’s removal of Cai', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    expect(await b.service.network({ do: 'leave', node: TRIP })).toMatchObject({ ok: true, node: TRIP })
    expect(marks(b)).toEqual([{ node_id: TRIP, room, stay: 1, by_choice: 1 }])
    expect(await a.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    await until('Cai’s computer let the node go', () => c.service.peek(TRIP) === null && heldAs(c) === null)
    expect(marks(c)).toEqual([{ node_id: TRIP, room, stay: 2, by_choice: 0 }])
    expect(marks(a)).toEqual([])
  })

  it('is Ana’s choice at her stop, of her own stay, and her Undo inside the notice takes it away', async () => {
    const { a } = await trio(scene, { wait: (ms, then) => (ms === HELD_STOP_MS ? () => undefined : quickWait(ms, then)) })
    const room = live(a).room
    expect(await a.service.network({ do: 'stop', node: TRIP, hold: true })).toEqual({ ok: true, node: TRIP })
    expect(marks(a)).toEqual([{ node_id: TRIP, room, stay: 0, by_choice: 1 }])
    expect(await a.service.network({ do: 'take-back-stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(marks(a)).toEqual([])
  }, 30_000)
})
