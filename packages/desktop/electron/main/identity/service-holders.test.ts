import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkSigned, makeDeviceStatement, makeRemoval, sealPersonKey, wordsOf } from '@aleph/identity'
import { holderOf, recordOf } from './documents'
import { closeScans, keptScans } from './folder-scan'
import { openSealed, readKnown, readState, UNREADABLE, writeKnown, writeSealed } from './store'
import {
  approveNew,
  asks,
  deviceAsking,
  identityFolder,
  personOf,
  plant,
  restart,
  seedOfText,
  setUp,
  sharedWorld,
  signedBy,
  viewIn,
  type TestComputer,
} from './test-support'

// Holding the person's key (docs/plans/n1-review2-fixes.md, section 4.5,
// findings 3 and 9): each row says whether its computer holds the key, a
// removed computer that holds it keeps it until its person says otherwise,
// and the key counts only with this computer's holder statement and only when
// it makes the person `state.json` names. Fixed test values: hashes of fixed
// texts, never a real key.

const OTHER_PERSON = seedOfText('aleph test person 2')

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

const personSealed = (computer: TestComputer): string => join(computer.dir, 'person.sealed')

function deviceOf(computer: TestComputer): string {
  const state = readState(computer.dir)
  if (state === null || state === UNREADABLE) throw new Error('no identity')
  return state.device
}

/**
 * Makes `computer` stand for one a build from before #2262 approved: no key
 * here, and no holder statement of its own in app data or the folder. Its
 * other computers don't tick after this, or they would write theirs back.
 */
function asApprovedByOlderBuild(ws: string, computer: TestComputer): void {
  const device = deviceOf(computer)
  rmSync(personSealed(computer))
  const known = readKnown(computer.dir)
  writeKnown(computer.dir, { ...known, holders: known.holders.filter((holder) => holder.subject !== device) })
  rmSync(identityFolder(ws, personOf(computer), 'holders', `${device}.json`), { force: true })
}

/** Every file under `dir`, by its path below it. */
function filesUnder(dir: string, below = ''): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path, join(below, name)) : [join(below, name)]
  })
}

/**
 * The review's probe 4: the laptop, which holds the key since its approval,
 * is removed on the desktop, and someone with the laptop's files signs a
 * removal of the desktop and plants it. The desktop is then a removed
 * computer that holds the key.
 */
async function removedHolder() {
  const { ws, computer } = world()
  const desktop = computer('Ana’s desktop')
  const laptop = computer('Ana’s laptop')
  const words = await setUp(desktop)
  const laptopKey = await approveNew(desktop, laptop)
  for (const each of [laptop, desktop]) await each.service.tick()
  now += 60_000
  expect(await desktop.service.remove(laptopKey)).toEqual({ ok: true })
  const person = personOf(desktop)
  const desktopKey = deviceOf(desktop)
  const opened = await openSealed(laptop.dir, 'person', laptop.store)
  if (!opened.ok) throw new Error('the laptop’s key did not open')
  const planted = opened.secret.use((seed) => makeRemoval(seed, desktopKey, now))
  opened.secret.wipe()
  plant(ws, [person, 'removals', `${desktopKey}.json`], planted)
  await desktop.service.tick()
  return { ws, computer, desktop, laptop, words, person, desktopKey, laptopKey, planted }
}

describe('a removed computer that holds the key', () => {
  it('keeps the key: its view says it holds it, and asking again is refused and deletes nothing', async () => {
    const { desktop } = await removedHolder()
    expect(viewIn(await desktop.service.state(), 'removed')).toMatchObject({ holdsKey: true })
    expect(await desktop.service.ask()).toEqual({ ok: false, reason: 'exists' })
    expect(existsSync(personSealed(desktop))).toBe(true)
    expect(viewIn(await desktop.service.state(), 'removed')).toMatchObject({ holdsKey: true })
  }, 30_000)

  it('“Use this computer again” vouches for a new device key with the key it holds', async () => {
    const { desktop, laptop, person, desktopKey, planted } = await removedHolder()
    expect(await desktop.service.rejoin()).toEqual({ ok: true })
    const view = viewIn(await desktop.service.state(), 'ready')
    expect(view).toMatchObject({ holdsKey: true, person })
    const device = deviceOf(desktop)
    expect(device).not.toBe(desktopKey)
    const known = readKnown(desktop.dir)
    expect(
      recordOf(
        known.devices.find((record) => record.statement.subject === device),
        person,
        device,
      ),
    ).not.toBeNull()
    expect(
      holderOf(
        known.holders.find((holder) => holder.subject === device),
        person,
        device,
      ),
    ).not.toBeNull()
    expect(view.devices.find((row) => row.thisDevice)).toMatchObject({ device, holdsKey: true })
    // What it signs now passes, with every removal either computer knows and the planted one.
    await laptop.service.tick()
    const removals = [...readKnown(desktop.dir).removals, ...readKnown(laptop.dir).removals, planted]
    expect(checkSigned(await signedBy(desktop, 'test-note', { text: 'Ana’s note' }), removals)).toEqual({ ok: true, person })
  }, 30_000)

  it('“Forget my key here” deletes its copy of the key, and the computer can then ask again', async () => {
    const { desktop } = await removedHolder()
    expect(await desktop.service.forgetKey()).toEqual({ ok: true })
    expect(existsSync(personSealed(desktop))).toBe(false)
    expect(viewIn(await desktop.service.state(), 'removed')).toMatchObject({ holdsKey: false })
    expect(await desktop.service.ask()).toEqual({ ok: true })
  }, 30_000)

  it('“Use this computer again” and “Forget my key here” are refused anywhere else', async () => {
    const { computer } = world()
    const desktop = computer('Ana’s desktop')
    const laptop = computer('Ana’s laptop')
    const fresh = computer('Ana’s new desktop')
    await setUp(desktop)
    const laptopKey = await approveNew(desktop, laptop)
    // Its approval handed it the key: it forgets it, to stand for a removed computer without one.
    rmSync(personSealed(laptop))
    expect(await desktop.service.remove(laptopKey)).toEqual({ ok: true })
    await laptop.service.tick()
    viewIn(await laptop.service.state(), 'removed')
    // One that stands, one removed without the key, one with no identity.
    for (const each of [desktop, laptop, fresh]) {
      expect(await each.service.rejoin()).toEqual({ ok: false, reason: 'not-holder' })
      expect(await each.service.forgetKey()).toEqual({ ok: false, reason: 'not-holder' })
    }
    expect(existsSync(personSealed(desktop))).toBe(true)
  }, 30_000)
})

describe('who holds the key', () => {
  it('both computers mark the laptop’s row once it took the key with its approval, and a removal unmarks it', async () => {
    const { computer } = world()
    const desktop = computer('Ana’s desktop')
    const laptop = computer('Ana’s laptop')
    await setUp(desktop)
    const laptopKey = await approveNew(desktop, laptop)
    const row = async (on: TestComputer) => viewIn(await on.service.state(), 'ready').devices.find((each) => each.device === laptopKey)
    for (const each of [laptop, desktop]) await each.service.tick()
    for (const each of [desktop, laptop]) expect(await row(each)).toMatchObject({ holdsKey: true })
    expect((await row(desktop))?.removedAt).toBeNull()
    expect(viewIn(await desktop.service.state(), 'ready').devices.find((each) => each.thisDevice)).toMatchObject({ holdsKey: true })
    expect(await desktop.service.remove(laptopKey)).toEqual({ ok: true })
    expect(await row(desktop)).toMatchObject({ holdsKey: false })
  }, 30_000)

  it('a key left by another seed, with no holder statement of this computer, is not held, and is never used', async () => {
    const { ws, computer } = world()
    const desktop = computer('Ana’s desktop')
    const laptop = computer('Ana’s laptop')
    await setUp(desktop)
    await approveNew(desktop, laptop)
    asApprovedByOlderBuild(ws, laptop)
    // A set-up that stopped part-way, or a file put there: a person key of another seed, sealed with this computer's own store.
    expect(await writeSealed(laptop.dir, 'person', laptop.store, OTHER_PERSON)).toEqual({ ok: true })
    const left = readFileSync(personSealed(laptop))
    await laptop.service.tick()
    expect(viewIn(await laptop.service.state(), 'ready')).toMatchObject({ holdsKey: false })
    expect(await laptop.service.sheet()).toEqual({ ok: false, reason: 'not-holder' })
    expect(readFileSync(personSealed(laptop)).equals(left)).toBe(true)
  }, 30_000)

  it('a holder whose key file is swapped for another seed’s signs nothing with it', async () => {
    const { ws, computer } = world()
    const desktop = computer('Ana’s desktop')
    const laptop = computer('Ana’s laptop')
    const tablet = computer('Ana’s tablet')
    await setUp(desktop)
    const laptopKey = await approveNew(desktop, laptop)
    expect(await writeSealed(desktop.dir, 'person', desktop.store, OTHER_PERSON)).toEqual({ ok: true })
    const words = await asks(tablet)
    const before = filesUnder(identityFolder(ws))
    expect(await desktop.service.approve(words)).toEqual({ ok: false, reason: 'key-store' })
    expect(await desktop.service.remove(laptopKey)).toEqual({ ok: false, reason: 'key-store' })
    expect(await desktop.service.sheet()).toEqual({ ok: false, reason: 'key-store' })
    const asked = await desktop.service.challenge()
    expect(asked.ok).toBe(true)
    expect(await desktop.service.confirmSheet(wordsOf(OTHER_PERSON).slice(0, 3))).toEqual({ ok: false, reason: 'key-store' })
    expect(filesUnder(identityFolder(ws))).toEqual(before)
    expect(readKnown(desktop.dir).removals).toEqual([])
  }, 30_000)

  it('on a recovered computer, its earlier key holds the key and stops counting toward the holders', async () => {
    const { computer, options } = world()
    const desktop = computer('Ana’s desktop')
    const words = await setUp(desktop)
    const earlier = deviceOf(desktop)
    const reset = await restart(desktop, options('Ana’s desktop'))
    expect(await reset.recover(words.join(' '), null, false)).toEqual({ ok: true })
    const view = viewIn(await reset.state(), 'ready')
    expect(view.devices.find((row) => row.device === earlier)).toMatchObject({ earlier: true, holdsKey: true })
    // The earlier key may be gone for good, so this computer counts as the one holder: the page shows "Your key is on this computer alone".
    expect(view.holders).toBe(1)
  }, 30_000)
})

describe('making a new identity', () => {
  it('is refused on a removed computer and on one whose keys can’t be read', async () => {
    const { computer, options } = world()
    const desktop = computer('Ana’s desktop')
    const laptop = computer('Ana’s laptop')
    await setUp(desktop)
    const laptopKey = await approveNew(desktop, laptop)
    expect(await desktop.service.remove(laptopKey)).toEqual({ ok: true })
    await laptop.service.tick()
    viewIn(await laptop.service.state(), 'removed')
    expect(await laptop.service.create(null)).toEqual({ ok: false, reason: 'exists' })
    const reset = await restart(desktop, options('Ana’s desktop'))
    expect(await reset.state()).toEqual({ available: true, status: 'unreadable', keyStore: 'system' })
    expect(await reset.create(null)).toEqual({ ok: false, reason: 'exists' })
    expect(personOf(desktop)).toBe(personOf(laptop))
  }, 30_000)
})

describe('the approval in the folder', () => {
  it('is never handed to a computer removed before it took it', async () => {
    const { ws, computer } = world()
    const desktop = computer('Ana’s desktop')
    const laptop = computer('Ana’s laptop')
    await setUp(desktop)
    const words = await asks(laptop)
    const laptopKey = deviceAsking(ws, words)
    expect(await desktop.service.approve(words)).toEqual({ ok: true, name: 'Ana’s laptop' })
    expect(await desktop.service.remove(laptopKey)).toEqual({ ok: true })
    await desktop.service.tick()
    expect(existsSync(identityFolder(ws, 'approvals', `${laptopKey}.json`))).toBe(false)
    await laptop.service.tick()
    expect(viewIn(await laptop.service.state(), 'none').request).not.toBeNull()
  }, 30_000)
})

describe('the key a new computer is handed', () => {
  const PASSPHRASE = 'bea-test-passphrase'
  const approvalFile = (ws: string, device: string): string => identityFolder(ws, 'approvals', `${device}.json`)
  const readApproval = (ws: string, device: string): Record<string, unknown> =>
    JSON.parse(readFileSync(approvalFile(ws, device), 'utf8')) as Record<string, unknown>
  /** Writes `value` at the approval's path as a new file, so its stat differs from the one before. */
  function replaceApproval(ws: string, device: string, value: unknown): void {
    rmSync(approvalFile(ws, device), { force: true })
    plant(ws, ['approvals', `${device}.json`], value)
  }
  /** The sheet's words, when the computer answers them. */
  async function sheetOf(computer: TestComputer): Promise<string[] | null> {
    const sheet = await computer.service.sheet()
    return sheet.ok ? sheet.words : null
  }
  /** Ana's desktop, set up, and her laptop, asking and approved on the desktop, the approval not yet taken. */
  async function approvedNotTaken(more: { laptop?: Partial<Parameters<ReturnType<typeof world>['computer']>[1]> } = {}) {
    const made = world()
    const a = made.computer('Ana’s desktop')
    const b = made.computer('Ana’s laptop', more.laptop)
    const words = await setUp(a)
    if (more.laptop?.passphrase === true) expect(await b.service.unlock(PASSPHRASE)).toEqual({ ok: true })
    const asked = await asks(b)
    const device = deviceAsking(made.ws, asked)
    expect(await a.service.approve(asked)).toEqual({ ok: true, name: 'Ana’s laptop' })
    return { ...made, a, b, words, device, asked }
  }

  it('B, approved by A, holds the key: its sheet is A’s, both count two holders, and with A stopped B approves C and removes A', async () => {
    const { computer } = world()
    const a = computer('Ana’s desktop')
    const b = computer('Ana’s laptop')
    const words = await setUp(a)
    // A set-up that stopped part-way left a person key of another seed: the approval's key is written over it.
    expect(await writeSealed(b.dir, 'person', b.store, OTHER_PERSON)).toEqual({ ok: true })
    const device = await approveNew(a, b)
    expect(viewIn(await b.service.state(), 'ready')).toMatchObject({ holdsKey: true, person: personOf(a) })
    expect(await sheetOf(b)).toEqual(words)
    for (const each of [a, b]) await each.service.tick()
    for (const each of [a, b]) expect(viewIn(await each.service.state(), 'ready')).toMatchObject({ holdsKey: true, holders: 2 })
    expect(viewIn(await a.service.state(), 'ready').devices.find((row) => row.device === device)).toMatchObject({ holdsKey: true })
    // A's service stops: nothing of A's runs from here.
    const desktopKey = deviceOf(a)
    const c = computer('Ana’s tablet')
    await approveNew(b, c)
    expect(viewIn(await c.service.state(), 'ready')).toMatchObject({ holdsKey: true, person: personOf(a) })
    now += 60_000
    expect(await b.service.remove(desktopKey)).toEqual({ ok: true })
    expect(viewIn(await b.service.state(), 'ready').devices.find((row) => row.device === desktopKey)?.removedAt).not.toBeNull()
  }, 30_000)

  it('A counts B from the approval on, before B has taken it, and no longer once the window has passed', async () => {
    const { a, b, device } = await approvedNotTaken()
    const view = viewIn(await a.service.state(), 'ready')
    expect(readState(b.dir)).toBeNull()
    expect(view.holders).toBe(2)
    expect(view.devices.find((row) => row.device === device)).toMatchObject({ holdsKey: true })
    // A's tick deletes the approval past its window: B never took the key.
    now += 46 * 60_000
    const later = viewIn(await a.service.state(), 'ready')
    expect(later.holders).toBe(1)
    expect(later.devices.find((row) => row.device === device)).toMatchObject({ holdsKey: false })
  }, 30_000)

  it('A counts B no longer once it removes it before B took the approval', async () => {
    const { ws, a, device } = await approvedNotTaken()
    expect(viewIn(await a.service.state(), 'ready').holders).toBe(2)
    now += 60_000
    expect(await a.service.remove(device)).toEqual({ ok: true })
    // The view alone, with no tick: the approval is still in the folder, and the removal is what counts.
    const view = viewIn(await a.service.view(), 'ready')
    expect(existsSync(approvalFile(ws, device))).toBe(true)
    expect(view.holders).toBe(1)
    expect(view.devices.find((row) => row.device === device)).toMatchObject({ holdsKey: false })
  }, 30_000)

  it('an approval of B by another person, put in the folder, counts for nothing', async () => {
    const { ws, a, device } = await approvedNotTaken()
    const statement = makeDeviceStatement(OTHER_PERSON, device, T0)
    replaceApproval(ws, device, { ...readApproval(ws, device), statement, key: sealPersonKey(OTHER_PERSON, device) })
    // The view alone: a tick would write A's own approval over it.
    const view = viewIn(await a.service.view(), 'ready')
    expect(view.holders).toBe(1)
    expect(view.devices.find((row) => row.device === device)).toMatchObject({ holdsKey: false })
  }, 30_000)

  it('the folder holds the sealed key until B takes it, and A’s next tick leaves it gone', async () => {
    const { ws, a, b, device } = await approvedNotTaken()
    const approval = readApproval(ws, device)
    expect(typeof approval.key === 'string' ? approval.key.length : null).toBe(124)
    await b.service.tick()
    expect(existsSync(approvalFile(ws, device))).toBe(false)
    await a.service.tick()
    expect(existsSync(approvalFile(ws, device))).toBe(false)
    expect(viewIn(await b.service.state(), 'ready')).toMatchObject({ holdsKey: true })
  }, 30_000)

  it.each([
    ['another seed’s box', (device: string) => sealPersonKey(OTHER_PERSON, device)],
    ['92 random bytes', () => randomBytes(92).toString('base64')],
  ])(
    'the true record and seal with %s: B takes nothing and deletes it, A writes a good one, and B takes that',
    async (_, boxOf) => {
      const { ws, a, b, device } = await approvedNotTaken()
      replaceApproval(ws, device, { ...readApproval(ws, device), key: boxOf(device) })
      await b.service.tick()
      expect(readState(b.dir)).toBeNull()
      expect(existsSync(join(b.dir, 'person.sealed'))).toBe(false)
      expect(existsSync(approvalFile(ws, device))).toBe(false)
      await a.service.tick()
      expect(existsSync(approvalFile(ws, device))).toBe(true)
      await b.service.tick()
      expect(viewIn(await b.service.state(), 'ready')).toMatchObject({ holdsKey: true })
    },
    30_000,
  )

  it('an approval with no key is none: B keeps waiting with its request', async () => {
    const { ws, b, device, asked } = await approvedNotTaken()
    const { key: _key, ...record } = readApproval(ws, device)
    replaceApproval(ws, device, record)
    await b.service.tick()
    expect(viewIn(await b.service.state(), 'none').request).not.toBeNull()
    expect(existsSync(identityFolder(ws, 'requests', `${asked[0] ?? ''}.json`))).toBe(true)
  }, 30_000)

  it('a key store that refuses one write leaves B with no identity, and B takes the approval at the next tick', async () => {
    const { ws, b, device } = await approvedNotTaken()
    b.safeStorage.failNext()
    await b.service.tick()
    expect(readState(b.dir)).toBeNull()
    expect(existsSync(approvalFile(ws, device))).toBe(true)
    await b.service.tick()
    expect(viewIn(await b.service.state(), 'ready')).toMatchObject({ holdsKey: true })
  }, 30_000)

  it('a third computer of the person writes a deleted approval again, and one whose key file was deleted writes none', async () => {
    const { ws, computer, a, b, device } = await approvedNotTaken()
    const c = computer('Ana’s tablet')
    const d = computer('Ana’s phone stand-in')
    await approveNew(a, c)
    await approveNew(a, d)
    rmSync(join(d.dir, 'person.sealed'))
    rmSync(approvalFile(ws, device))
    // Each ticks twice: the first learns B's record from the folder, the second keeps its approval.
    for (let tick = 0; tick < 2; tick++) await d.service.tick()
    expect(existsSync(approvalFile(ws, device))).toBe(false)
    for (let tick = 0; tick < 2; tick++) await c.service.tick()
    expect(existsSync(approvalFile(ws, device))).toBe(true)
    await b.service.tick()
    expect(viewIn(await b.service.state(), 'ready')).toMatchObject({ holdsKey: true })
    expect(await sheetOf(b)).toEqual(await sheetOf(c))
  }, 30_000)

  it('B, asked with a passphrase and locked after a relaunch, takes nothing until it is unlocked', async () => {
    const { ws, options, b, device } = await approvedNotTaken({ laptop: { passphrase: true } })
    const relaunched = await restart(b, options('Ana’s laptop'))
    await relaunched.tick()
    expect(readState(b.dir)).toBeNull()
    expect(existsSync(approvalFile(ws, device))).toBe(true)
    expect(await relaunched.unlock(PASSPHRASE)).toEqual({ ok: true })
    await relaunched.tick()
    expect(viewIn(await relaunched.state(), 'ready')).toMatchObject({ holdsKey: true, locked: false })
  }, 30_000)
})
