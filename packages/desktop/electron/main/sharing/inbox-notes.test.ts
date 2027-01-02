// The notes a person's computers leave each other about their inbox
// (docs/plans/network-1-people.md, section 10), first as one computer writes
// and reads them over a folder of its own, then between two computers over a
// real relay and an instance in the test's process (`test-instance.ts`): an
// invitation made before a computer was approved shows there once another of
// the person's passed its key. Ana shares "Trip plan" with Bea, whose laptop
// holds her person key and whose desktop, approved with the code words, holds
// its own key alone. Every person is invented.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeInboxInvitation, makeProfile, makeRemoval, signInboxNote, signProfile } from '@aleph/identity'
import type { DeviceRemoval, InboxInvitation, InboxNote, NetworkRequest } from '@aleph/shared'
import { ana, anaDesktop, bea, beaDesktop, beaLaptop, cai, caiLaptop, tripPlan, type Device } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import type { Actor } from '../identity/actor.js'
import { hashText } from '../org-file-state.js'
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
/** The computers a note in `folder` by `device` passes a key to, and the invitations it passes. */
const passedIn = (folder: string, device: Device): Array<[string, string]> => readNote(folder, device).note.keys.map(({ of, to }) => [of, to])
/** Tells a file from one written over it since: each write renames a new file into place. */
const fileId = (folder: string, device: Device): number => statSync(noteFile(folder, device)).ino

/** An invitation of Ana's to Bea for "Trip plan", its key wrapped for Bea's person key and for `devices`. */
function invitationFor(devices: string[], at = AT): InboxInvitation {
  const card = signProfile(makeProfile({ author: ana.key, name: 'Ana Lima', issuedAt: AT }), anaDesktop.seed, anaDesktop.proof)
  const where = { handle: 'ana', domain: TEST_INSTANCE, room: tripPlan.key, relay: 'wss://relay.example/v1/relay', node: TRIP }
  return makeInboxInvitation({ to: bea.key, devices, ...where, role: 'edit', title: 'Trip plan', card, at }, anaDesktop.seed, anaDesktop.proof)
}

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

/** Bea's laptop, or her desktop, which holds its own key alone, over `folder`. */
function computer(
  folder: string | null,
  device: Device,
  options: { devices?: () => readonly string[]; removals?: () => DeviceRemoval[]; held?: () => boolean; clock?: () => number } = {},
): OneComputer {
  const {
    devices = () => [beaLaptop.key, beaDesktop.key].filter((key) => key !== device.key),
    removals = () => [],
    held = () => true,
    clock = () => AT,
  } = options
  const actor = testActor(bea, device, 'Bea Sousa', { holdsPersonKey: device === beaLaptop, removals })
  const noted: string[] = []
  const note = (what: string, code: string): void => void noted.push(`${what}: ${code}`)
  return { notes: new InboxNotes({ actor, folder: () => folder, devices, home: () => TEST_INSTANCE, held, clock, note }), actor, noted }
}

/** `text` as the file `name` of the folder's notes. */
function plant(folder: string, name: string, text: string): string {
  mkdirSync(notesDir(folder), { recursive: true })
  const path = join(notesDir(folder), name)
  writeFileSync(path, text)
  return path
}

const signedBy = (device: Device, domain: string): string => JSON.stringify(signInboxNote({ domain, keys: [], yes: [], at: AT }, device.seed, device.proof))

describe('the notes of one computer', () => {
  afterEach(() => {
    removeRoots(roots)
  })

  it('pass an invitation’s key to a computer its sender made no wrap for, which opens it, and to no other', async () => {
    const folder = folderOfOne()
    const [early, late] = [invitationFor([]), invitationFor([beaDesktop.key], AT + 1000)]
    const [laptop, desktop] = [computer(folder, beaLaptop), computer(folder, beaDesktop)]
    await laptop.notes.pass([early, late])
    expect(readNote(folder, beaLaptop).note).toMatchObject({ person: bea.key, domain: TEST_INSTANCE, yes: [] })
    expect(passedIn(folder, beaLaptop)).toEqual([[hashText(early.sig), beaDesktop.key]])
    expect(await desktop.actor.openInvitation(early, desktop.notes.boxes(early))).toMatchObject({ ok: false, reason: 'no-wrap' })
    expect([desktop.notes.look(), desktop.notes.look()]).toEqual([true, false])
    expect(await desktop.actor.openInvitation(early, desktop.notes.boxes(early))).toMatchObject({ ok: true, title: 'Trip plan' })
    expect([desktop.notes.boxes(late), desktop.notes.domain(), laptop.notes.domain()]).toEqual([[], TEST_INSTANCE, null])
    expect([laptop.noted, desktop.noted]).toEqual([[], []])
  })

  it('are written again only when what they say changed, and a restart keeps the boxes they hold', async () => {
    const folder = folderOfOne()
    const early = invitationFor([])
    const first = computer(folder, beaLaptop)
    await first.notes.pass([early])
    const [written, { note }] = [fileId(folder, beaLaptop), readNote(folder, beaLaptop)]
    await first.notes.pass([early])
    const again = computer(folder, beaLaptop, { clock: () => AT + 60_000 })
    const passKeys = vi.spyOn(again.actor, 'passKeys')
    expect(again.notes.look()).toBe(false)
    await again.notes.pass([early])
    expect(fileId(folder, beaLaptop)).toBe(written)
    expect(passKeys).not.toHaveBeenCalled()
    await again.notes.pass([])
    expect(readNote(folder, beaLaptop).note).toEqual({ ...note, written_at: '2026-12-26T10:01:00Z', keys: [] })
  })

  it('are put back after the folder lost the file, or holds an older copy or another text in its place', async () => {
    const folder = folderOfOne()
    let now = AT
    const { notes, noted } = computer(folder, beaLaptop, { clock: () => now })
    await notes.pass([])
    const older = readFileSync(noteFile(folder, beaLaptop), 'utf8')
    now += 60_000
    const early = invitationFor([])
    await notes.pass([early])
    const { keys } = readNote(folder, beaLaptop).note
    rmSync(noteFile(folder, beaLaptop))
    for (const text of [null, older, 'cut sh']) {
      if (text !== null) plant(folder, `${beaLaptop.key}.json`, text)
      expect(notes.look()).toBe(false)
      await notes.pass([early])
      // The very boxes it held before: nothing was taken from what stood in its place.
      expect(readNote(folder, beaLaptop).note.keys).toEqual(keys)
    }
    expect(keys).toHaveLength(1)
    expect(noted).toEqual([])
  })

  it('leave a removed computer’s aside and delete its file, also one taken before the removal was known', async () => {
    const folder = folderOfOne()
    const removals: DeviceRemoval[] = []
    let devices = [beaLaptop.key]
    const early = invitationFor([])
    await computer(folder, beaLaptop).notes.pass([early])
    const desktop = computer(folder, beaDesktop, { removals: () => removals, devices: () => devices })
    expect(desktop.notes.look()).toBe(true)
    expect(desktop.notes.boxes(early)).toHaveLength(1)
    removals.push(makeRemoval(bea.seed, beaLaptop.key, AT))
    devices = []
    expect(desktop.notes.look()).toBe(true)
    expect([desktop.notes.boxes(early), desktop.notes.domain(), existsSync(noteFile(folder, beaLaptop))]).toEqual([[], null, false])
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

  it('aren’t written with no other computer, no workspace open or no handle held, and one the person had goes with their last other computer', async () => {
    const folder = folderOfOne()
    await computer(folder, beaLaptop, { devices: () => [] }).notes.pass([invitationFor([])])
    await computer(folder, beaLaptop, { held: () => false }).notes.pass([invitationFor([])])
    await computer(null, beaLaptop).notes.pass([invitationFor([])])
    expect(readdirSync(folder)).toEqual(['home.org'])
    let devices = [beaDesktop.key]
    const { notes } = computer(folder, beaLaptop, { devices: () => devices })
    await notes.pass([invitationFor([])])
    expect(readdirSync(notesDir(folder))).toEqual([`${beaLaptop.key}.json`])
    devices = []
    await notes.pass([invitationFor([])])
    expect(readdirSync(notesDir(folder))).toEqual([])
  })

  it('pass no key to a computer that was removed, and keep the boxes of the others', async () => {
    const folder = folderOfOne()
    // A third computer, which another person's key stands for here.
    let devices = [beaDesktop.key, caiLaptop.key]
    const { notes } = computer(folder, beaLaptop, { devices: () => devices })
    const early = invitationFor([])
    await notes.pass([early])
    const [first, second] = readNote(folder, beaLaptop).note.keys
    expect([first?.to, second?.to]).toEqual([beaDesktop.key, caiLaptop.key])
    devices = [caiLaptop.key]
    await notes.pass([early])
    expect(readNote(folder, beaLaptop).note.keys).toEqual([second])
  })

  it('note a failure by its code alone, and are written at the next pass', async () => {
    const folder = folderOfOne()
    const { notes, actor, noted } = computer(folder, beaLaptop)
    vi.spyOn(actor, 'inboxNote').mockRejectedValueOnce(Object.assign(new Error('/Users/bea/Notes'), { name: 'ActorError' }))
    await notes.pass([invitationFor([])])
    expect([noted, existsSync(noteFile(folder, beaLaptop))]).toEqual([['inbox-notes: ActorError'], false])
    await notes.pass([invitationFor([])])
    expect(passedIn(folder, beaLaptop)).toHaveLength(1)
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
/** Bea's two computers, each of which knows of the other. */
const startLaptop = (knows?: Knows): Member => start(testActor(bea, beaLaptop, 'Bea Sousa', { devices: () => [beaDesktop.key] }), EMPTY_WORKSPACE, knows)
const startDesktop = (knows?: Knows): Member =>
  start(testActor(bea, beaDesktop, 'Bea Sousa', { devices: () => [beaLaptop.key], holdsPersonKey: false }), EMPTY_WORKSPACE, knows)

/** Ana shares the trip plan with Bea by her handle. */
async function shareWithBea(a: Member, typed = '@bea'): Promise<void> {
  const found = await a.service.network({ do: 'find', typed })
  if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
  expect(await a.service.network({ do: 'share', node: TRIP, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node: TRIP })
}

const requestsOf = async (one: Member): Promise<NetworkRequest[]> => (await one.service.state()).requests
const inboxOfBea = (): number => instance.inbox(bea.key).length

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

  it('can be declined there, and the key that opened it leaves the other’s note', async () => {
    const [a, laptop] = [startAna(), startLaptop()]
    await shareWithBea(a)
    await requestAt(laptop)
    expect(passedIn(laptop.folder, beaLaptop).map(([, to]) => to)).toEqual([beaDesktop.key])
    const desktop = startDesktop()
    carryFolder(laptop, desktop)
    const request = await requestAt(desktop)
    expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', from: { name: 'Ana Lima' } })
    expect(await desktop.service.network({ do: 'decline', room: request.room, from: ana.key })).toEqual({ ok: true })
    await until('the invitation is deleted', async () => (await readInbox(desktop)).length === 0 && inboxOfBea() === 0)
    expect(await readInbox(laptop)).toEqual([])
    expect(readNote(laptop.folder, beaLaptop).note.keys).toEqual([])
    expect(laptop.notes).toEqual([])
  }, 60_000)

  it('has its key out of the note once it is withdrawn, and a later one for the node is passed a key of its own', async () => {
    const [a, laptop] = [startAna(), startLaptop()]
    await shareWithBea(a)
    await requestAt(laptop)
    const [first] = passedIn(laptop.folder, beaLaptop)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Ana’s Aleph took the invitation back', async () => {
      await a.service.inbox()
      return inboxOfBea() === 0
    })
    expect(await readInbox(laptop)).toEqual([])
    expect(passedIn(laptop.folder, beaLaptop)).toEqual([])
    vi.setSystemTime(Date.now() + 1000)
    await shareWithBea(a)
    await requestAt(laptop)
    const [second] = passedIn(laptop.folder, beaLaptop)
    expect(second?.[1]).toBe(beaDesktop.key)
    expect(second?.[0]).not.toBe(first?.[0])
  }, 60_000)

  it('is passed no key while its sender is blocked, and opens there after the unblock', async () => {
    const [a, laptop] = [startAna(), startLaptop()]
    await shareWithBea(a)
    const { room } = await requestAt(laptop)
    expect(await laptop.service.network({ do: 'block', room, from: ana.key })).toEqual({ ok: true })
    await until('the invitation was held back', async () => (await readInbox(laptop)).length === 0 && inboxOfBea() === 0)
    expect(readNote(laptop.folder, beaLaptop).note.keys).toEqual([])
    const desktop = startDesktop()
    carryFolder(laptop, desktop)
    expect(await readInbox(desktop)).toEqual([])
    expect(desktop.notes).toEqual([])
    vi.setSystemTime(Date.now() + 1000)
    expect(await laptop.service.network({ do: 'unblock', person: ana.key })).toEqual({ ok: true })
    await requestAt(laptop)
    expect(passedIn(laptop.folder, beaLaptop).map(([, to]) => to)).toEqual([beaDesktop.key])
    carryFolder(laptop, desktop)
    expect(await requestAt(desktop)).toMatchObject({ title: 'Trip plan', from: { person: ana.key, blocked: false } })
  }, 60_000)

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

  it('makes the looks at the folder that wait for its key cost no opening, no write and no request while nothing changed', async () => {
    const [a, laptop] = [startAna(), startLaptop()]
    await shareWithBea(a)
    await requestAt(laptop)
    const desktop = startDesktop()
    await readInbox(desktop)
    await until('the desktop wrote its note, and its wait at the instance ended', () => existsSync(noteFile(desktop.folder, beaDesktop)))
    await readInbox(desktop)
    const spies = (['openInvitation', 'passKeys', 'inboxNote', 'inboxRead'] as const).map((call) => vi.spyOn(desktop.actor, call))
    const [asked, written] = [instance.asked.length, fileId(desktop.folder, beaDesktop)]
    // Three looks and more, at 0.3 s each.
    await new Promise((done) => setTimeout(done, 1200))
    expect(spies.map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0, 0])
    expect([instance.asked.length, fileId(desktop.folder, beaDesktop)]).toEqual([asked, written])
    // A look finds the key once the folder brings it, and still asks the instance nothing.
    carryFolder(laptop, desktop)
    await until('the request shows', async () => (await requestsOf(desktop)).length === 1, 3000)
    expect(spies.map((spy) => spy.mock.calls.length)).toEqual([1, 0, 0, 0])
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

  it('learns the instance from another computer’s note, and shows what waits there', async () => {
    const [a, laptop] = [startAna(), laptopElsewhere()]
    await shareWithBea(a, `@bea@${ELSEWHERE}`)
    await requestAt(laptop)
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
    await until('the laptop wrote its note', () => existsSync(noteFile(laptop.folder, beaLaptop)))
    const desktop = newDesktop()
    carryFolder(laptop, desktop)
    await until('the desktop read the inbox', () => existsSync(noteFile(desktop.folder, beaDesktop)))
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
