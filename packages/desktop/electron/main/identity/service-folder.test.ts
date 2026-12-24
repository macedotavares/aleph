import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeviceRecord, PublicKeyHex } from '@aleph/shared'
import { checkSigned, makeDeviceStatement, sealOf } from '@aleph/identity'
import { APPROVAL_WINDOW_MS } from './asking'
import { NAME_BUDGET } from './folder-carrier'
import { closeScans, keptScans } from './folder-scan'
import { readKnown } from './store'
import {
  approveNew,
  asks,
  filesIn,
  identityFolder,
  incoming,
  personOf,
  plant,
  seedOfText,
  setUp,
  sharedWorld,
  signedBy,
  viewIn,
  type TestComputer,
} from './test-support'

// What a computer of the person learns from a folder that someone who can
// write to it has filled with names (docs/plans/n1-review2-fixes.md, section
// 4.2): a device approved elsewhere and its removal, found by a listing that
// goes on where it stopped, and the removal a check needs, found by its path.
// And what a waiting computer finds (section 4.3): its approval, by the one
// path it can name, and what it gives up with its request.

const T0 = Date.parse('2026-12-23T10:00:00Z')
const TICK_MS = 5000
let now = T0
const clock = (): number => now

/** The empty files planted in the person's `devices/`: more than one pass's names, fewer than two. */
const FLOOD = 5000
/** How many keys a later computer tries for one whose record the folder lists past the first pass's names. */
const KEY_TRIES = 40
/** A flooded world takes some seconds to make: 5,000 files, and keys made and checked for three or four computers. */
const FLOODED_MS = 60_000
/** The most folders planted in the identity folder's root to put the person folder past the first pass's names. */
const ROOT_FLOOD_LIMIT = 30_000
/** Whole ticks of two or three computers, run under the Mac's load. */
const TICKS_MS = 30_000

const roots: string[] = []
const world = (): ReturnType<typeof sharedWorld> => sharedWorld(roots, clock)
afterEach(() => {
  vi.restoreAllMocks()
  closeScans()
  expect(keptScans()).toBe(0)
  now = T0
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  // A root flooded with up to 30,000 folders takes some seconds to remove.
}, FLOODED_MS)

/** Plants `FLOOD` empty files in `dir`, named like nothing the folder holds. */
function flood(dir: string): void {
  for (let n = 0; n < FLOOD; n++) writeFileSync(join(dir, `x${String(n).padStart(5, '0')}`), '')
}

/** The device key of the request `computer` just made: the one file in `requests/` that wasn't there before. */
function askedWith(ws: string, before: readonly string[]): PublicKeyHex {
  const added = filesIn(identityFolder(ws, 'requests')).filter((name) => !before.includes(name))
  if (added.length !== 1 || added[0] === undefined) throw new Error(`${added.length} new requests`)
  return added[0].replace(/\.json$/, '')
}

/**
 * `computer` asks with a key whose record the folder `devices` lists past the
 * first `NAME_BUDGET` names, so a listing that starts over at each pass never
 * reaches it. The listing's order is the file system's: the record's place is
 * tried with an empty file of its name. Answers the words.
 */
async function asksListedLate(ws: string, devices: string, computer: TestComputer): Promise<string[]> {
  for (let attempt = 1; ; attempt++) {
    const before = filesIn(identityFolder(ws, 'requests'))
    const words = await asks(computer)
    const name = `${askedWith(ws, before)}.json`
    writeFileSync(join(devices, name), '')
    const place = readdirSync(devices).indexOf(name)
    rmSync(join(devices, name))
    // A file system that lists new names first never puts it late: the test then holds the fix alone.
    if (place >= NAME_BUDGET || attempt === KEY_TRIES) return words
    const cancelled = await computer.service.cancelAsk()
    if (!cancelled.ok) throw new Error(`cancel refused: ${cancelled.reason}`)
  }
}

/** Ana's desktop, with a tablet and a laptop it approved, the tablet up to date, and the person's `devices/` flooded. */
async function floodedWorld(): Promise<{ ws: string; computer: (name: string) => TestComputer; desk: TestComputer; tablet: TestComputer; devices: string }> {
  const { ws, computer } = world()
  const desk = computer('Ana’s desktop')
  await setUp(desk)
  const tablet = computer('Ana’s tablet')
  await approveNew(desk, tablet)
  await approveNew(desk, computer('Ana’s laptop'))
  await tablet.service.tick()
  const devices = identityFolder(ws, personOf(desk), 'devices')
  flood(devices)
  return { ws, computer, desk, tablet, devices }
}

/** `desk` approves `later` with `words`, both tick, and `desk` removes it and ticks. Answers the later computer's key. */
async function approveThenRemove(desk: TestComputer, later: TestComputer, words: string[]): Promise<PublicKeyHex> {
  const device = await incoming(desk)
  const approved = await desk.service.approve(device, words)
  if (!approved.ok) throw new Error(`approve refused: ${approved.reason}`)
  await later.service.tick()
  await desk.service.tick()
  const removed = await desk.service.remove(device)
  if (!removed.ok) throw new Error(`remove refused: ${removed.reason}`)
  await desk.service.tick()
  return device
}

/**
 * Plants `FLOOD` folders in the identity folder's root, then more, a thousand
 * at a time, until the root lists `person` past the first `NAME_BUDGET` names,
 * so a listing of the root that starts over at each pass never reaches it.
 * A file system that keeps it early holds the fix alone.
 */
function floodRoot(root: string, person: PublicKeyHex): void {
  const name = (n: number): string => `x${createHash('sha256').update(String(n)).digest('hex').slice(0, 16)}`
  for (let n = 0; n < ROOT_FLOOD_LIMIT; n++) {
    mkdirSync(join(root, name(n)))
    if (n + 1 >= FLOOD && (n + 1) % 1000 === 0 && readdirSync(root).indexOf(person) >= NAME_BUDGET) return
  }
}

const approvalAt = (ws: string, device: PublicKeyHex): string => identityFolder(ws, 'approvals', `${device}.json`)
const deviceKeyOf = (computer: TestComputer): string => join(computer.dir, 'device.sealed')

/** Ana's desktop, set up, and her laptop, asking and approved on the desktop, not yet ticked. */
async function approvedNotTaken(): Promise<{ ws: string; desk: TestComputer; laptop: TestComputer; device: PublicKeyHex }> {
  const { ws, computer } = world()
  const desk = computer('Ana’s desktop')
  await setUp(desk)
  const laptop = computer('Ana’s laptop')
  const words = await asks(laptop)
  const device = await incoming(desk)
  const approved = await desk.service.approve(device, words)
  if (!approved.ok) throw new Error(`approve refused: ${approved.reason}`)
  return { ws, desk, laptop, device }
}

const knowsDevice = (computer: TestComputer, device: PublicKeyHex): boolean =>
  readKnown(computer.dir).devices.some((record) => record.statement.subject === device)
const knowsRemoval = (computer: TestComputer, device: PublicKeyHex): boolean => readKnown(computer.dir).removals.some((removal) => removal.subject === device)

describe('a folder flooded with names', () => {
  it(
    'lets a computer of the person learn a device approved elsewhere, and its removal, within 3 ticks',
    async () => {
      const { ws, computer, desk, tablet, devices } = await floodedWorld()
      const later = computer('Ana’s later laptop')
      const device = await approveThenRemove(desk, later, await asksListedLate(ws, devices, later))
      for (let tick = 0; tick < 3; tick++) {
        now += TICK_MS
        await tablet.service.tick()
      }
      expect([knowsDevice(tablet, device), knowsRemoval(tablet, device)]).toEqual([true, true])
    },
    FLOODED_MS,
  )

  it(
    'refuses what a removed device signs, on a computer that has not ticked since the removal, through the removal looked up by its path',
    async () => {
      const { computer, desk, tablet } = await floodedWorld()
      const later = computer('Ana’s later laptop')
      await approveThenRemove(desk, later, await asks(later))
      const signed = await signedBy(later, 'block', { text: 'Signed after its removal' })
      // What the tablet knows lacks the removal: it hasn't looked at the folder since.
      expect(checkSigned(signed, readKnown(tablet.dir).removals)).toEqual({ ok: true, person: personOf(desk) })
      expect(checkSigned(signed, await tablet.service.removalsFor(signed.signer))).toEqual({ ok: false, reason: 'removed' })
    },
    FLOODED_MS,
  )

  it('lets a computer of the person learn a removal whose device’s record was deleted from the folder', async () => {
    const { ws, computer } = world()
    const desk = computer('Ana’s desktop')
    await setUp(desk)
    const tablet = computer('Ana’s tablet')
    await approveNew(desk, tablet)
    await tablet.service.tick()
    const later = computer('Ana’s later laptop')
    const device = await approveThenRemove(desk, later, await asks(later))
    rmSync(identityFolder(ws, personOf(desk), 'devices', `${device}.json`))
    now += TICK_MS
    await tablet.service.tick()
    expect([knowsDevice(tablet, device), knowsRemoval(tablet, device)]).toEqual([false, true])
  })

  it('gives a signer whose proof holds no keys the removals this computer knows, and looks nothing up', async () => {
    const { computer } = world()
    const desk = computer('Ana’s desktop')
    await setUp(desk)
    const signed = await signedBy(desk, 'block', { text: 'Ana’s note' })
    const known = readKnown(desk.dir).removals
    for (const signer of [
      { ...signed.signer, device: '../../x' },
      { ...signed.signer, statement: { ...signed.signer.statement, issuer: '..' } },
      { device: signed.signer.device },
    ]) {
      expect(await desk.service.removalsFor(signer as typeof signed.signer)).toEqual(known)
    }
    expect(await computer('Ana’s laptop').service.removalsFor(signed.signer)).toEqual([])
  })
})

describe('a waiting computer’s approval', () => {
  it(
    'is taken at the next tick, whatever the identity folder’s root holds',
    async () => {
      const { ws, desk, laptop } = await approvedNotTaken()
      floodRoot(identityFolder(ws), personOf(desk))
      now += TICK_MS
      await laptop.service.tick()
      expect(viewIn(await laptop.service.view(), 'ready').status).toBe('ready')
    },
    FLOODED_MS,
  )

  it(
    'is not taken from a record of another person’s planted at its path, which the approver’s next tick writes over',
    async () => {
      const { ws, desk, laptop, device } = await approvedNotTaken()
      const statement = makeDeviceStatement(seedOfText('aleph test person Bea'), device, now)
      const planted: DeviceRecord = { v: 1, statement, name: 'Ana’s laptop', platform: 'mac', seal: sealOf(statement, seedOfText('aleph test code key')) }
      rmSync(approvalAt(ws, device))
      plant(ws, ['approvals', `${device}.json`], planted)
      now += TICK_MS
      await laptop.service.tick()
      expect(viewIn(await laptop.service.view(), 'none').request).not.toBeNull()
      await desk.service.tick()
      await laptop.service.tick()
      expect(viewIn(await laptop.service.view(), 'ready').status).toBe('ready')
    },
    TICKS_MS,
  )

  it(
    'is gone from the folder once its computer took it, and stays gone',
    async () => {
      const { ws, desk, laptop, device } = await approvedNotTaken()
      expect(existsSync(approvalAt(ws, device))).toBe(true)
      for (let tick = 0; tick < 3; tick++) {
        now += TICK_MS
        await laptop.service.tick()
        await desk.service.tick()
        expect(existsSync(approvalAt(ws, device))).toBe(false)
      }
      expect(viewIn(await laptop.service.view(), 'ready').status).toBe('ready')
    },
    TICKS_MS,
  )

  it(
    'is written again while its request stands, and no longer once the request is gone or its window has passed',
    async () => {
      const { ws, desk, laptop, device } = await approvedNotTaken()
      const request = identityFolder(ws, 'requests', `${device}.json`)
      rmSync(approvalAt(ws, device))
      now += TICK_MS
      await desk.service.tick()
      expect(existsSync(approvalAt(ws, device))).toBe(true)
      rmSync(approvalAt(ws, device))
      rmSync(request)
      await desk.service.tick()
      expect(existsSync(approvalAt(ws, device))).toBe(false)
      // The laptop finds no approval and writes its request again, so the desktop keeps the approval once more.
      await laptop.service.tick()
      await desk.service.tick()
      expect([existsSync(request), existsSync(approvalAt(ws, device))]).toEqual([true, true])
      now += APPROVAL_WINDOW_MS
      await desk.service.tick()
      expect([existsSync(request), existsSync(approvalAt(ws, device))]).toEqual([true, false])
    },
    TICKS_MS,
  )
})

describe('a request given up', () => {
  it('takes the device key it asked with at the cut-off', async () => {
    const { computer } = world()
    const laptop = computer('Ana’s laptop')
    await asks(laptop)
    expect(existsSync(deviceKeyOf(laptop))).toBe(true)
    now += APPROVAL_WINDOW_MS + TICK_MS
    await laptop.service.tick()
    expect(existsSync(deviceKeyOf(laptop))).toBe(false)
    expect(viewIn(await laptop.service.view(), 'none').request?.expired).toBe(true)
  })

  it(
    'takes the approval with it on Cancel, and an approval that a late sync brings back is never taken',
    async () => {
      const { ws, laptop, device } = await approvedNotTaken()
      const approval = readFileSync(approvalAt(ws, device), 'utf8')
      const cancelled = await laptop.service.cancelAsk()
      expect(cancelled.ok).toBe(true)
      expect(existsSync(approvalAt(ws, device))).toBe(false)
      writeFileSync(approvalAt(ws, device), approval)
      now += TICK_MS
      await laptop.service.tick()
      expect(viewIn(await laptop.service.view(), 'none').request).toBeNull()
      expect(existsSync(deviceKeyOf(laptop))).toBe(false)
    },
    TICKS_MS,
  )
})
