// Leaving a shared node, stopping its sharing, and its owner's delete (docs/plans/shared-node.md, SN4 step 3;
// docs/plans/network.md, rules 18 to 20), on each side: what the person who did it holds after, what the others hold,
// and what the room's log says. Each is signed and kept on the computer until the relay takes it, so it holds through
// a line that is down and a start in between. The relay runs in this process, over a real socket. Every name and text
// is invented.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openKeyWrap } from '@aleph/identity'
import { HOME_BLOCK_ID, type KeyWrap } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bea, beaLaptop, cai } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay } from '../../../../relay/src/test-support/relay.js'
import { HANDLERS } from '../ipc/registry.js'
import { sharedNodeOf } from '../services/shared-guard.js'
import { nodeDir } from './node-store.js'
import { controlsOf, heldAs, live, membersOf, purposesOf as purposes, trio, type Scene } from './test-endings.js'
import { FERRY, MAPS, PACK, TRIP, member, removeRoots, until, type Member } from './test-support.js'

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
const isFrozen = (one: Member): boolean => one.service.peek(TRIP) === null && heldAs(one)?.state === 'ended'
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
  it('keeps her copy as it is, tells the room with a leave her computer signed, and Ana’s Aleph starts a new key', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP })
    // Her side: at once, whatever the relay does.
    expect(isFrozen(b)).toBe(true)
    expect(existsSync(nodeDir(b.indexDir, TRIP))).toBe(false)
    expect(b.text(FERRY)).toBe('Book the ferry')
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
    expect(b.text(FERRY)).toBe('Book the ferry')
  })

  it('offline: the copy is kept at once, and the leave reaches the room after a start in between', async () => {
    const { a, b } = await trio(scene)
    b.offline()
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(isFrozen(b)).toBe(true)
    expect(membersOf(a)).toBe(3)
    b.online()
    const b2 = await startedAgain(b)
    await until('Ana reads that Bea left', () => membersOf(a) === 2)
    expect(isFrozen(b2)).toBe(true)
    await until('Bea’s computer has nothing left to send', async () => (await b2.service.owed()) === 0)
  })

  it('holds when Ana changed what Bea may do before the leave reached the room: Bea’s Aleph says it again for the grant that stands', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    b.offline()
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    await until('the relay took Ana’s word', () => live(a).state.pending.length === 0)
    // Bea hasn't heard it. Her leave gives up grant 1, and Ana's later word about her is numbered 3: by the numbers she is in the room still.
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP })
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Ana’s words are in her index', () => a.text(FERRY)?.startsWith('Early: ') === true)
    b.online()
    // Her Aleph reads the log whole, finds its leave stored after the grant that stands, and gives that one up too.
    const leaves = (): unknown[] => controlsOf(scene, room).flatMap((doc) => (doc['leave'] === undefined ? [] : [(doc['leave'] as { grant: number }).grant]))
    await until('the room holds a leave of each grant', () => leaves().join() === '1,3')
    await until('Ana and Cai read two members', () => [a, c].every((one) => membersOf(one) === 2))
    // The copy stayed as it was throughout: nothing Ana wrote after reached it.
    expect(isFrozen(b)).toBe(true)
    expect(b.text(FERRY)).toBe('Book the ferry')
    await until('Bea’s computer has nothing left to send', async () => (await b.service.owed()) === 0)
    // A start later, the relay turns her computer away with the leave that holds, and nothing more is said.
    const b2 = await startedAgain(b)
    await until('Bea’s computer is at rest', async () => (await b2.service.owed()) === 0)
    expect(isFrozen(b2)).toBe(true)
    expect(b2.text(FERRY)).toBe('Book the ferry')
    expect(leaves().join()).toBe('1,3')
  }, 20_000)

  it('names Ana on the copy, and Bea’s delete of the copy sends it to the Trash as a node of her own', async () => {
    const { a, b } = await trio(scene)
    expect(await b.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect((await b.service.state()).ended).toEqual([{ node: TRIP, title: 'Trip plan', owner: live(a).state.owner, ownerName: 'Ana Lima' }])
    // The copy alone goes, by the same action the owner's delete takes. Stopping what isn't shared is nothing to do.
    expect(await b.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: false, reason: 'not-found' })
    expect(await b.service.network({ do: 'stop', node: TRIP, trash: true })).toEqual({ ok: true, node: TRIP })
    expect(inTrash(b, TRIP)).toBe(true)
    expect(heldAs(b)).toBeNull()
    expect(sharedRows(b)).toEqual([])
    expect((await b.service.state()).ended).toEqual([])
    await until('Ana reads that Bea left', () => membersOf(a) === 2)
    // Out of the Trash it is a node of Bea's own, which takes her changes.
    HANDLERS['restore_block']?.(b.ctx, { blockId: TRIP })
    HANDLERS['update_block']?.(b.ctx, { id: FERRY, content: 'Book the late ferry', blockType: null })
    expect(b.text(FERRY)).toBe('Book the late ferry')
  })

  it('is not for the owner, who stops sharing the node', async () => {
    const { a } = await trio(scene)
    expect(await a.service.network({ do: 'leave', node: TRIP })).toEqual({ ok: false, reason: 'is-owner' })
    expect(membersOf(a)).toBe(3)
  })
})

describe('Ana stops sharing the trip plan', () => {
  it('makes it her own node again, where it was, and leaves Bea and Cai each a copy that stays as it is', async () => {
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
    // The others: a removal each, signed by the node's key, and a copy that stays.
    await until('Bea and Cai each keep a copy', () => isFrozen(b) && isFrozen(c))
    expect(purposesOf(room).filter((purpose) => purpose === 'member-removal')).toHaveLength(2)
    // The node's key numbered them above the grants they take back (1 and 2), and started no epoch after: nothing is written in the room again.
    const numbered = controlsOf(scene, room).flatMap((doc) => (doc['purpose'] === 'member-removal' ? [[doc['subject'], doc['seq']]] : []))
    expect(numbered).toEqual([
      [bea.key, 3],
      [cai.key, 4],
    ])
    expect(purposesOf(room)).not.toContain('epoch')
    expect(b.text(FERRY)).toBe('Book the ferry')
    expect(c.text(MAPS)).toBe('The harbour map')
    await until('Ana’s computer has nothing left to send', async () => (await a.service.owed()) === 0)
  })

  it('tells Bea’s windows of her copy from the moment the node stops being live: no state they are sent leaves it out of both lists', async () => {
    const { a, b } = await trio(scene)
    // What each state Bea's windows are sent says of the node: live, ended, or neither.
    const said: Array<Promise<string>> = []
    const push = b.events.push.bind(b.events)
    b.events.push = (...events) => {
      for (const event of events)
        if (event.kind === 'changed')
          said.push(
            b.service.state().then(({ nodes, ended }) => {
              if (nodes.some(({ node }) => node === TRIP)) return 'live'
              return ended.some(({ node }) => node === TRIP) ? 'ended' : 'neither'
            }),
          )
      return push(...events)
    }
    expect(await a.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    await until('Bea keeps a copy', () => isFrozen(b))
    const states = await Promise.all(said)
    expect(states).toContain('ended')
    expect(states).not.toContain('neither')
  })

  it('offline: her node is hers at once, and the removals reach the room after a start in between', async () => {
    const { a, b, c } = await trio(scene)
    a.offline()
    expect(await a.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
    expect(heldAs(a)).toBeNull()
    expect(await a.service.owed()).toBe(2)
    a.online()
    const a2 = await startedAgain(a)
    await until('Bea and Cai each keep a copy', () => isFrozen(b) && isFrozen(c))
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
    await until('Bea and Cai each keep a copy', () => isFrozen(b) && isFrozen(c))
    HANDLERS['restore_block']?.(a.ctx, { blockId: TRIP })
    expect(inTrash(a, TRIP)).toBe(false)
    expect(a.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(TRIP)).toEqual([HOME_BLOCK_ID])
    expect(a.text(FERRY)).toBe('Book the ferry')
    expect(sharedNodeOf(a.db, FERRY)).toBeNull()
  })

  it('shared again with the same people after an undo, reaches the copies they kept, which go live again', async () => {
    const { a, b } = await trio(scene)
    expect(await a.service.network({ do: 'stop', node: TRIP, trash: true })).toMatchObject({ ok: true })
    await until('Bea keeps a copy', () => isFrozen(b))
    // What the window's undo does: the node out of the Trash, then shared with whom it was shared with.
    HANDLERS['restore_block']?.(a.ctx, { blockId: TRIP })
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    expect(await a.service.network({ do: 'share', node: TRIP, person: cai.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    // The node names them at once, by the cards they wrote in it before: Ana's Share window needs no answer from them to say who they are.
    const cards = a.service.peek(TRIP)?.document.members() ?? new Map<string, { profile: { name?: string } }>()
    expect([bea.key, cai.key].map((key) => cards.get(key)?.profile.name)).toEqual(['Bea Sousa', 'Cai Reis'])
    // Bea holds no handle here, so her Aleph keeps no line up for a copy: it asks at its next start.
    const b2 = await startedAgain(b)
    await until('Bea’s copy is live again', () => heldAs(b2)?.state === 'open' && b2.service.peek(TRIP)?.writing() !== null)
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Bea reads Ana’s words', () => b2.text(FERRY)?.startsWith('Early: ') === true)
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
    await until('Bea and Cai each keep a copy', () => isFrozen(b) && isFrozen(c))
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
