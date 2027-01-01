// A row of a node someone else shared goes to the Trash of a person with two computers who never placed the node
// (backlog #2287, docs/plans/trashed-shared-row.md): both Trashes hold it, no file of either folder holds its text, a
// Delete for good reaches the other computer, and an index built again from the files brings it back.
//
// Two sessions over two copies of one folder, as `shared-unplaced.test.ts` sets them up: Ana has a desktop that writes the
// files and a laptop beside it, and Bea shares her trip plan with her. Every name and every row is invented.

import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop } from '../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../relay/src/test-support/relay.js'
import type { FolderSync } from '../../test-support/folder-sync.js'
import { GIT } from '../../test-support/session-waits.js'
import { acceptOn, ctxOf, requestOn, twoSynced, until, type Computer, type Computers } from '../../test-support/shared-computers.js'
import { BucketStore, DOCUMENT_DB } from './document/store.js'
import { documentState } from './document/test-support.js'
import { HISTORY_REPO } from './history/workspace-history.js'
import { asWindow } from './ipc/graph-changed.js'
import { updateBlock } from './services/block-edits.js'
import { createPlacement, removePlacement } from './services/placement-edits.js'
import { positionAfterLast } from './services/positions.js'
import { restoreBlock, trashBlock } from './services/trash.js'
import { emptyTrash } from './services/trash-view.js'
import type { Wait } from './sharing/relay-client.js'
import { testInstance, type TestInstance } from './sharing/test-instance.js'
import { EMPTY_WORKSPACE, MAPS, NOTES, PACK, TRIP, TRIP_WORKSPACE, heading, member, removeRoots, testActor, type Member } from './sharing/test-support.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const WORKSPACE = EMPTY_WORKSPACE + heading(3, 'Notes', NOTES)
/** The texts of the row Bea deletes and of the row under it. */
const TEXTS = ['Pack the maps', 'The harbour map']
/** A text of Ana's own, which every store that is read for the row's texts has to show: a read that can't find it proves nothing. */
const OWN = 'Notes for the trip'

let root: string
let relay: TestRelay
/** The instance Ana and Bea hold handles on: Bea's invitation waits in Ana's inbox there. */
let instance: TestInstance
let sync: FolderSync | null = null
const computers: Computer[] = []
const listeners: Array<() => void> = []
const others: Member[] = []
const roots: string[] = []
let watching: ReturnType<typeof setInterval> | null = null

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'aleph-shared-unplaced-'))
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Nunes' },
  ])
})

afterEach(async () => {
  if (watching !== null) clearInterval(watching)
  watching = null
  sync?.stop()
  sync = null
  for (const stop of listeners.splice(0)) stop()
  for (const one of computers.splice(0)) {
    await one.service.stop()
    one.session.close()
  }
  for (const one of others.splice(0)) await one.close()
  await relay.close()
  removeRoots(roots)
  rmSync(root, { recursive: true, force: true })
})

const all = (): Computers => ({ root, relay: relay.address, person: ana, name: 'Ana Lima', made: computers, listeners, git: GIT, instance: instance.fetch })

/** Bea's computer, with her trip plan as `text` writes it. */
const beaWithTrip = (text = TRIP_WORKSPACE): Member =>
  member({ actor: testActor(bea, beaLaptop, 'Bea Nunes'), relay: relay.address, text, clock: Date.now, roots, wait: patient, instance })

const text = (one: Computer, id: string) => ctxOf(one).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

const typeOn = (one: Computer, id: string, words: string) => asWindow(1, () => updateBlock(ctxOf(one), id, words, null))
const placesOf = (one: Computer, id: string): string[] =>
  ctxOf(one).db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY 1').pluck().all(id) as string[]

/** Every file under `dir`, by its path from it. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
}

/** The files under `dir` whose bytes hold one of `needles`, each with the needle found. */
function filesHolding(dir: string, needles: readonly string[]): string[] {
  const found: string[] = []
  for (const path of filesUnder(dir)) {
    let bytes: Buffer
    try {
      bytes = readFileSync(join(dir, path))
    } catch {
      // why: a file a save renamed away between the listing and the read holds nothing to find.
      continue
    }
    for (const needle of needles) if (bytes.includes(needle)) found.push(`${path}: ${needle}`)
  }
  return found
}

/** Which of `needles` the History of `one` holds, in any object of its repository, reachable or not. */
function historyHolds(one: Computer, needles: readonly string[]): string[] {
  const repo = join(present(ctxOf(one).indexDir), HISTORY_REPO)
  const objects = spawnSync(GIT, ['--git-dir', repo, 'cat-file', '--batch-all-objects', '--batch'], { maxBuffer: 256 * 1024 * 1024 }).stdout
  return needles.filter((needle) => objects.includes(needle))
}

/** The workspace's document of `one` as its store holds it, read from a copy of the store, as text. */
function documentOf(one: Computer): string {
  const copy = mkdtempSync(join(tmpdir(), 'aleph-shared-unplaced-doc-'))
  roots.push(copy)
  const dir = present(ctxOf(one).indexDir)
  for (const name of readdirSync(dir)) if (name.startsWith(DOCUMENT_DB)) cpSync(join(dir, name), join(copy, name))
  const store = new BucketStore(join(copy, DOCUMENT_DB), 1n)
  try {
    return JSON.stringify(documentState(store))
  } finally {
    store.close()
  }
}

/** A wait a tenth as long as the one asked for: Bea's share waits 0.4 s for the relay, which two sessions at work beside it can take. */
const patient = (ms: number, then: () => void): (() => void) => {
  const handle = setTimeout(then, Math.ceil(ms / 10))
  return () => {
    clearTimeout(handle)
  }
}

/** Bea shares her trip plan with Ana's handle. A share gives up when the relay takes too long to answer, which a busy machine can make it do, so it is asked again. */
async function shareWithAna(b: Member): Promise<void> {
  expect(await b.service.network({ do: 'find', typed: '@ana' })).toMatchObject({ ok: true })
  const share = () => b.service.network({ do: 'share', node: TRIP, person: ana.key, role: 'edit' })
  let answer = await share()
  for (let tries = 0; tries < 20 && !answer.ok && answer.reason === 'unreachable'; tries++) answer = await share()
  expect(answer).toEqual({ ok: true, node: TRIP })
}

interface Scene {
  desktop: Computer
  laptop: Computer
  dirs: readonly [string, string]
  b: Member
  /** What a watch of both copies of the folder found of the node's texts, from before the node was shared. */
  seen: Set<string>
}

/** Ana's two computers, and Bea's trip plan, as `trip` writes it, shared with Ana's handle and accepted on the desktop: it stands in no place. */
async function accepted(trip = TRIP_WORKSPACE, wait?: Wait): Promise<Scene> {
  const made = await twoSynced(wait === undefined ? all() : { ...all(), wait }, WORKSPACE, [
    [anaDesktop, { devices: () => [anaLaptop.key] }],
    [anaLaptop, { devices: () => [anaDesktop.key] }],
  ])
  const { desktop, laptop, dirs } = made
  sync = made.sync
  const seen = watchFolders(dirs)
  // Ana types on the desktop, which makes it the computer that writes the files.
  typeOn(desktop, NOTES, OWN)
  await until('the desktop writes the files', () => desktop.session.writesFiles() && !laptop.session.writesFiles())
  await until('the laptop holds what the desktop typed', () => text(laptop, NOTES) === OWN)
  const b = beaWithTrip(trip)
  others.push(b)
  await shareWithAna(b)
  // Both of Ana's computers read the request from her inbox.
  await requestOn(laptop)
  expect(await acceptOn(desktop, await requestOn(desktop))).toEqual({ ok: true, node: TRIP })
  return { desktop, laptop, dirs, b, seen }
}

/**
 * Watches both copies of the folder for a text of the row Bea deletes, from now to the end of the test: what it found, by file.
 * A file is read again when its size or its time changed, so the watch costs the sessions little.
 */
function watchFolders(dirs: readonly string[]): Set<string> {
  const found = new Set<string>()
  const read = new Map<string, string>()
  watching = setInterval(() => {
    for (const dir of dirs) {
      for (const path of filesUnder(dir)) {
        const file = join(dir, path)
        try {
          const { size, mtimeMs } = statSync(file)
          if (read.get(file) === `${size} ${mtimeMs}`) continue
          read.set(file, `${size} ${mtimeMs}`)
          const bytes = readFileSync(file)
          for (const needle of TEXTS) if (bytes.includes(needle)) found.add(`${path}: ${needle}`)
        } catch {
          // why: a file a save renamed away between the listing and the read holds nothing to find.
        }
      }
    }
  }, 20)
  return found
}

const inTrash = (one: Computer, id: string): boolean => ctxOf(one).db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
/** Whether `one` holds the row Bea deleted in its Trash, with the row under it. */
const bothHeld = (one: Computer): boolean => inTrash(one, PACK) && text(one, PACK) === TEXTS[0] && text(one, MAPS) === TEXTS[1]
/** Whether `one` holds the row live under the node, once. */
const live = (one: Computer): boolean => !inTrash(one, PACK) && JSON.stringify(placesOf(one, PACK)) === JSON.stringify([TRIP]) && text(one, MAPS) === TEXTS[1]
const marks = (one: Computer): number => ctxOf(one).db.prepare('SELECT COUNT(*) FROM shared_taken_out').pluck().get() as number
const waiting = (one: Computer): number => ctxOf(one).db.prepare('SELECT COUNT(*) FROM shared_trash_waiting').pluck().get() as number
const fileText = (dir: string, path: string): string => (existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : '')

/** Bea deletes the row, and both of Ana's computers hold it in their Trash. */
async function deleted(scene: Scene): Promise<void> {
  const { desktop, laptop, b } = scene
  trashBlock(b.ctx, PACK)
  await until('both of Ana’s Trashes hold the row', () => bothHeld(desktop) && bothHeld(laptop))
}

/** Ana's two computers, with the node in no place and the row Bea deleted in both Trashes. */
async function deletedUnplaced(): Promise<Scene> {
  const scene = await accepted()
  await until('the laptop holds the node too', () => text(scene.laptop, MAPS) === TEXTS[1])
  await deleted(scene)
  return scene
}

/** Rebuild Index on `one`. */
async function rebuild(one: Computer): Promise<void> {
  one.session.open(one.session.getStatus(), { rebuild: true })
  await until('the index is built again', () => one.session.getStatus().status === 'ready' && one.session.getCtx() !== null)
  await one.service.settle()
}

describe('a row Bea deletes from a node Ana never placed', () => {
  it('is in the Trash of both her computers and in no file, no History and no record of the workspace’s document', async () => {
    const { desktop, laptop, dirs, seen } = await deletedUnplaced()
    typeOn(desktop, NOTES, `${OWN}, again`)
    await until('the laptop holds Ana’s words', () => text(laptop, NOTES) === `${OWN}, again`)
    for (const one of [desktop, laptop]) one.session.flush()
    const history = present(ctxOf(desktop).history)
    history.commitPending()
    await history.settled()
    for (const dir of dirs) {
      await until('the folder holds Ana’s words', () => filesHolding(dir, [OWN]).length > 0)
      expect(filesHolding(dir, TEXTS)).toEqual([])
    }
    expect(historyHolds(desktop, [OWN, ...TEXTS])).toEqual([OWN])
    for (const one of [desktop, laptop]) {
      const held = documentOf(one)
      expect(held).toContain(OWN)
      expect([...TEXTS, PACK, MAPS].filter((needle) => held.includes(needle))).toEqual([])
      expect(bothHeld(one)).toBe(true)
      expect(one.notes).toEqual([])
    }
    expect([...seen]).toEqual([])
  }, 120_000)

  it('is written in the trash file while she places the node, and never in the workspace’s document', async () => {
    const { desktop, laptop, dirs } = await deletedUnplaced()
    const trashFiles = (): string[] => dirs.map((dir) => fileText(dir, '.aleph/trash.org'))
    const placed = asWindow(1, () => createPlacement(ctxOf(desktop), TRIP, NOTES, positionAfterLast(ctxOf(desktop).db, NOTES)).id)
    await until('both trash files hold the row', () => trashFiles().every((file) => TEXTS.every((words) => file.includes(words))))
    for (const one of [desktop, laptop]) expect(TEXTS.filter((words) => documentOf(one).includes(words))).toEqual([])
    asWindow(1, () => {
      removePlacement(ctxOf(desktop), placed)
    })
    await until('neither trash file holds it', () => trashFiles().every((file) => TEXTS.every((words) => !file.includes(words))))
    await until('the laptop holds the node in no place', () => JSON.stringify(placesOf(laptop, TRIP)) === JSON.stringify([SHARED_BLOCK_ID]))
    for (const one of [desktop, laptop]) expect(bothHeld(one)).toBe(true)
  }, 120_000)

  it('goes from both Trashes when she empties one, and comes back with Bea’s restore', async () => {
    const scene = await deletedUnplaced()
    const { desktop, laptop, b } = scene
    asWindow(1, () => {
      emptyTrash(ctxOf(desktop))
    })
    await until('the laptop’s Trash lets it go', () => text(laptop, PACK) === undefined && text(laptop, MAPS) === undefined)
    expect(text(desktop, PACK)).toBeUndefined()
    restoreBlock(b.ctx, PACK)
    await until('both hold the row live', () => live(desktop) && live(laptop))
    await until('no mark is left', () => marks(desktop) === 0 && marks(laptop) === 0)
    await deleted(scene)
  }, 120_000)

  it('comes back after a Rebuild Index on each computer, from no file, and a restore there reaches Bea', async () => {
    const { desktop, laptop, dirs, b, seen } = await deletedUnplaced()
    for (const one of [desktop, laptop]) {
      await rebuild(one)
      await until('the Trash holds the row again', () => bothHeld(one))
      expect(placesOf(one, PACK)).toEqual([TRIP])
      expect(waiting(one)).toBe(0)
    }
    desktop.session.flush()
    for (const dir of dirs) expect(filesHolding(dir, TEXTS)).toEqual([])
    expect([...seen]).toEqual([])
    asWindow(1, () => restoreBlock(ctxOf(laptop), PACK))
    await until('Bea holds the row live', () => b.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(PACK) === undefined && b.text(MAPS) === TEXTS[1])
    await until('so does the desktop', () => live(desktop))
  }, 120_000)

  it('stands once, live, where Bea restores it while the index is built again', async () => {
    const { desktop, b } = await deletedUnplaced()
    desktop.offline()
    await rebuild(desktop)
    restoreBlock(b.ctx, PACK)
    desktop.online()
    await until('the desktop holds the row live', () => live(desktop))
    await desktop.service.settle()
    expect(live(desktop)).toBe(true)
    expect(waiting(desktop)).toBe(0)
    expect(desktop.notes).toEqual([])
  }, 120_000)
})
