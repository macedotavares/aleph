// Taking someone out of a shared node (docs/plans/shared-node.md, SN4 step 3, D27): the owner's Aleph signs the
// removal, starts a new epoch, and wraps its key for everyone who stays, in one write. The tests hold what must be
// true after it on each side, with a member away through it, with a relay that lies, and with a stop between the new
// key and its wraps. The relay runs in this process, over a real socket. Every name and text is invented.

import { makeEpoch, makeMemberGrant, makeMemberRemoval, makeWrap, openKeyWrap, sealChange } from '@aleph/identity'
import type { KeyWrap, RoomControl } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaLaptop, bea, beaLaptop, cai, garden } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, nextId, startTestRelay } from '../../../../relay/src/test-support/relay.js'
import { controlsOf, live, membersOf, person, purposesOf, trio, type Scene } from './test-endings.js'
import { checkAndOpen, checkpointFrame, sealRecord } from './envelope.js'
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

const wrapsOf = (room: string, epoch: number): KeyWrap[] =>
  controlsOf(scene, room).filter((doc): doc is Record<string, unknown> & KeyWrap => (doc['wrap'] as { epoch?: number } | undefined)?.epoch === epoch)

/** The mark of a document a test hands a node as its relay would. */
const MARK = 'ab'.repeat(16)

/** Ana takes Bea out away from the relay, and Cai asks to join with his link meanwhile: back on the line, Ana hears his request while the epoch the removal started still waits for the relay. */
async function caiAsksMeanwhile(): Promise<{ a: Member; c: Member; room: string }> {
  const [a, b, c] = [person(scene, 'ana'), person(scene, 'bea'), person(scene, 'cai')]
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const forBea = await a.service.invite(TRIP)
  if (!forBea.ok) throw new Error(`the invitation was refused: ${forBea.reason}`)
  expect(await b.service.join(forBea.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined && membersOf(a) === 2)
  const forCai = await a.service.invite(TRIP)
  if (!forCai.ok) throw new Error(`the invitation was refused: ${forCai.reason}`)
  const room = live(a).room
  a.offline()
  expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
  expect(await c.service.join(forCai.link)).toEqual({ ok: true })
  await until('the relay holds Cai’s request', () => scene.relay.store.knocks(room).length === 1)
  return { a, c, room }
}

/** Cai in the room with the key of epoch 1 alone, the records of epoch 0 waiting at his computer, and no checkpoint stored until `release`. */
async function caiWaits(): Promise<{ a: Member; c: Member; room: string; release: () => void }> {
  const { a, c, room } = await caiAsksMeanwhile()
  const held = vi.spyOn(scene.relay.store, 'putCheckpoint').mockImplementation(() => {
    throw new Error('held back by the test')
  })
  a.online()
  await until('Cai holds the key of epoch 1 and records he can’t open', () => {
    const node = c.service.peek(TRIP)
    return node?.keys.epochs.has(1) === true && !node.keys.epochs.has(0) && node.caughtUp && node.waiting
  })
  return {
    a,
    c,
    room,
    release: () => {
      held.mockRestore()
    },
  }
}

describe('Ana takes Bea out of the trip plan', () => {
  it('signs the removal, starts epoch 1 and wraps its key for Ana and Cai alone, and the three then stand apart', async () => {
    const { a, b, c } = await trio(scene)
    const room = live(a).room
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toEqual({ ok: true, node: TRIP })
    await until('Ana and Cai read two members at epoch 1', () => [a, c].every((one) => membersOf(one) === 2 && live(one).writing()?.epoch === 1))
    await until('the relay took everything Ana signed', () => live(a).state.pending.length === 0)
    const log = controlsOf(scene, room)
    const purposes = purposesOf(scene, room)
    // The removal stands before the epoch: no member wraps the new key for someone its roster still holds.
    expect(purposes.indexOf('member-removal')).toBeGreaterThan(0)
    expect(purposes.indexOf('epoch')).toBeGreaterThan(purposes.indexOf('member-removal'))
    // The node's key numbered them above the two grants (1 and 2), the removal first: it holds over Bea's grant by its number.
    expect(log.flatMap((doc) => (doc['purpose'] === 'member-removal' || doc['purpose'] === 'epoch' ? [[doc['purpose'], doc['seq']]] : []))).toEqual([
      ['member-removal', 3],
      ['epoch', 4],
    ])
    expect(live(c).roster()?.seq).toBe(4)
    const wraps = wrapsOf(room, 1)
    expect(wraps.map(({ wrap }) => wrap.to).sort()).toEqual(expect.arrayContaining([a.actor.person, cai.key, a.actor.device]))
    // Nothing of epoch 1 is for Bea or her computer, and none of it opens with her keys.
    expect(wraps.some(({ wrap }) => wrap.to === bea.key || wrap.to === beaLaptop.key)).toBe(false)
    expect(wraps.every((wrap) => openKeyWrap(wrap, bea.seed) === null && openKeyWrap(wrap, beaLaptop.seed) === null)).toBe(true)
    // What Ana writes now reaches Cai, and Bea's copy stays where it was.
    const before = b.text(FERRY)
    const window = a.window(TRIP)
    window.type(FERRY, 0, 'Early: ')
    await until('Cai reads Ana’s words', () => c.text(FERRY)?.startsWith('Early: ') === true)
    expect(b.text(FERRY)).toBe(before)
  })

  // #2411: the relay refused the epoch sent again as stale, and Ana's computer dropped the key and the wraps it had made.
  it('with the epoch stored by the relay and its answer lost, keeps the key it made and hands it to Cai', async () => {
    let room: string | null = null
    const { a, c } = await trio(scene, {
      hears: (message) => {
        if (room === null || !purposesOf(scene, room).includes('epoch')) return [message]
        room = null
        a.offline()
        return []
      },
    })
    room = live(a).room
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the answer to the epoch was lost', () => room === null)
    a.online()
    await until('the relay took everything Ana signed', () => live(a).state.pending.length === 0)
    await until('Ana and Cai hold the key of epoch 1', () => [a, c].every((one) => live(one).writing()?.epoch === 1))
    expect(purposesOf(scene, live(a).room).filter((purpose) => purpose === 'epoch')).toHaveLength(1)
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Cai reads Ana’s words', () => c.text(FERRY)?.startsWith('Early: ') === true)
  })

  it('leaves Bea’s later record refused by the relay and by each member', async () => {
    const { a, c } = await trio(scene)
    const node = live(a)
    const old = new Uint8Array(node.keys.epochs.get(0) ?? [])
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Cai reads epoch 1', () => live(c).writing()?.epoch === 1)
    // Bea's computer seals one more change under the key it holds, as a member's Aleph does, and puts it by hand.
    const { signed, sealed } = sealChange(
      { room: node.room, author: bea.key, epoch: 0, kind: 'update', peer: '77', bytes: new TextEncoder().encode('After the removal') },
      old,
      beaLaptop.seed,
      beaLaptop.proof,
    )
    const line = await connect(scene.relay, beaLaptop)
    const answer = await line.ask({ type: 'put-record', id: nextId(), room: node.room, envelope: signed, bytes: Buffer.from(sealed).toString('base64') })
    line.close()
    expect(answer).toMatchObject({ type: 'error' })
    // Handed to a member all the same, by a relay that kept it, the record fails its own checks there.
    for (const one of [a, c]) {
      const held = live(one)
      const n = held.state.heard.record + 1
      const roster = held.rosters.at(held.room, held.state.controls, n, [])
      const taken = checkAndOpen(
        { envelope: signed, sealed },
        { room: held.room, controls: held.state.controls, keys: held.keys.epochs, peers: held.state.peers },
        roster,
        [],
      )
      expect(taken.ok).toBe(false)
    }
  })

  it('reaches Cai, who was away and typing: his words are sealed again under the new key', async () => {
    const { a, c } = await trio(scene)
    c.offline()
    const window = c.window(TRIP)
    window.type(PACK, 0, 'Tent first. ')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Ana writes at epoch 1', () => live(a).writing()?.epoch === 1)
    c.online()
    await until('Ana reads what Cai typed while away', () => a.text(PACK)?.startsWith('Tent first. ') === true)
    const room = live(a).room
    const epochs = scene.relay.store
      .records(room, 0)
      .map((record) => (JSON.parse(new TextDecoder().decode(record.envelope)) as { change: { epoch: number; author: string } }).change)
    expect(epochs.filter(({ author }) => author === cai.key).at(-1)?.epoch).toBe(1)
  })

  it('away from the relay, then takes Cai out too: the second key is for Ana alone, and each removal holds by its number', async () => {
    const { a } = await trio(scene)
    const room = live(a).room
    a.offline()
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    expect(await a.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    // Nothing reached the relay: the second change reads the first among what waits.
    const waiting = live(a).state.pending
    expect(waiting.flatMap((doc) => ('seq' in doc ? [[doc.purpose, doc.seq]] : []))).toEqual([
      ['member-removal', 3],
      ['epoch', 4],
      ['member-removal', 5],
      ['epoch', 6],
    ])
    const second = waiting.flatMap((doc) => ('wrap' in doc && doc.wrap.epoch === 2 ? [doc.wrap.to] : []))
    expect(second.sort()).toEqual([a.actor.person, a.actor.device].sort())
    a.online()
    await until('Ana is alone at epoch 2', () => membersOf(a) === 1 && live(a).writing()?.epoch === 2 && live(a).state.pending.length === 0)
    expect(wrapsOf(room, 2).some(({ wrap }) => [bea.key, beaLaptop.key, cai.key].includes(wrap.to))).toBe(false)
  })

  it('gives Cai, whose link Ana answers right after, the key of the epoch the removal started, with nothing written between', async () => {
    const { a, c, room } = await caiAsksMeanwhile()
    // Cai is away until the room holds the new epoch's checkpoint, which is all he can read of the node.
    c.offline()
    a.online()
    await until(
      'the relay holds Cai’s grant and a checkpoint of epoch 1',
      () => scene.relay.store.knocks(room).length === 0 && scene.relay.store.checkpoint(room)?.epoch === 1,
    )
    c.online()
    await until('Cai writes at epoch 1', () => c.service.peek(TRIP)?.writing()?.epoch === 1 && c.text(MAPS) !== undefined)
    expect(live(c).keys.epochs.has(0)).toBe(false)
    c.window(TRIP).type(FERRY, 0, 'Cai: ')
    await until('Ana reads Cai’s words', () => a.text(FERRY)?.startsWith('Cai: ') === true)
  }, 30_000)

  // #2316: the records of epoch 0 waited at the head of Cai's queue for a key nobody gives him, and the checkpoint behind them was never read.
  it('opens the node for Cai who followed it before the new epoch’s checkpoint was stored, once that checkpoint arrives', async () => {
    const { a, c, release } = await caiWaits()
    expect(c.text(MAPS)).toBeUndefined()
    release()
    // The line that comes up again sends what waits, as the relay's next answer would.
    a.offline()
    a.online()
    await until('Cai’s index holds the node', () => c.text(MAPS) !== undefined)
    expect(live(c).waiting).toBe(false)
    c.window(TRIP).type(FERRY, 0, 'Cai: ')
    await until('Ana reads Cai’s words', () => a.text(FERRY)?.startsWith('Cai: ') === true)
  }, 30_000)

  it('keeps a record that no checkpoint covers waiting for its key', async () => {
    const { a, c, room } = await caiWaits()
    const [from, to] = [live(a), live(c)]
    // Ana may have written under the new key already, which Cai reads: the last record under the old one is what he can't.
    const last =
      scene.relay.store
        .records(room, 0)
        .filter(({ epoch }) => epoch === 0)
        .at(-1)?.n ?? 0
    expect(last).toBeGreaterThan(0)
    const key = from.keys.epochs.get(1)
    if (key === undefined) throw new Error('Ana holds no key of epoch 1')
    const hand = async (n: number, covers: number): Promise<void> => {
      const bytes = checkpointFrame(from.document.snapshot(), from.state.peers, from.state.persons)
      const sealed = await sealRecord(a.actor, { room, epoch: 1, kind: 'checkpoint', peer: from.document.peer, bytes }, key)
      to.hear({ type: 'record', room, n, mark: MARK, envelope: sealed.envelope, bytes: sealed.bytes, covers })
      await to.idle()
    }
    // Numbers far above the room's own, so that nothing Ana still sends takes one.
    await hand(1001, last - 1)
    expect([to.waiting, c.text(MAPS)]).toEqual([true, undefined])
    // The next checkpoint covers it, and the node opens.
    await hand(1002, 1001)
    await until('Cai’s index holds the node', () => c.text(MAPS) !== undefined)
    expect(to.waiting).toBe(false)
  }, 30_000)

  it('is refused to anyone but the owner, and for the owner themself', async () => {
    const { a, b } = await trio(scene)
    expect(await b.service.network({ do: 'remove', node: TRIP, person: cai.key })).toEqual({ ok: false, reason: 'not-owner' })
    expect(await a.service.network({ do: 'remove', node: TRIP, person: a.actor.person })).toEqual({ ok: false, reason: 'not-owner' })
    expect(await a.service.network({ do: 'remove', node: TRIP, person: garden.key })).toEqual({ ok: false, reason: 'not-found' })
    expect(membersOf(a)).toBe(3)
  })
})

describe('two of Ana’s computers start an epoch at the same moment', () => {
  it('keeps the first, drops the second’s key and wraps, and starts another for the removal that came after', async () => {
    const { a, c } = await trio(scene)
    const node = live(a)
    const seed = new Uint8Array(node.keys.node ?? [])
    a.offline()
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    // Her laptop starts epoch 1 first, with a key of its own, wrapped for the three who are members as it reads the room.
    const other = new Uint8Array(32).fill(9)
    const line = await connect(scene.relay, anaLaptop)
    const wraps = [ana.key, bea.key, cai.key].map((to) =>
      makeWrap({ room: node.room, epoch: 1, epochKey: other, to, kind: 'person' }, anaLaptop.seed, anaLaptop.proof),
    )
    // It takes the next number as it reads the room, which is the one the desktop gave its removal: the two don't meet.
    const control = makeEpoch(seed, { epoch: 1, seq: (node.roster()?.seq ?? 0) + 1, at: AT })
    expect(await line.ask({ type: 'put-control', id: nextId(), room: node.room, control, wraps })).toMatchObject({ type: 'ack' })
    line.close()
    a.online()
    // Ana's desktop takes the laptop's key for epoch 1, and its removal, which landed after that epoch, gets epoch 2.
    await until('Ana and Cai write at epoch 2', () => [a, c].every((one) => live(one).writing()?.epoch === 2 && membersOf(one) === 2))
    expect(Buffer.from(live(a).keys.epochs.get(1) ?? []).equals(Buffer.from(other))).toBe(true)
    await until('the relay took everything Ana signed', () => live(a).state.pending.length === 0)
    expect(wrapsOf(node.room, 2).some(({ wrap }) => wrap.to === bea.key || wrap.to === beaLaptop.key)).toBe(false)
    expect(wrapsOf(node.room, 1).filter(({ signer }) => signer.device === a.actor.device)).toEqual([])
  })
})

describe('a relay that lies', () => {
  it('changes nobody’s roster with a removal the node’s key did not sign', async () => {
    const { a, c } = await trio(scene)
    const node = live(c)
    // Signed by another node's key, and one signed by the right key with its subject changed after.
    const other = makeMemberRemoval(garden.seed, { person: bea.key, seq: 9, at: AT + 3_600_000 })
    const real = makeMemberRemoval(live(a).keys.node ?? new Uint8Array(32), { person: cai.key, seq: 9, at: AT + 3_600_000 })
    const forged = [other, { ...other, issuer: node.room }, { ...real, subject: bea.key }]
    let n = node.state.heard.control
    for (const control of forged) node.hear({ type: 'control', room: node.room, n: ++n, mark: MARK, records: 0, control: control as RoomControl })
    await node.idle()
    expect(membersOf(c)).toBe(3)
    expect(node.writing()?.epoch).toBe(0)
  })

  it('takes nobody out with an old removal sent again after the owner let them back in', async () => {
    const { a, c } = await trio(scene)
    const owner = live(a)
    const seed = owner.keys.node ?? new Uint8Array(32)
    const seq = owner.roster()?.seq ?? 0
    const removal = makeMemberRemoval(seed, { person: bea.key, seq: seq + 1, at: AT + 600_000 })
    const again = makeMemberGrant(seed, { person: bea.key, role: 'edit', seq: seq + 2, at: AT + 1_200_000 })
    const node = live(c)
    let n = node.state.heard.control
    for (const control of [removal, again, removal]) node.hear({ type: 'control', room: node.room, n: ++n, mark: MARK, records: 0, control })
    await node.idle()
    expect(node.roster()?.members.map((held) => held.person)).toContain(bea.key)
  })

  it('takes nobody out with a removal numbered below the grant that stands, whatever time it carries and wherever it is stored', async () => {
    const { a, c } = await trio(scene)
    const seed = live(a).keys.node ?? new Uint8Array(32)
    const seq = live(a).roster()?.seq ?? 0
    // The removal says a later time than the grant that let Bea back in, and the relay hands it over last: its number is the lower one.
    const removal = makeMemberRemoval(seed, { person: bea.key, seq: seq + 1, at: AT + 7_200_000 })
    const again = makeMemberGrant(seed, { person: bea.key, role: 'view', seq: seq + 2, at: AT + 600_000 })
    const node = live(c)
    let n = node.state.heard.control
    for (const control of [again, removal]) node.hear({ type: 'control', room: node.room, n: ++n, mark: MARK, records: 0, control })
    await node.idle()
    expect(node.roster()?.members.find((held) => held.person === bea.key)).toMatchObject({ role: 'view', seq: seq + 2 })
    // One with the grant's own number holds over it.
    node.hear({
      type: 'control',
      room: node.room,
      n: n + 1,
      mark: MARK,
      records: 0,
      control: makeMemberRemoval(seed, { person: bea.key, seq: seq + 2, at: AT }),
    })
    await node.idle()
    expect(node.roster()?.members.map((held) => held.person)).not.toContain(bea.key)
  })

  it('gets no new key out of Cai for Bea’s computer by keeping the removal from him', async () => {
    const { a, c } = await trio(scene)
    c.offline()
    const mine = live(c)
    const from = mine.state.heard.control
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('the relay holds epoch 1', () => live(a).writing()?.epoch === 1 && live(a).state.pending.length === 0)
    // The relay hands Cai everything after the removal, numbered as if nothing were missing, then asks him to wrap the key for Bea's computer.
    const later = live(a).state.controls.filter(({ n, control }) => n > from && (control as { purpose?: string }).purpose !== 'member-removal')
    let n = from
    for (const { control, records } of later) mine.hear({ type: 'control', room: mine.room, n: ++n, mark: MARK, records, control })
    await mine.idle()
    expect(mine.keys.epochs.has(1)).toBe(true)
    expect(mine.roster()?.members.map((held) => held.person)).toContain(bea.key)
    mine.hear({ type: 'needs-wrap', room: mine.room, epoch: 1, devices: [beaLaptop.proof.statement] })
    await mine.idle()
    const made = [...mine.state.pending, ...mine.state.controls.map(({ control }) => control)].filter(
      (control) => (control as Partial<KeyWrap>).wrap?.epoch === 1 && (control as KeyWrap).wrap.to === beaLaptop.key,
    )
    expect(made).toEqual([])
  })
})

describe('a stop between the new key and its wraps', () => {
  it('leaves everyone who stays writing under the new key, with Ana’s computer off right after the relay took the epoch', async () => {
    let stopped = false
    const { a, c } = await trio(scene, {
      hears: (message) => {
        const { type, room = '' } = message as { type?: string; room?: string }
        // The answer that the relay took the epoch is the one Ana's computer stops before.
        if (type !== 'ack' || stopped || !purposesOf(scene, room).includes('epoch')) return [message]
        stopped = true
        a.offline()
        return []
      },
    })
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Ana’s computer stopped', () => stopped)
    await until('Cai writes under the new key', () => live(c).writing()?.epoch === 1)
    expect(membersOf(c)).toBe(2)
  })

  it('leaves the key in the room’s log for the owner’s own computer, which opens it at the next start and goes on', async () => {
    const { a, c } = await trio(scene)
    const workspace = { root: a.root, folder: a.folder, indexDir: a.indexDir, db: a.db, ctx: a.ctx }
    // The key store stops sealing as the new key is to be kept: the removal and the wraps are written, the key is not.
    let failing = false
    const real = a.actor
    const flaky = { ...real, seal: (bytes: Uint8Array) => (failing ? Promise.resolve(null) : real.seal(bytes)) }
    await a.service.stop()
    scene.members.splice(scene.members.indexOf(a), 1)
    const a2 = member({ actor: flaky, relay: scene.relay.address, text: '', clock: () => Date.now(), roots: scene.roots, workspace })
    scene.members.push(a2)
    await a2.service.settle()
    await until('Ana’s node is live again', () => a2.service.peek(TRIP) !== null && membersOf(a2) === 3)
    a2.offline()
    failing = true
    expect(await a2.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await a2.service.stop()
    scene.members.splice(scene.members.indexOf(a2), 1)
    // The same computer starts again, its key store working, with nobody else there to hand it the key (D26).
    failing = false
    c.offline()
    const a3 = member({ actor: flaky, relay: scene.relay.address, text: '', clock: () => Date.now(), roots: scene.roots, workspace })
    scene.members.push(a3)
    await a3.service.settle()
    await until('Ana writes at epoch 1 after the start', () => a3.service.peek(TRIP)?.writing()?.epoch === 1)
    c.online()
    await until('Cai reads epoch 1', () => live(c).writing()?.epoch === 1 && membersOf(c) === 2)
    a3.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Cai reads Ana’s words', () => c.text(FERRY)?.startsWith('Early: ') === true)
  }, 30_000)
})
