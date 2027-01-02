// The notes a person's computers leave each other about their inbox
// (docs/plans/network-1-people.md, section 10), first as one computer writes
// and reads them over a folder of its own, then between two computers over a
// real relay and an instance in the test's process (`test-instance.ts`): a
// computer approved with the code words learns from a note which instance the
// inbox is on. Ana shares "Trip plan" with Bea, whose laptop and desktop both
// hold her person key. Every person is invented.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeRemoval, signInboxNote } from '@aleph/identity'
import type { DeviceRemoval, InboxNote, NetworkRequest } from '@aleph/shared'
import { ana, anaDesktop, bea, beaDesktop, beaLaptop, cai, caiLaptop, type Device } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import type { Actor } from '../identity/actor.js'
import { InboxNotes } from './inbox-notes.js'
import type { Wait } from './relay-client.js'
import { readInbox, requestAt, testInstance, type TestInstance } from './test-instance.js'
import {
  EMPTY_WORKSPACE,
  TEST_INSTANCE,
  TRIP,
  TRIP_WORKSPACE,
  carryFolder,
  member,
  quickWait,
  removeRoots,
  testActor,
  until,
  type Member,
  type MemberOptions,
} from './test-support.js'

const roots: string[] = []

const notesDir = (folder: string): string => join(folder, '.aleph', 'inbox-notes')
const noteFile = (folder: string, device: Device): string => join(notesDir(folder), `${device.key}.json`)
const readNote = (folder: string, device: Device): InboxNote => JSON.parse(readFileSync(noteFile(folder, device), 'utf8')) as InboxNote
/** Tells a file from one written over it since: each write renames a new file into place. */
const fileId = (folder: string, device: Device): number => statSync(noteFile(folder, device)).ino

/** One computer's notes over a folder that holds a workspace. `notes` is what it noted. */
interface OneComputer {
  notes: InboxNotes
  actor: Actor
  noted: string[]
}

function folderOfOne(): string {
  const folder = mkdtempSync(join(tmpdir(), 'aleph-inbox-notes-'))
  roots.push(folder)
  writeFileSync(join(folder, 'home.org'), '')
  return folder
}

/** Bea's laptop, or her desktop, over `folder`. */
function computer(
  folder: string | null,
  device: Device,
  options: {
    devices?: () => readonly string[]
    removals?: () => DeviceRemoval[]
    held?: () => boolean
    home?: () => string
    clock?: () => number
  } = {},
): OneComputer {
  const {
    devices = () => [beaLaptop.key, beaDesktop.key].filter((key) => key !== device.key),
    removals = () => [],
    held = () => true,
    home = () => TEST_INSTANCE,
    clock = () => AT,
  } = options
  const actor = testActor(bea, device, 'Bea Sousa', { removals })
  const noted: string[] = []
  const note = (what: string, code: string): void => void noted.push(`${what}: ${code}`)
  return { notes: new InboxNotes({ actor, folder: () => folder, devices, home, held, clock, note }), actor, noted }
}

/** `text` as the file `name` of the folder's notes. */
function plant(folder: string, name: string, text: string): string {
  mkdirSync(notesDir(folder), { recursive: true })
  const path = join(notesDir(folder), name)
  writeFileSync(path, text)
  return path
}

const signedBy = (device: Device, domain: string): string => JSON.stringify(signInboxNote({ domain, at: AT }, device.seed, device.proof))

describe('the notes of one computer', () => {
  afterEach(() => {
    removeRoots(roots)
  })

  it('are written again only when the instance changed, and a restart writes nothing over one that stands', async () => {
    const folder = folderOfOne()
    await computer(folder, beaLaptop).notes.say()
    const [written, { note }] = [fileId(folder, beaLaptop), readNote(folder, beaLaptop)]
    expect(note).toEqual({ v: 1, person: bea.key, domain: TEST_INSTANCE, written_at: '2026-12-26T10:00:00Z' })
    let home = TEST_INSTANCE
    const again = computer(folder, beaLaptop, { clock: () => AT + 60_000, home: () => home })
    const signed = vi.spyOn(again.actor, 'inboxNote')
    expect(again.notes.look()).toBe(false)
    await again.notes.say()
    expect(fileId(folder, beaLaptop)).toBe(written)
    expect(signed).not.toHaveBeenCalled()
    home = 'pub.example'
    await again.notes.say()
    expect(readNote(folder, beaLaptop).note).toEqual({ ...note, domain: 'pub.example', written_at: '2026-12-26T10:01:00Z' })
  })

  it('are put back after the folder lost the file, or holds an older copy or another text in its place', async () => {
    const folder = folderOfOne()
    let [now, home] = [AT, TEST_INSTANCE]
    const { notes, noted } = computer(folder, beaLaptop, { clock: () => now, home: () => home })
    await notes.say()
    const older = readFileSync(noteFile(folder, beaLaptop), 'utf8')
    ;[now, home] = [AT + 60_000, 'pub.example']
    await notes.say()
    rmSync(noteFile(folder, beaLaptop))
    for (const text of [null, older, 'cut sh']) {
      if (text !== null) plant(folder, `${beaLaptop.key}.json`, text)
      expect(notes.look()).toBe(false)
      await notes.say()
      // The instance it said last: nothing was taken from what stood in its place.
      expect(readNote(folder, beaLaptop).note.domain).toBe('pub.example')
    }
    expect(noted).toEqual([])
  })

  it('leave a removed computer’s aside and delete its file, also one taken before the removal was known', async () => {
    const folder = folderOfOne()
    const removals: DeviceRemoval[] = []
    let devices = [beaLaptop.key]
    await computer(folder, beaLaptop).notes.say()
    const desktop = computer(folder, beaDesktop, { removals: () => removals, devices: () => devices })
    expect(desktop.notes.look()).toBe(true)
    expect(desktop.notes.domain()).toBe(TEST_INSTANCE)
    removals.push(makeRemoval(bea.seed, beaLaptop.key, AT))
    devices = []
    expect(desktop.notes.look()).toBe(true)
    expect([desktop.notes.domain(), existsSync(noteFile(folder, beaLaptop))]).toEqual([null, false])
    expect(desktop.noted).toEqual([])
  })

  it('take nothing from another person’s note, one under another computer’s name, or a text that is no note, and leave each where it is', () => {
    const folder = folderOfOne()
    const planted = [
      plant(folder, `${caiLaptop.key}.json`, signedBy(caiLaptop, 'pub.example')),
      // A true note of the laptop's, under the name of a computer that didn't write it.
      plant(folder, `${'ab'.repeat(32)}.json`, signedBy(beaLaptop, 'pub.example')),
      plant(folder, `${'01'.repeat(32)}.json`, 'null'),
      plant(folder, `${'02'.repeat(32)}.json`, '{ "note": '),
      plant(folder, `${'03'.repeat(32)}.json`, '[]'),
      plant(folder, `${'04'.repeat(32)}.json`, `${signedBy(beaLaptop, 'pub.example')}${' '.repeat(512 * 1024)}`),
      plant(folder, 'readme.txt', 'Trip'),
    ]
    const { notes, noted } = computer(folder, beaDesktop)
    expect([notes.look(), notes.look(), notes.domain()]).toEqual([false, false, null])
    expect(planted.every((path) => existsSync(path))).toBe(true)
    expect(noted).toEqual([])
  })

  it('are written once the computer goes by a handle with a workspace open, with no other computer too, and with no workspace or no handle are not', async () => {
    const folder = folderOfOne()
    await computer(null, beaLaptop).notes.say()
    let [held, devices] = [false, [] as string[]]
    const { notes } = computer(folder, beaLaptop, { held: () => held, devices: () => devices })
    await notes.say()
    expect(readdirSync(folder)).toEqual(['home.org'])
    held = true
    await notes.say()
    expect(readdirSync(notesDir(folder))).toEqual([`${beaLaptop.key}.json`])
    // Another computer approved, and then none again: the note stays through both.
    for (const others of [[beaDesktop.key], []]) {
      devices = others
      notes.look()
      await notes.say()
      expect(readdirSync(notesDir(folder))).toEqual([`${beaLaptop.key}.json`])
    }
  })

  it('note a failure by its code alone, and are written at the next say', async () => {
    const folder = folderOfOne()
    const { notes, actor, noted } = computer(folder, beaLaptop)
    vi.spyOn(actor, 'inboxNote').mockRejectedValueOnce(Object.assign(new Error('/Users/bea/Notes'), { name: 'ActorError' }))
    await notes.say()
    expect([noted, existsSync(noteFile(folder, beaLaptop))]).toEqual([['inbox-notes: ActorError'], false])
    await notes.say()
    expect(readNote(folder, beaLaptop).note.domain).toBe(TEST_INSTANCE)
  })
})

let relay: TestRelay
let members: Member[] = []
let instance: TestInstance

/** The read that comes every five minutes is left out, so an inbox is read when a test asks; the look at the folder comes every 0.3 s. */
const noPace: Wait = (ms, then) => (ms >= 60_000 ? () => undefined : quickWait(ms, then))

/** What a computer knows of its person's instance, where it isn't the test's first with a handle held. */
type Knows = MemberOptions['instance']

function start(actor: Actor, text: string, knows: Knows = instance): Member {
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots, instance: knows, wait: noPace })
  members.push(made)
  void made.service.settle()
  return made
}

const startAna = (): Member => start(testActor(ana, anaDesktop, 'Ana Lima'), TRIP_WORKSPACE)
/** Bea's two computers, each of which holds her person key and knows of the other. */
const startLaptop = (knows?: Knows): Member => start(testActor(bea, beaLaptop, 'Bea Sousa', { devices: () => [beaDesktop.key] }), EMPTY_WORKSPACE, knows)
const startDesktop = (knows?: Knows): Member => start(testActor(bea, beaDesktop, 'Bea Sousa', { devices: () => [beaLaptop.key] }), EMPTY_WORKSPACE, knows)

/** Ana shares the trip plan with Bea by her handle. */
async function shareWithBea(a: Member, typed = '@bea'): Promise<void> {
  const found = await a.service.network({ do: 'find', typed })
  if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
  expect(await a.service.network({ do: 'share', node: TRIP, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node: TRIP })
}

const requestsOf = async (one: Member): Promise<NetworkRequest[]> => (await one.service.state()).requests

/** Every file under `folder`, as text. */
const filesOf = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true }).flatMap((entry) =>
    entry.isFile() ? [readFileSync(join(entry.parentPath, entry.name)).toString('latin1')] : [],
  )

async function startWorld(): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
    { handle: 'cai', person: cai, device: caiLaptop, name: 'Cai Reis' },
  ])
}

async function endWorld(): Promise<void> {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
}

describe('a request on a computer approved after it was made', () => {
  beforeEach(startWorld)
  afterEach(endWorld)

  it('leaves no title, name or handle in either computer’s folder', async () => {
    const [a, laptop] = [startAna(), startLaptop()]
    await shareWithBea(a)
    await requestAt(laptop)
    const desktop = startDesktop()
    carryFolder(laptop, desktop)
    await requestAt(desktop)
    await until('the desktop wrote its own note', () => existsSync(noteFile(desktop.folder, beaDesktop)))
    const texts = [...filesOf(laptop.folder), ...filesOf(desktop.folder)]
    // The laptop's note in both folders, and the desktop's own, beside the two empty `home.org`.
    expect(texts.filter((text) => text !== '')).toHaveLength(3)
    for (const word of ['Trip plan', 'Ana Lima', '@ana', '"ana"']) expect(texts.some((text) => text.includes(word))).toBe(false)
  }, 60_000)
})

describe('a new computer, where its person never set up their handle', () => {
  /** The instance Bea is on here. A computer that holds no handle would ask the first one, `aleph.example`, for her. */
  const ELSEWHERE = 'pub.example'

  beforeEach(async () => {
    await startWorld()
    instance = testInstance([
      { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
      { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa', domain: ELSEWHERE },
    ])
  })
  afterEach(endWorld)

  const laptopElsewhere = (): Member => startLaptop({ fetch: instance.fetch, home: ELSEWHERE })
  const newDesktop = (): Member => startDesktop({ fetch: instance.fetch, held: false })

  it('learns the instance from another computer’s note, and shows what waits there, with that computer stopped', async () => {
    const [a, laptop] = [startAna(), laptopElsewhere()]
    await shareWithBea(a, `@bea@${ELSEWHERE}`)
    await requestAt(laptop)
    members = members.filter((one) => one !== laptop)
    await laptop.close()
    const reads = instance.count('/inbox/read')
    const desktop = newDesktop()
    expect(await readInbox(desktop)).toEqual([])
    expect([instance.count('/inbox/read'), existsSync(noteFile(desktop.folder, beaDesktop))]).toEqual([reads, false])
    carryFolder(laptop, desktop)
    // Nothing asks: the desktop looks at the folder on its own while it knows no instance.
    await until('the desktop shows the request', async () => (await requestsOf(desktop)).length === 1, 3000)
    expect((await requestsOf(desktop))[0]).toMatchObject({ node: TRIP, title: 'Trip plan', from: { name: 'Ana Lima' } })
    await until('the desktop wrote its own note', () => existsSync(noteFile(desktop.folder, beaDesktop)))
    expect(readNote(desktop.folder, beaDesktop).note.domain).toBe(ELSEWHERE)
    expect([laptop.notes, desktop.notes]).toEqual([[], []])
  }, 60_000)

  it('shows a request made after it was approved, which its sender wrapped for it', async () => {
    const [a, laptop] = [startAna(), laptopElsewhere()]
    await readInbox(laptop)
    const reads = instance.count('/inbox/read')
    const desktop = newDesktop()
    carryFolder(laptop, desktop)
    await until('the desktop read the inbox', () => instance.count('/inbox/read') > reads)
    await shareWithBea(a, `@bea@${ELSEWHERE}`)
    expect(await requestAt(desktop)).toMatchObject({ node: TRIP, title: 'Trip plan' })
    expect(instance.inbox(bea.key)[0]?.invitation.wraps.map((wrap) => wrap.to)).toContain(beaDesktop.key)
    expect(desktop.notes).toEqual([])
  }, 60_000)

  it('learns nothing from another person’s note', async () => {
    const desktop = newDesktop()
    plant(desktop.folder, `${caiLaptop.key}.json`, signedBy(caiLaptop, ELSEWHERE))
    expect(await readInbox(desktop)).toEqual([])
    // A few looks pass as well.
    await new Promise((done) => setTimeout(done, 700))
    expect([instance.asked, existsSync(noteFile(desktop.folder, beaDesktop))]).toEqual([[], false])
  }, 60_000)

  it('keeps the instance it has, whatever another’s note says', async () => {
    const desktop = startDesktop({ fetch: instance.fetch, home: ELSEWHERE })
    plant(desktop.folder, `${beaLaptop.key}.json`, signedBy(beaLaptop, 'other.example'))
    await until('the desktop wrote its own note', () => existsSync(noteFile(desktop.folder, beaDesktop)))
    await readInbox(desktop)
    expect(readNote(desktop.folder, beaDesktop).note.domain).toBe(ELSEWHERE)
  }, 60_000)
})
