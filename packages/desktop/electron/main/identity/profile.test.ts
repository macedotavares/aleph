import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROFILE_PURPOSE, type ProfileBody, type PublicKeyHex } from '@aleph/shared'
import { checkSignedProfile } from '@aleph/identity'
import { closeScans, keptScans } from './folder-scan'
import { readState, UNREADABLE } from './store'
import { approveNew, filesIn, identityFolder, personOf, plant, setUp, sharedWorld, signedBy, viewIn, type TestComputer } from './test-support'

// The display name's card (docs/plans/n4-publish.md, section 4.8): what
// `setName` writes to app data and to the workspace's folder, and what the tick
// keeps of the two. Each test stands computers of one person on temp folders,
// as the service tests do, on the test's clock. Every name is invented.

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

const readCardAt = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8')) as unknown
const localCard = (computer: TestComputer): string => join(computer.dir, 'profile.json')
const folderCard = (ws: string, person: PublicKeyHex): string => identityFolder(ws, person, 'profile.json')
const nameIn = (path: string): unknown => (readCardAt(path) as { profile: { name?: string } }).profile.name
const nameShown = async (computer: TestComputer): Promise<string | undefined> => viewIn(await computer.service.state(), 'ready').name

function deviceOf(computer: TestComputer): PublicKeyHex {
  const state = readState(computer.dir)
  if (state === null || state === UNREADABLE) throw new Error('no identity')
  return state.device
}

describe('setting the display name', () => {
  it('writes a card that checkSignedProfile accepts, in app data and in the folder, and the view shows its name', async () => {
    const { ws, computer } = world()
    const a = computer('Ana’s desktop')
    await setUp(a)
    const person = personOf(a)
    expect(await a.service.setName('Ana Lima')).toEqual({ ok: true })
    for (const path of [localCard(a), folderCard(ws, person)]) {
      const card = readCardAt(path)
      expect(checkSignedProfile(card, { removals: [] })).toMatchObject({ ok: true, author: person, signer: person, device: deviceOf(a) })
      expect(card).toMatchObject({ profile: { v: 1, author: person, name: 'Ana Lima', issued_at: '2026-12-23T10:00:00Z' } })
    }
    expect(await nameShown(a)).toBe('Ana Lima')
  })

  it('writes a card with no name for null and for an empty text, and a change within the same second still wins', async () => {
    const { ws, computer } = world()
    const a = computer('Ana’s desktop')
    await setUp(a)
    const person = personOf(a)
    expect(await a.service.setName('Ana Lima')).toEqual({ ok: true })
    now += 60_000
    expect(await a.service.setName(null)).toEqual({ ok: true })
    for (const path of [localCard(a), folderCard(ws, person)]) {
      expect(readCardAt(path)).toMatchObject({ profile: { author: person, issued_at: '2026-12-23T10:01:00Z' } })
      expect(nameIn(path)).toBeUndefined()
    }
    expect('name' in viewIn(await a.service.state(), 'ready')).toBe(false)
    // Two cards in one second: the second takes the next second, so it is the later one and the tick keeps it.
    expect(await a.service.setName('Ana L.')).toEqual({ ok: true })
    expect(await a.service.setName('')).toEqual({ ok: true })
    await a.service.tick()
    expect(readCardAt(folderCard(ws, person))).toMatchObject({ profile: { issued_at: '2026-12-23T10:01:02Z' } })
    expect(nameIn(localCard(a))).toBeUndefined()
    expect(await nameShown(a)).toBeUndefined()
  })

  it('refuses a name with an @ and writes nothing, and refuses where there is no identity', async () => {
    const { ws, computer } = world()
    const spare = computer('Ana’s spare')
    expect(await spare.service.setName('Ana Lima')).toEqual({ ok: false, reason: 'no-identity' })
    expect(existsSync(localCard(spare))).toBe(false)
    const a = computer('Ana’s desktop')
    await setUp(a)
    const person = personOf(a)
    expect(await a.service.setName('ana@example')).toEqual({ ok: false, reason: 'bad-name' })
    expect(existsSync(localCard(a))).toBe(false)
    expect(filesIn(identityFolder(ws, person))).not.toContain('profile.json')
    expect(await a.service.setName('Ana Lima')).toEqual({ ok: true })
    const before = [readFileSync(localCard(a), 'utf8'), readFileSync(folderCard(ws, person), 'utf8')]
    now += 60_000
    expect(await a.service.setName('@ana')).toEqual({ ok: false, reason: 'bad-name' })
    expect([readFileSync(localCard(a), 'utf8'), readFileSync(folderCard(ws, person), 'utf8')]).toEqual(before)
  })
})

describe('the card at each tick', () => {
  it('a later card in the folder replaces the one in app data, and an earlier one in the folder is written over', async () => {
    const { ws, computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    await setUp(a)
    await approveNew(a, b)
    const person = personOf(a)
    expect(await a.service.setName('Ana Lima')).toEqual({ ok: true })
    const earlier = readFileSync(folderCard(ws, person), 'utf8')
    await b.service.tick()
    expect(await nameShown(b)).toBe('Ana Lima')
    expect(nameIn(localCard(b))).toBe('Ana Lima')

    now += 60_000
    expect(await b.service.setName('Ana L.')).toEqual({ ok: true })
    expect(nameIn(localCard(a))).toBe('Ana Lima')
    await a.service.tick()
    expect(nameIn(localCard(a))).toBe('Ana L.')
    expect(await nameShown(a)).toBe('Ana L.')

    writeFileSync(folderCard(ws, person), earlier)
    await a.service.tick()
    expect(nameIn(folderCard(ws, person))).toBe('Ana L.')
    expect(await nameShown(a)).toBe('Ana L.')
  })

  it('leaves a card signed by another person’s device alone, and one that is another person’s own, and writes its own over them', async () => {
    const { ws, computer } = world()
    const a = computer('Ana’s desktop')
    await setUp(a)
    const person = personOf(a)
    expect(await a.service.setName('Ana Lima')).toEqual({ ok: true })
    const bea = sharedWorld(roots, clock).computer('Bea’s desktop')
    await setUp(bea)
    now += 60_000

    // Bea's device signs a later card under Ana's key: with no grant from Ana, no reader takes it.
    const forged: ProfileBody = { v: 1, author: person, name: 'Not Ana', issued_at: '2026-12-23T10:01:00Z' }
    const { sig, signer } = await signedBy(bea, PROFILE_PURPOSE, forged)
    const planted = { profile: forged, sig, signer }
    expect(checkSignedProfile(planted, { removals: [] })).toEqual({ ok: false, reason: 'no-grant' })
    // And Bea's own card, which verifies as hers.
    const own: ProfileBody = { v: 1, author: personOf(bea), name: 'Not Ana either', issued_at: '2026-12-23T10:01:00Z' }
    const ownSigned = await signedBy(bea, PROFILE_PURPOSE, own)
    const beas = { profile: own, sig: ownSigned.sig, signer: ownSigned.signer }
    expect(checkSignedProfile(beas, { removals: [] })).toMatchObject({ ok: true, author: personOf(bea) })

    for (const card of [planted, beas]) {
      plant(ws, [person, 'profile.json'], card)
      await a.service.tick()
      expect(nameIn(localCard(a))).toBe('Ana Lima')
      expect(await nameShown(a)).toBe('Ana Lima')
      // The folder held no card of Ana's that verifies, so the tick wrote hers over the one planted.
      expect(nameIn(folderCard(ws, person))).toBe('Ana Lima')
    }
  })

  it('believes no card signed by a removed computer, and a removed computer can’t sign one', async () => {
    const { ws, computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    await setUp(a)
    const laptop = await approveNew(a, b)
    const person = personOf(a)
    now += 60_000
    expect(await b.service.setName('Ana from the laptop')).toEqual({ ok: true })
    await a.service.tick()
    expect(await nameShown(a)).toBe('Ana from the laptop')
    now += 60_000
    expect(await a.service.remove(laptop)).toEqual({ ok: true })
    expect(await nameShown(a)).toBeUndefined()
    await a.service.tick()
    expect(await nameShown(a)).toBeUndefined()
    expect(nameIn(folderCard(ws, person))).toBe('Ana from the laptop')
    expect(await b.service.setName('Ana again')).toEqual({ ok: false, reason: 'removed' })
    expect(await a.service.setName('Ana Lima')).toEqual({ ok: true })
    expect(nameIn(folderCard(ws, person))).toBe('Ana Lima')
  })
})
