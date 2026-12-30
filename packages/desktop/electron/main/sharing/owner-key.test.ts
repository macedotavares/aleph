// The node's key reaches its owner's other computers, and comes back with the
// recovery sheet (docs/plans/shared-node.md, D23). Ana shares a node on her
// desktop, which sends the node's key to the relay in owner wraps: one for her
// person key, one for each of her other computers. Her laptop, and a computer
// set up from her recovery sheet, learn of the node from its manifest in the
// folder, follow its room, open the wrap made for them, and from then on
// invite as the desktop does. No member's computer is sent a wrap, and none
// opens one handed to it.
//
// One relay over a real socket, and each computer a service of its own in this
// process. A person's other computer starts from a copy of the folder the
// first one wrote, as a folder that syncs brings it. Every name is invented.

import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeDeviceStatement, makeMemberRemoval, nextSeq, publicKeyOf } from '@aleph/identity'
import type { OwnerWrap, PublicKeyHex } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, cai, caiLaptop, type Device } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, nextId, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { openDatabase } from '../db/index.js'
import type { Actor } from '../identity/actor.js'
import { loadWorkspace } from '../org-sync/load.js'
import { readFolderText } from '../org-sync/test-support.js'
import { settleSharedNodes } from './manifest.js'
import { nodeDir, readNodeKeys } from './node-store.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, ZONE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members.splice(0)) await one.close()
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

const ROWS = [TRIP, FERRY, PACK, MAPS]

/** A computer Ana set up from her recovery sheet: a device key of its own, which her person key vouched for that day. */
const anaRecovered: Device = (() => {
  const seed = new Uint8Array(createHash('sha256').update('aleph sharing test device 9', 'utf8').digest())
  const key = publicKeyOf(seed)
  return { seed, key, person: ana.key, proof: { device: key, statement: makeDeviceStatement(ana.seed, key, AT) } }
})()

function computer(actor: Actor, text: string): Member {
  const made = member({ actor, relay: relay.address, text, clock: () => AT, roots })
  members.push(made)
  return made
}

/**
 * A person's other computer: app data of its own, and a workspace loaded from a copy of the
 * folder `first` wrote, its manifests with it. It doesn't write the folder's files (D11).
 */
function otherComputer(first: Member, actor: Actor): Member {
  first.saveFiles()
  const root = mkdtempSync(join(tmpdir(), 'aleph-sharing-'))
  roots.push(root)
  const folder = join(root, 'workspace')
  const indexDir = join(root, 'app', 'workspaces', 'test')
  cpSync(first.folder, folder, { recursive: true })
  mkdirSync(indexDir, { recursive: true })
  const db = openDatabase(indexDir)
  loadWorkspace(db, readFolderText(folder), { zone: ZONE })
  // What an open does: a row for each shared node the files hold, in the state `found`.
  settleSharedNodes(db, folder)
  const workspace = { root, folder, indexDir, db, ctx: { db, requestOrgSync: () => undefined, indexDir, folder, workspace: 'test' } }
  const made = member({ actor, relay: relay.address, text: '', clock: () => AT, roots, workspace, writes: () => false })
  members.push(made)
  return made
}

/** Ana's trip plan shared from her desktop, which lists `devices` as her other computers. */
async function shared(devices: () => readonly PublicKeyHex[] = () => []): Promise<{ a: Member; room: PublicKeyHex }> {
  const a = computer(testActor(ana, anaDesktop, 'Ana Lima', { devices }), TRIP_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  // The rows the node was shared with are on the relay, so a computer that follows later starts from them with this one gone.
  await until('the relay holds the node’s rows', () => a.service.peek(TRIP)?.state.seeded === true)
  const room = a.service.peek(TRIP)?.state.room ?? ''
  return { a, room }
}

/** The owner wraps the relay holds for `room`, as its store reads them. */
const stored = (room: PublicKeyHex): OwnerWrap[] =>
  relay.store.ownerWraps(room).map((document) => JSON.parse(Buffer.from(document).toString('utf8')) as OwnerWrap)
const keyedFor = (room: PublicKeyHex): string[] => stored(room).map((wrap) => `${wrap.kind}:${wrap.subject}`)

/** Whether `one` holds the node's key, and that it is the key the room is named for. */
function holdsNodeKey(one: Member, room: PublicKeyHex): boolean {
  const seed = one.service.peek(TRIP)?.keys.node ?? null
  return seed !== null && publicKeyOf(seed) === room
}

/** `inviter` makes a link, and Cai joins by it on a computer of his own, with every row as `inviter` holds it. */
async function caiJoinsBy(inviter: Member): Promise<Member> {
  const invited = await inviter.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  const c = computer(testActor(cai, caiLaptop, 'Cai Rocha'), EMPTY_WORKSPACE)
  expect(await c.service.join(invited.link)).toEqual({ ok: true })
  await until('Cai’s index holds the node', () => c.text(MAPS) !== undefined)
  // The rows land as the first checkpoint held them, and the records after it follow.
  const texts = (one: Member): string => JSON.stringify(ROWS.map((id) => one.text(id)))
  await until('Cai’s index holds every word', () => texts(c) === texts(inviter))
  return c
}

describe('the node’s key on the owner’s computers (D23)', () => {
  it('reaches the owner’s second computer, which then invites a third person who joins, with the first computer gone', async () => {
    const { a, room } = await shared(() => [anaLaptop.key])
    await until('the relay holds a wrap for Ana and one for her laptop', () => stored(room).length === 2)
    expect(keyedFor(room).sort()).toEqual([`device:${anaLaptop.key}`, `person:${ana.key}`].sort())
    const wa = a.window(TRIP)
    wa.type(FERRY, 0, 'Today: ')
    await until('the desktop’s index holds its words', () => a.text(FERRY) === 'Today: Book the ferry')
    await a.service.idle()

    // The laptop holds a device key and not the person's: it reads the files as they were, then follows the room.
    const l = otherComputer(a, testActor(ana, anaLaptop, 'Ana Lima', { holdsPersonKey: false }))
    expect(l.db.prepare('SELECT state FROM shared_nodes WHERE node_id = ?').pluck().get(TRIP)).toBe('found')
    await until('the laptop holds the node’s document', async () => (await l.service.nodes())[0]?.node === TRIP)
    await until('the laptop holds the node’s key', () => holdsNodeKey(l, room))
    expect((await l.service.nodes())[0]).toMatchObject({ owner: ana.key, role: 'edit', you: ana.key, opened: true })
    expect(l.db.prepare('SELECT state FROM shared_nodes WHERE node_id = ?').pluck().get(TRIP)).toBe('open')
    // It asked nobody to join: it was a member already.
    expect(await l.service.joins()).toEqual([])

    // What the desktop typed since the files were written reaches the laptop's index from the relay (D11).
    wa.type(PACK, 13, ' and the tent')
    await until('the laptop’s index holds the desktop’s words', () => l.text(PACK) === 'Pack the maps and the tent')
    expect(l.text(FERRY)).toBe('Today: Book the ferry')

    // The desktop is gone. The laptop alone invites Cai, checks his request, signs his grant and wraps the content key for him.
    await until('the laptop can write', () => l.service.peek(TRIP)?.writing() !== null)
    await a.service.idle()
    await a.close()
    members = members.filter((one) => one !== a)
    const c = await caiJoinsBy(l)
    await until('the laptop sees two members', async () => (await l.service.nodes())[0]?.members.length === 2)
    expect((await c.service.nodes())[0]).toMatchObject({ owner: ana.key, role: 'edit', you: cai.key })
    // Cai's Aleph says in the room that he has the node, once it landed there: the laptop reads it as any computer of Ana's would.
    const caiAtLaptop = async () => (await l.service.nodes())[0]?.members.find((one) => one.person === cai.key)
    await until('the laptop reads that Cai has the node', async () => (await caiAtLaptop()) !== undefined && (await caiAtLaptop())?.waiting === undefined)
    expect(
      l.service
        .peek(TRIP)
        ?.roster()
        ?.members.map((one) => [one.person, one.accepted]),
    ).toEqual([
      [ana.key, true],
      [cai.key, true],
    ])
    expect(ROWS.map((id) => c.text(id))).toEqual(['Trip plan', 'Today: Book the ferry', 'Pack the maps and the tent', 'The harbour map'])
    // The key the laptop read is sealed beside its content keys, so a restart finds it with the relay away.
    const kept = await readNodeKeys(nodeDir(l.indexDir, TRIP), l.actor)
    expect(kept?.node === null || kept === null ? null : publicKeyOf(kept.node)).toBe(room)
    expect(l.notes).toEqual([])
    expect(c.notes).toEqual([])
  }, 60_000)

  it('is sent to a computer the owner approves later, at the settle that follows the approval', async () => {
    let devices: PublicKeyHex[] = []
    const { a, room } = await shared(() => devices)
    await until('the relay holds the wrap for Ana', () => stored(room).length === 1)
    expect(keyedFor(room)).toEqual([`person:${ana.key}`])
    // Ana approves her laptop: the identity lists it, and the service settles, as it does after every change of the identity.
    devices = [anaLaptop.key]
    await a.service.settle()
    await until('the relay holds a wrap for the laptop too', () => stored(room).length === 2)
    expect(keyedFor(room)).toContain(`device:${anaLaptop.key}`)
    // Nothing is sent twice: a later settle and a restart of the line find every key wrapped.
    const before = stored(room)
    a.offline()
    a.online()
    await a.service.settle()
    await until('the desktop is back on the line', async () => (await a.service.nodes())[0]?.online === true)
    await a.service.idle()
    expect(stored(room)).toEqual(before)
    expect(a.notes).toEqual([])
  }, 60_000)

  it('comes back with the recovery sheet: a new computer that holds the person’s key reads it, and invites a third person who joins', async () => {
    // The desktop never heard of the new computer: only the wrap for Ana's person key can serve it.
    const { a, room } = await shared()
    await until('the relay holds the wrap for Ana', () => stored(room).length === 1)
    await a.service.idle()
    const r = otherComputer(a, testActor(ana, anaRecovered, 'Ana Lima'))
    // The desktop is lost before the new computer is set up.
    await a.close()
    members = members.filter((one) => one !== a)

    await until('the new computer holds the node’s document', async () => (await r.service.nodes())[0]?.node === TRIP)
    await until('the new computer holds the node’s key', () => holdsNodeKey(r, room))
    await until('the new computer can write', () => r.service.peek(TRIP)?.writing() !== null)
    const c = await caiJoinsBy(r)
    await until('the new computer sees two members', async () => (await r.service.nodes())[0]?.members.length === 2)
    expect((await c.service.nodes())[0]).toMatchObject({ owner: ana.key, role: 'edit' })
    // It never wraps for the lost desktop, which its identity doesn't list: the relay holds the one wrap still.
    await r.service.idle()
    expect(keyedFor(room)).toEqual([`person:${ana.key}`])
    expect(r.notes).toEqual([])
  }, 60_000)

  it('is sent to no member, and opens on no member’s computer when a relay hands it over, before a removal or after', async () => {
    const { a, room } = await shared(() => [anaLaptop.key])
    await until('the relay holds both wraps', () => stored(room).length === 2)
    const invited = await a.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    const b = computer(testActor(bea, beaLaptop, 'Bea Sousa'), EMPTY_WORKSPACE)
    expect(await b.service.join(invited.link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
    await until('Bea is a member who can write', () => b.service.peek(TRIP)?.writing() !== null)
    const node = b.service.peek(TRIP)
    if (node === null) throw new Error('Bea holds no node')

    // The relay sent Bea's computer none: its state names no key that was wrapped.
    await b.service.idle()
    expect(node.state.keyed).toBeUndefined()
    expect(node.keys.node).toBeNull()
    expect(await b.service.invite(TRIP)).toEqual({ ok: false, reason: 'not-owner' })

    // A relay that handed her both: neither opens with her device's key or her person's.
    const wraps = stored(room)
    for (const wrap of wraps) {
      expect(await b.actor.openOwnerWrap(wrap, room)).toBeNull()
      node.hear({ type: 'owner-wrap', room, wrap })
    }
    await b.service.idle()
    expect(node.keys.node).toBeNull()
    expect(await b.service.invite(TRIP)).toEqual({ ok: false, reason: 'not-owner' })
    // One readdressed to her fails its signature, and one she made herself is no wrap of this room's key.
    const [first] = wraps
    if (first === undefined) throw new Error('the relay holds no owner wrap')
    node.hear({ type: 'owner-wrap', room, wrap: { ...first, subject: bea.key } })
    await b.service.idle()
    expect(node.keys.node).toBeNull()
    expect(b.notes).toEqual(['[sharing] owner-wrap: bad-signature'])
    b.notes.length = 0

    // Ana removes Bea: the removal is the node's key's to sign, put here as the owner's computer puts one.
    const seed = a.service.peek(TRIP)?.keys.node
    if (seed === null || seed === undefined) throw new Error('Ana’s desktop holds no key of the node')
    const owner = await connect(relay, anaDesktop)
    const removal = makeMemberRemoval(seed, { person: bea.key, seq: nextSeq(node.roster(), []), at: AT + 60_000 })
    expect(await owner.ask({ type: 'put-control', id: nextId(), room, control: removal })).toMatchObject({ type: 'ack' })
    owner.close()
    await until('Bea’s computer heard the removal', () => node.roster()?.members.some((one) => one.person === bea.key) === false)

    // Removed, her computer is refused the room when it comes back, hears no wrap, and opens none it kept or is handed.
    b.offline()
    b.online()
    await until('Bea’s computer was refused the room', () => b.notes.includes('[sharing] relay: not-allowed'))
    await b.service.idle()
    expect(node.keys.node).toBeNull()
    for (const wrap of stored(room)) {
      expect(await b.actor.openOwnerWrap(wrap, room)).toBeNull()
      node.hear({ type: 'owner-wrap', room, wrap })
    }
    await b.service.idle()
    expect(node.keys.node).toBeNull()
    expect(await b.service.invite(TRIP)).toEqual({ ok: false, reason: 'not-owner' })
    expect(a.notes).toEqual([])
  }, 60_000)

  it('leaves on the relay only the room, the key each wrap is for, its kind, its time and a signed box of 92 bytes', async () => {
    const { a, room } = await shared(() => [anaLaptop.key])
    await until('the relay holds both wraps', () => stored(room).length === 2)
    const seed = a.service.peek(TRIP)?.keys.node
    if (seed === null || seed === undefined) throw new Error('Ana’s desktop holds no key of the node')
    const wraps = stored(room)
    for (const wrap of wraps) {
      expect(Object.keys(wrap).sort()).toEqual(['box', 'issued_at', 'issuer', 'kind', 'purpose', 'sig', 'subject', 'v'])
      expect(wrap).toMatchObject({ v: 1, purpose: 'owner-wrap', issuer: room })
      expect(Buffer.from(wrap.box, 'base64')).toHaveLength(92)
    }
    // Each names a key the relay knew already: the owner's, in the room's open, and a computer's, which its hello shows.
    expect(wraps.map((wrap) => wrap.subject).sort()).toEqual([ana.key, anaLaptop.key].sort())
    // Nothing the relay stores for the room holds the node's key, in any form a reader could lift out.
    const held = JSON.stringify([wraps, relay.store.controls(room, 0).map((control) => Buffer.from(control.document).toString('utf8'))])
    expect(held).not.toContain(Buffer.from(seed).toString('hex'))
    expect(held).not.toContain(Buffer.from(seed).toString('base64').slice(0, 24))
    // And the owner wraps are no part of the control log, which every member is sent.
    expect(held.match(/owner-wrap/gu)).toHaveLength(2)
    expect(
      relay.store
        .controls(room, 0)
        .map((control) => Buffer.from(control.document).toString('utf8'))
        .join(''),
    ).not.toContain('owner-wrap')
  }, 60_000)
})
