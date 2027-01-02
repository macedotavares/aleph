// This computer as it acts for its person in a shared node (`actor.ts`), through the service.

import { rmSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { present } from '@aleph/shared'
import {
  checkInboxDelete,
  checkInboxInvitation,
  checkInboxNote,
  checkInboxRead,
  checkRelayHello,
  checkSignedProfile,
  makeOwnerWrap,
  openFrom,
  publicKeyOf,
  verifyStatement,
} from '@aleph/identity'
import { closeScans, keptScans } from './folder-scan'
import { readKnown } from './store'
import { approveNew, asks, restart, seedOfText, setUp, sharedWorld, viewIn } from './test-support'

// Each test stands two or three computers of one person on temp folders: an
// app data folder each, and one folder for the workspace they share, which a
// sync service would keep the same on each. The service's clock is the test's.

// Fixed test values: hashes of fixed texts, never a real key.
const PASSPHRASE = 'ana-test-passphrase'

const T0 = Date.parse('2026-12-23T10:00:00Z')
let now = T0
const clock = (): number => now

const roots: string[] = []
const world = (): ReturnType<typeof sharedWorld> => sharedWorld(roots, clock)
afterEach(() => {
  vi.restoreAllMocks()
  closeScans()
  expect(keptScans()).toBe(0)
  now = T0
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('this computer as it acts for its person', () => {
  const ROOM = publicKeyOf(seedOfText('aleph test shared node'))
  const HELLO = { challenge: 'ab'.repeat(32), relay: 'wss://relay.example/v1/relay' }
  const epochKey = (): Uint8Array => seedOfText('aleph test content key')

  it('answers no actor with no identity, on a removed computer and once stopped', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    expect(await a.service.actor()).toBeNull()
    await setUp(a)
    expect(await a.service.actor()).not.toBeNull()
    const removed = await approveNew(a, b)
    expect(await b.service.actor()).not.toBeNull()
    await a.service.remove(removed)
    await b.service.tick()
    expect(await b.service.actor()).toBeNull()
    a.service.stop()
    expect(await a.service.actor()).toBeNull()
  })

  it('answers no actor while a passphrase store is locked, and one once it is unlocked', async () => {
    const { computer, options } = world()
    const c = computer('Ana’s tablet', { passphrase: true })
    await c.service.create(PASSPHRASE)
    expect(await c.service.actor()).not.toBeNull()
    const restarted = await restart(c, options('Ana’s tablet'))
    expect(await restarted.actor()).toBeNull()
    await restarted.unlock(PASSPHRASE)
    expect(await restarted.actor()).not.toBeNull()
  }, 20_000)

  it('names the person and the device, and holds nothing but what is public and functions', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    await setUp(a, false)
    const actor = present(await a.service.actor())
    const view = viewIn(await a.service.state(), 'ready')
    expect(actor.person).toBe(view.person)
    expect(actor.device).toBe(view.devices.find((row) => row.thisDevice)?.device)
    expect(actor.sheetConfirmed).toBe(false)
    expect(verifyStatement(actor.proof.statement)).toBe(true)
    // What the actor holds as values: two public keys, the statement that joins them, a yes or no, and the keys of the person's other computers.
    const values = Object.entries(actor).filter(([, value]) => typeof value !== 'function')
    expect(values.map(([key]) => key).sort()).toEqual(['device', 'devices', 'person', 'proof', 'sheetConfirmed'])
    expect(actor.devices).toEqual([])
    expect(Object.keys(actor.proof).sort()).toEqual(['device', 'statement'])
    // Once the sheet is confirmed a new actor says so.
    const asked = await a.service.challenge()
    const sheet = await a.service.sheet()
    if (!asked.ok || !sheet.ok) throw new Error('the sheet was refused')
    await a.service.confirmSheet(asked.ask.map((place) => sheet.words[place - 1] ?? ''))
    expect(present(await a.service.actor()).sheetConfirmed).toBe(true)
  })

  it('signs a relay’s hello and a record as its device, which a check of either passes', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    await setUp(a)
    const actor = present(await a.service.actor())
    const hello = await actor.hello(HELLO)
    expect(checkRelayHello(hello, HELLO, { removals: [] })).toEqual({ ok: true, person: actor.person, device: actor.device })
    expect(checkRelayHello(hello, { ...HELLO, challenge: 'cd'.repeat(32) }, { removals: [] })).toEqual({ ok: false, reason: 'bad-hello' })

    const bytes = new TextEncoder().encode('Book the ferry')
    const { signed, sealed } = await actor.sealChange({ room: ROOM, author: actor.person, epoch: 0, kind: 'update', peer: '7', bytes }, epochKey())
    expect(signed.signer.device).toBe(actor.device)
    expect(Buffer.from(sealed).includes(Buffer.from(bytes))).toBe(false)
    const opened = openFrom({ room: ROOM, device: actor.device, epochKey: epochKey() }, sealed)
    expect(opened === null ? null : new TextDecoder().decode(opened)).toBe('Book the ferry')
  })

  it('wraps a content key for a device and for the person, and opens each only where its key is', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    await setUp(a)
    await approveNew(a, b)
    const holder = present(await a.service.actor())
    const other = present(await b.service.actor())
    const forDevice = await holder.wrap({ room: ROOM, epoch: 0, to: other.device, kind: 'device', epochKey: epochKey() })
    const forPerson = await holder.wrap({ room: ROOM, epoch: 0, to: holder.person, kind: 'person', epochKey: epochKey() })
    expect(await other.openWrap(forDevice)).toEqual(epochKey())
    // A wrap for another device opens on none but that one.
    expect(await holder.openWrap(forDevice)).toBeNull()
    // The person's key is on the computer that holds it, and the laptop doesn't.
    expect(await holder.openWrap(forPerson)).toEqual(epochKey())
    expect(await other.openWrap(forPerson)).toBeNull()
    expect(JSON.stringify([forDevice, forPerson])).not.toContain(Buffer.from(epochKey()).toString('hex'))
  })

  it('lists the person’s other computers that are approved and not removed, on each of them', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    const c = computer('Ana’s tablet')
    await setUp(a)
    const laptop = await approveNew(a, b)
    const tablet = await approveNew(a, c)
    const desktop = present(await a.service.actor()).device
    expect(present(await a.service.actor()).devices).toEqual([laptop, tablet].sort())
    await b.service.tick()
    expect(present(await b.service.actor()).devices).toEqual([desktop, tablet].sort())
    now += 60_000
    expect(await a.service.remove(tablet)).toEqual({ ok: true })
    expect(present(await a.service.actor()).devices).toEqual([laptop])
    await b.service.tick()
    expect(present(await b.service.actor()).devices).toEqual([desktop])
  })

  it('opens a node’s key wrapped for this device, and one wrapped for the person where the person’s key is, a recovered computer included (D23)', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    const words = await setUp(a)
    await approveNew(a, b)
    const holder = present(await a.service.actor())
    const other = present(await b.service.actor())
    const node = seedOfText('aleph test shared node')
    const forPerson = makeOwnerWrap(node, { to: holder.person, kind: 'person', at: now })
    const forLaptop = makeOwnerWrap(node, { to: other.device, kind: 'device', at: now })
    // The laptop holds a device key alone: it opens its own wrap, and the person's stays shut to it.
    expect(await other.openOwnerWrap(forLaptop, ROOM)).toEqual(node)
    expect(await other.openOwnerWrap(forPerson, ROOM)).toBeNull()
    // The desktop holds the person's key, and opens no wrap made for another computer.
    expect(await holder.openOwnerWrap(forPerson, ROOM)).toEqual(node)
    expect(await holder.openOwnerWrap(forLaptop, ROOM)).toBeNull()
    // A computer set up from the recovery sheet holds the person's key under a new device key, which no wrap was made for.
    const r = computer('Ana’s new desktop')
    expect(await r.service.recover(words.join(' '), null, false)).toEqual({ ok: true })
    const recovered = present(await r.service.actor())
    expect(recovered.device).not.toBe(holder.device)
    expect(await recovered.openOwnerWrap(forPerson, ROOM)).toEqual(node)
    expect(await recovered.openOwnerWrap(forLaptop, ROOM)).toBeNull()
    // What opens is the key of the room asked about, or nothing.
    expect(await holder.openOwnerWrap(forPerson, publicKeyOf(seedOfText('aleph test another node')))).toBeNull()
    // Another person's computer opens neither.
    const { computer: elsewhere } = world()
    const z = elsewhere('Bea’s laptop')
    await setUp(z)
    const stranger = present(await z.service.actor())
    expect(await stranger.openOwnerWrap(forPerson, ROOM)).toBeNull()
    expect(await stranger.openOwnerWrap(forLaptop, ROOM)).toBeNull()
    expect(await stranger.openOwnerWrap({ ...forPerson, subject: stranger.person }, ROOM)).toBeNull()
    expect(JSON.stringify([forPerson, forLaptop])).not.toContain(Buffer.from(node).toString('hex'))
  }, 20_000)

  it('seals bytes with this computer’s key store and opens them again, and opens nothing it didn’t seal', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    await setUp(a)
    await approveNew(a, b)
    const actor = present(await a.service.actor())
    const sealed = await actor.seal(epochKey())
    expect(JSON.stringify(sealed)).not.toContain(Buffer.from(epochKey()).toString('hex'))
    expect(JSON.stringify(sealed)).not.toContain(Buffer.from(epochKey()).toString('base64'))
    expect(await actor.unseal(sealed)).toEqual(epochKey())
    expect(await actor.unseal({ not: 'sealed' })).toBeNull()
    expect(await present(await b.service.actor()).unseal(sealed)).toBeNull()
  })

  it('leaves an invitation each computer of its person opens with the key it holds, and signs what is asked of an inbox', async () => {
    const [theirs, mine] = [world(), world()]
    const s = theirs.computer('Bea’s laptop')
    await setUp(s)
    const sender = present(await s.service.actor())
    const card = await sender.setName('Bea Sousa')
    const a = mine.computer('Ana’s desktop')
    const b = mine.computer('Ana’s laptop')
    await setUp(a)
    await approveNew(a, b)
    const desktop = present(await a.service.actor())
    const laptop = present(await b.service.actor())
    const NODE = '019b5a10-0000-7000-8000-00000000b001'
    const named = {
      to: desktop.person,
      handle: 'bea',
      domain: 'aleph.example',
      room: ROOM,
      relay: HELLO.relay,
      node: NODE,
      role: 'edit' as const,
      title: 'Trip plan',
    }
    const invitation = await sender.invite({ ...named, devices: [laptop.device], card, at: now })
    expect(checkInboxInvitation(invitation, desktop.person, { removals: [] })).toMatchObject({ ok: true, from: sender.person, room: ROOM, handle: 'bea' })
    // The desktop holds the person's key; the laptop, approved with a code word, opens through the wrap made for its own.
    const opened = { ok: true, relay: HELLO.relay, node: NODE, role: 'edit', title: 'Trip plan', cut: false, card }
    expect(await desktop.openInvitation(invitation)).toEqual(opened)
    expect(await laptop.openInvitation(invitation)).toEqual(opened)
    // One made before the laptop was listed holds no wrap for it, and nobody else opens either.
    const early = await sender.invite({ ...named, devices: [], card, at: now })
    expect(await desktop.openInvitation(early)).toEqual(opened)
    expect(await laptop.openInvitation(early)).toEqual({ ok: false, reason: 'no-wrap' })
    expect(await sender.openInvitation(invitation)).toEqual({ ok: false, reason: 'no-wrap' })
    expect(JSON.stringify(invitation)).not.toContain('Trip plan')
    // The desktop passes the laptop the key of the early one, and the laptop opens it through that box, a false one before it.
    const passed = await desktop.passKeys(early, [laptop.device])
    expect(passed.map((wrap) => wrap.to)).toEqual([laptop.device])
    const box = present(passed[0]).box
    const falseBox = present((await desktop.passKeys(await sender.invite({ ...named, devices: [], card, at: now }), [laptop.device]))[0]).box
    expect(await laptop.openInvitation(early, [falseBox, box])).toEqual(opened)
    expect(await laptop.openInvitation(early, [falseBox])).toEqual({ ok: false, reason: 'no-wrap' })
    // A computer that holds no wrap and no box has nothing to pass; with the box, or a wrap of its own, it passes the key on.
    expect(await laptop.passKeys(early, [sender.device])).toEqual([])
    expect(await laptop.passKeys(early, [sender.device], [falseBox])).toEqual([])
    const onward = present((await laptop.passKeys(early, [sender.device], [falseBox, box]))[0]).box
    expect(await sender.openInvitation(early, [onward])).toEqual(opened)
    expect(await laptop.passKeys(invitation, [sender.device])).toMatchObject([{ to: sender.device }])

    // A read is the reader's device's own, and a delete names the invitation by when it was signed. Each carries a nonce of its own.
    const read = await laptop.inboxRead({ domain: 'aleph.example', at: now })
    expect(checkInboxRead(read, { removals: [] })).toMatchObject({ ok: true, person: laptop.person, device: laptop.device })
    expect((await laptop.inboxRead({ domain: 'aleph.example', at: now })).read.nonce).not.toBe(read.read.nonce)
    const sentAt = invitation.invitation.sent_at
    const taken = await sender.inboxDelete({ domain: 'aleph.example', person: desktop.person, from: sender.person, room: ROOM, sentAt, at: now })
    expect(checkInboxDelete(taken, { removals: [] })).toMatchObject({ ok: true, signer: sender.person })
    expect(taken.delete).toMatchObject({ person: desktop.person, from: sender.person, room: ROOM, sent_at: sentAt })
  })

  it('signs a note for its person’s other computers, which they take and another person’s refuse', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    await setUp(a)
    await approveNew(a, b)
    const desktop = present(await a.service.actor())
    const laptop = present(await b.service.actor())
    const yes = ['cd'.repeat(32)]
    const note = await laptop.inboxNote({ domain: 'aleph.example', keys: [], yes, at: now })
    expect(note.note).toEqual({ v: 1, person: desktop.person, domain: 'aleph.example', written_at: '2026-12-23T10:00:00Z', keys: [], yes })
    const removals = desktop.removalsFor(note.signer)
    expect(checkInboxNote(note, desktop.person, { removals })).toEqual({ ok: true, device: laptop.device, note: note.note })
    expect(checkInboxNote(note, publicKeyOf(seedOfText('aleph test person bea')), { removals })).toEqual({ ok: false, reason: 'wrong-person' })
  })

  it('keeps the person’s card once they give a name, signed by this device, and refuses a name a card can’t carry', async () => {
    const { computer, options } = world()
    const a = computer('Ana’s desktop')
    await setUp(a)
    const actor = present(await a.service.actor())
    expect(actor.card()).toBeNull()
    const card = await actor.setName('  Ana Lima ')
    expect(card.profile).toMatchObject({ author: actor.person, name: 'Ana Lima' })
    expect(checkSignedProfile(card, { removals: [] })).toMatchObject({ ok: true })
    expect(actor.card()).toEqual(card)
    await expect(actor.setName('')).rejects.toThrow(/makeProfile/)
    // The card is kept in the app's data: the next start reads it.
    const restarted = await restart(a, options('Ana’s desktop'), a.safeStorage)
    expect(present(await restarted.actor()).card()).toEqual(card)
  })

  it('an actor made before a removed computer asked again signs nothing, by a reason and no more', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    await setUp(a)
    const removed = await approveNew(a, b)
    const stale = present(await b.service.actor())
    await a.service.remove(removed)
    await b.service.tick()
    const words = await asks(b)
    await a.service.approve(words)
    await b.service.tick()
    await expect(stale.hello(HELLO)).rejects.toMatchObject({ name: 'ActorError', message: 'stale' })
    const fresh = present(await b.service.actor())
    expect(fresh.device).not.toBe(removed)
    expect(checkRelayHello(await fresh.hello(HELLO), HELLO, { removals: readKnown(a.dir).removals })).toMatchObject({ ok: true })
  })
})
