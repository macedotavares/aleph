// The trial of a node no file holds (docs/plans/network-1-people.md, section 5, approach A; docs/plans/network.md,
// rules 13, 14 and 17): a node someone shared with a person is in their index, so its page and its rows work, and
// in none of their files until they place it.
//
// Two sessions over two copies of one folder with a sync service between them, as two computers of one person are,
// each with its own app data and its own sharing service, one relay over a real socket, and History kept by the
// git Aleph ships. Ana is the person the node is shared with, on a desktop that writes the files and a laptop
// beside it. Bea shares her trip plan with Ana's handle.
//
// Every name and every row is invented.

import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { SHARED_BLOCK_ID, sharedFile } from '@aleph/org'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop } from '../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../relay/src/test-support/relay.js'
import type { FolderSync } from '../../test-support/folder-sync.js'
import { GIT } from '../../test-support/session-waits.js'
import { acceptOn, ctxOf, requestOn, startComputer, twoSynced, until, type Computer, type Computers } from '../../test-support/shared-computers.js'
import { BucketStore, DOCUMENT_DB } from './document/store.js'
import { documentState } from './document/test-support.js'
import { HISTORY_REPO } from './history/workspace-history.js'
import { asWindow } from './ipc/graph-changed.js'
import { renderFiles } from './org-sync/file-scope.js'
import { writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/block-edits.js'
import { settleLabels } from './services/labels.js'
import { searchBlocks } from './services/block-search.js'
import { liveAmong } from './services/library-filing.js'
import { pinBlock } from './services/favorites.js'
import { createPlacement, removePlacement } from './services/placement-edits.js'
import { positionAfterLast } from './services/positions.js'
import { unplacedNodes } from './services/shared-placed.js'
import { sharedCopyOf } from './db/shared-rows.js'
import { LABELS_REST_MS } from './sharing/projection.js'
import type { Wait } from './sharing/relay-client.js'
import { testInstance, type TestInstance } from './sharing/test-instance.js'
import { orgWriteStaging } from './workspace-folder.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  NOTES,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  heading,
  member,
  removeRoots,
  testActor,
  type Member,
} from './sharing/test-support.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

/** A node of Ana's own, which a row of the shared node comes to link to. */
const LIST = '019b5a10-0000-7000-8000-00000000c001'
const WORKSPACE = EMPTY_WORKSPACE + heading(3, 'Notes', NOTES) + heading(3, 'Harbour list', LIST)
/** Every text of the node Bea shares. */
const TEXTS = ['Trip plan', 'Book the ferry', 'Pack the maps', 'The harbour map']
/** The texts of the node that no file of Ana's may hold while it isn't placed: its rows, and its heading. Its title may stand in a line of hers (#2245). */
const OF_NODE = [...TEXTS.slice(1), `:ID: ${TRIP}`]
/** A line of Ana's that names the node by its title: her pin, or her link. */
const TITLED = `[[id:${TRIP}][Trip plan]]`
/** The node's title once Bea renames it, and Ana's link labelled by it. */
const RENAMED = 'Trip plan, May'
const RENAMED_LINK = `[[id:${TRIP}][${RENAMED}]]`
/** A text of Ana's own, which every store that is read for the node's texts has to show: a read that can't find it proves nothing. */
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
const manifest = (id: string) => join('.aleph', 'shared', `${id}.json`)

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

/**
 * Watches both copies of the folder for a text of the node or its heading, from now to the end of the test: what it found, by file.
 * A file is read again when its size or its time changed, so the watch costs the sessions little.
 */
function watchFolders(dirs: readonly string[]): Set<string> {
  const found = new Set<string>()
  const read = new Map<string, string>()
  watching = setInterval(() => {
    for (const dir of dirs) {
      if (existsSync(join(dir, sharedFile(TRIP))) || existsSync(join(dir, manifest(TRIP)))) found.add(`${dir}: a file named for the node`)
      for (const path of filesUnder(dir)) {
        const file = join(dir, path)
        try {
          const { size, mtimeMs } = statSync(file)
          if (read.get(file) === `${size} ${mtimeMs}`) continue
          read.set(file, `${size} ${mtimeMs}`)
          const bytes = readFileSync(file)
          for (const needle of [...TEXTS, `:ID: ${TRIP}`]) if (bytes.includes(needle)) found.add(`${path}: ${needle}`)
        } catch {
          // why: a file a save renamed away between the listing and the read holds nothing to find.
        }
      }
    }
  }, 20)
  return found
}

/**
 * Watches both copies of the folder for a moment that holds half a placed node, from now until the test stops it: the
 * node's file without its manifest, or the link line without both. What it found, by folder.
 */
function watchHalves(dirs: readonly string[]): Set<string> {
  const found = new Set<string>()
  watching = setInterval(() => {
    for (const dir of dirs) {
      const node = existsSync(join(dir, sharedFile(TRIP)))
      const kept = existsSync(join(dir, manifest(TRIP)))
      const linked = existsSync(join(dir, 'home.org')) && readFileSync(join(dir, 'home.org'), 'utf8').includes(`[[id:${TRIP}]`)
      if (node && !kept) found.add(`${dir}: the node’s file without its manifest`)
      if (linked && !(node && kept)) found.add(`${dir}: the link line without the node’s file and its manifest`)
    }
  }, 20)
  return found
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
 * Whether `one` holds the node with every row, as `texts`, in the index alone: under its home, in no place, in Network.
 * `places` are the parents it stands under, sorted: its home, and its pin where Ana pinned it, which is no place.
 */
function holdsUnplaced(one: Computer, texts: ReadonlyArray<string | undefined> = TEXTS, places: readonly string[] = [SHARED_BLOCK_ID]): boolean {
  const { db } = ctxOf(one)
  const held = [TRIP, FERRY, PACK, MAPS].map((id) => text(one, id))
  return JSON.stringify(held) === JSON.stringify(texts) && unplacedNodes(db).has(TRIP) && JSON.stringify(placesOf(one, TRIP)) === JSON.stringify(places)
}

/** The node's places with Ana's pin beside its home. */
const PINNED = [FAVORITES_BLOCK_ID, SHARED_BLOCK_ID].sort()

/** The file of `dir` at `path`, or an empty text where it holds none. */
const fileText = (dir: string, path: string): string => (existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : '')

/** Ana places the node under her Notes, as a clone into her outline does. */
const place = (one: Computer): string => asWindow(1, () => createPlacement(ctxOf(one), TRIP, NOTES, positionAfterLast(ctxOf(one).db, NOTES)).id)

/** Whether the files in `dir` hold the node whole: its own file with every row, the link line where it was placed, and its manifest. */
function folderHoldsNode(dir: string): boolean {
  const file = join(dir, sharedFile(TRIP))
  if (!existsSync(file) || !existsSync(join(dir, manifest(TRIP)))) return false
  const node = readFileSync(file, 'utf8')
  return TEXTS.every((words) => node.includes(words)) && readFileSync(join(dir, 'home.org'), 'utf8').includes(`[[id:${TRIP}]`)
}

/**
 * Bea's rename reached both of Ana's computers, and each relabelled Ana's link once: her row reads the new title on
 * both, in the desktop's file too, and still does once both have settled, whatever the workspace's document carried
 * between them.
 */
async function relabelledOnBoth(desktop: Computer, laptop: Computer, dir: string): Promise<void> {
  const row = `${OWN} ${RENAMED_LINK}`
  await until('both hold the new title', () => text(desktop, TRIP) === RENAMED && text(laptop, TRIP) === RENAMED)
  await until('both relabelled Ana’s link', () => text(desktop, NOTES) === row && text(laptop, NOTES) === row)
  await until('the desktop wrote her row', () => fileText(dir, 'home.org').includes(RENAMED_LINK))
  for (const one of [desktop, laptop]) await one.service.settle()
  await new Promise((done) => setTimeout(done, 1500))
  desktop.session.flush()
  for (const one of [desktop, laptop]) expect(text(one, NOTES)).toBe(row)
  // The workspace's document keeps her link as the link alone, a label that follows its node: the relabel on each
  // computer was no change between them, so neither wrote over the other.
  for (const one of [desktop, laptop]) {
    const held = documentOf(one)
    expect(held).toContain(`${OWN} [[id:${TRIP}]]`)
    expect(held).not.toContain(`[[id:${TRIP}][`)
  }
  expect(fileText(dir, 'home.org')).not.toContain(TITLED)
  expect(fileText(dir, 'home.org')).toContain(RENAMED_LINK)
}

describe('a node shared with someone, before they place it', () => {
  it('comes back from its document when the index is built again from the files, and was in no file at any time', async () => {
    const { desktop, laptop, dirs, b, seen } = await accepted()
    await until('the laptop holds the node too', () => holdsUnplaced(laptop))
    expect(holdsUnplaced(desktop)).toBe(true)
    // Ana pins it and links it from a row of hers. A pin is no place (#2245, answer 1), and both lines carry its title (answer 2).
    asWindow(1, () => pinBlock(ctxOf(desktop), TRIP))
    typeOn(desktop, NOTES, `${OWN} ${TITLED}`)
    await until('the laptop holds the pin and the link', () => holdsUnplaced(laptop, TEXTS, PINNED) && text(laptop, NOTES)?.includes(TRIP) === true)
    expect(holdsUnplaced(desktop, TEXTS, PINNED)).toBe(true)
    // The writer leaves it out, whole and by file, and the files that stand hold nothing of it but the title in Ana's two lines.
    desktop.session.flush()
    expect(renderFiles(ctxOf(desktop).db, [sharedFile(TRIP)])?.get(sharedFile(TRIP))).toBeNull()
    await until(
      'the desktop wrote the pin and the link',
      () => fileText(dirs[0], 'favorites.org').includes(TITLED) && fileText(dirs[0], 'home.org').includes(TITLED),
    )
    for (const dir of dirs) expect(filesHolding(dir, OF_NODE)).toEqual([])

    // Rebuild Index on the computer that writes the files, then on the one that doesn't.
    for (const one of [desktop, laptop]) {
      const status = one.session.getStatus()
      one.session.open(status, { rebuild: true })
      await until('the index is built again', () => one.session.getStatus().status === 'ready' && one.session.getCtx() !== null)
      await one.service.settle()
      await until(`the node is back on ${one === desktop ? 'the desktop' : 'the laptop'}`, () => holdsUnplaced(one, TEXTS, PINNED))
      expect((await one.service.nodes())[0]).toMatchObject({ node: TRIP, owner: bea.key, role: 'edit', opened: true })
    }
    // It is the live node still: what Bea types reaches both, and what Ana types reaches Bea.
    b.window(TRIP).type(FERRY, 0, 'Today: ')
    await until('both hold Bea’s words', () => text(desktop, FERRY) === 'Today: Book the ferry' && text(laptop, FERRY) === 'Today: Book the ferry')
    typeOn(desktop, PACK, 'Pack the maps and the compass')
    await until('Bea holds Ana’s words', () => b.text(PACK) === 'Pack the maps and the compass')
    desktop.session.flush()
    for (const dir of dirs) expect(filesHolding(dir, [...OF_NODE, 'compass', 'Today: '])).toEqual([])
    // The pin's line stays, and the node stays in no place.
    expect(fileText(dirs[0], 'favorites.org')).toContain(TITLED)
    for (const one of [desktop, laptop])
      expect(holdsUnplaced(one, [TEXTS[0], 'Today: Book the ferry', 'Pack the maps and the compass', TEXTS[3]], PINNED)).toBe(true)
    // At no moment did a file hold its heading or its rows. Its title may stand where Ana's pin and link name it (#2245, answer 2).
    expect([...seen].filter((hit) => !hit.endsWith(': Trip plan'))).toEqual([])
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)

  it('shows in Network on their other computer, and a place given on one reaches the other, with its file', async () => {
    const { desktop, laptop, dirs, seen } = await accepted()
    await until('the laptop holds the node too', () => holdsUnplaced(laptop))
    for (const one of [desktop, laptop]) {
      expect((await one.service.nodes())[0]).toMatchObject({ node: TRIP, title: 'Trip plan', owner: bea.key, role: 'edit', opened: true })
      expect((await one.service.state()).requests).toEqual([])
      // What the outline's lists ask leaves it out: search finds nothing of it.
      expect(liveAmong(ctxOf(one).db, [TRIP, FERRY])).toEqual(new Set())
      expect(searchBlocks(ctxOf(one), 'ferry').map(({ block }) => block.id)).toEqual([])
    }
    expect([...seen]).toEqual([])
    if (watching !== null) clearInterval(watching)

    // Ana places it on the laptop: the node's file, its manifest and the link line are written in one save, before any
    // settle of a sharing service, and reach the desktop's copy of the folder. Neither copy holds half the node at any moment.
    const halves = watchHalves(dirs)
    place(laptop)
    await until('the desktop holds the place', () => JSON.stringify(placesOf(desktop, TRIP)) === JSON.stringify([NOTES, SHARED_BLOCK_ID].sort()))
    // The laptop writes the files now, since Ana worked on it last.
    await until('the laptop writes the files', () => laptop.session.writesFiles())
    await until('the laptop’s files hold the node whole', () => folderHoldsNode(dirs[1]))
    await until('the desktop’s copy of the folder holds it too', () => folderHoldsNode(dirs[0]))
    if (watching !== null) clearInterval(watching)
    expect([...halves]).toEqual([])
    for (const one of [desktop, laptop]) {
      expect(unplacedNodes(ctxOf(one).db)).toEqual(new Set())
      expect(renderFiles(ctxOf(one).db, [sharedFile(TRIP)])?.get(sharedFile(TRIP))).toContain('Book the ferry')
      expect(liveAmong(ctxOf(one).db, [TRIP, FERRY])).toEqual(new Set([TRIP, FERRY]))
      expect(searchBlocks(ctxOf(one), 'ferry').map(({ block }) => block.id)).toEqual([FERRY])
      expect(one.notes).toEqual([])
    }

    // Its last place taken away, on the desktop: the node's file, its link line and its manifest go, and it stays in Network on both.
    const { db } = ctxOf(desktop)
    const placed = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, NOTES) as string
    asWindow(1, () => {
      removePlacement(ctxOf(desktop), placed)
    })
    await until('the laptop holds the node in no place again', () => holdsUnplaced(laptop))
    await until('the desktop writes the files', () => desktop.session.writesFiles())
    await until(
      'the node’s file is gone from the desktop’s files',
      () => !existsSync(join(dirs[0], sharedFile(TRIP))) && filesHolding(dirs[0], TEXTS).length === 0,
    )
    await desktop.service.settle()
    await until('its manifest is gone', () => !existsSync(join(dirs[0], manifest(TRIP))))
    await until(
      'nothing of the node is left in the laptop’s copy',
      () => !existsSync(join(dirs[1], sharedFile(TRIP))) && !existsSync(join(dirs[1], manifest(TRIP))) && filesHolding(dirs[1], TEXTS).length === 0,
    )
    expect(holdsUnplaced(desktop)).toBe(true)
    for (const one of [desktop, laptop]) expect((await one.service.nodes())[0]).toMatchObject({ node: TRIP, title: 'Trip plan' })

    // Ana links the node from a row of hers, and the laptop starts again on its copy of the folder with no app data, as a
    // computer new to the folder does. It learns whose the node is from the workspace's document, and no file gains its heading.
    typeOn(desktop, NOTES, `${OWN} ${TITLED}`)
    await until('the laptop’s copy holds Ana’s link', () => fileText(dirs[1], 'home.org').includes(TITLED))
    const ofNode = watchFolders(dirs)
    computers.splice(computers.indexOf(laptop), 1)
    await laptop.service.stop()
    laptop.session.close()
    rmSync(laptop.app, { recursive: true, force: true })
    const fresh = await startComputer(all(), 'laptop', dirs[1], anaLaptop, { devices: () => [anaDesktop.key] })
    await until('the new laptop learns whose the node is', () => sharedCopyOf(ctxOf(fresh).db, TRIP)?.owner === bea.key)
    await fresh.service.settle()
    desktop.session.flush()
    for (const dir of dirs) {
      expect(existsSync(join(dir, sharedFile(TRIP)))).toBe(false)
      expect(filesHolding(dir, OF_NODE)).toEqual([])
    }
    expect([...ofNode].filter((hit) => hit !== 'home.org: Trip plan')).toEqual([])
    expect(fresh.notes).toEqual([])
  }, 120_000)

  it('leaves no text in History, in `.aleph/` or in the workspace’s document', async () => {
    const { desktop, laptop, dirs, b, seen } = await accepted()
    await until('the laptop holds the node too', () => holdsUnplaced(laptop))
    // Both write in it, so there is something newer than what arrived to find.
    b.window(TRIP).type(FERRY, 0, 'Today: ')
    await until('both hold Bea’s words', () => text(desktop, FERRY) === 'Today: Book the ferry' && text(laptop, FERRY) === 'Today: Book the ferry')
    typeOn(laptop, PACK, 'Pack the maps and the compass')
    await until('the desktop holds what Ana typed on the laptop', () => text(desktop, PACK) === 'Pack the maps and the compass')
    // A row of Ana's own typed after it, so each store is written once more, and then the last save.
    typeOn(desktop, LIST, 'Harbour list, by the quay')
    await until('the laptop holds Ana’s own row', () => text(laptop, LIST) === 'Harbour list, by the quay')
    for (const one of [desktop, laptop]) one.session.flush()
    const history = present(ctxOf(desktop).history)
    history.commitPending()
    await history.settled()
    const needles = [...TEXTS, 'compass', 'Today: ']

    // The folder, `.aleph/` with it: the logs of both computers, the document's base, History's bundles, the phone's snapshot.
    await until('the desktop’s log reached the laptop’s copy', () => filesHolding(dirs[1], [OWN]).some((hit) => hit.startsWith('.aleph')))
    for (const dir of dirs) {
      expect(filesHolding(dir, needles)).toEqual([])
      // The same read finds Ana's own row in her file and in `.aleph/`, so it can see into both.
      const own = filesHolding(dir, [OWN])
      expect(own.some((hit) => hit.startsWith('home.org'))).toBe(true)
      expect(own.some((hit) => hit.startsWith('.aleph'))).toBe(true)
      expect(existsSync(join(dir, manifest(TRIP)))).toBe(false)
    }
    // History, on the computer that keeps it: every object of its repository.
    expect(historyHolds(desktop, [OWN])).toEqual([OWN])
    expect(historyHolds(desktop, needles)).toEqual([])
    // The workspace's document, on both: no record of a block of the node, no list that names one, and no text of it.
    for (const one of [desktop, laptop]) {
      const document = documentOf(one)
      expect(document).toContain(OWN)
      for (const needle of [...needles, FERRY, PACK, MAPS]) expect(document).not.toContain(needle)
      // The node is named once, by its room: the key, the relay's address and the time, which is how the other computer heard of it.
      expect(document.split(TRIP).length - 1).toBe(1)
      expect(document).toContain(present(one.service.peek(TRIP)).room)
    }
    expect([...seen]).toEqual([])
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)

  it('changes none of their files by a link out of it or a link to it, until it is placed', async () => {
    const { desktop, laptop, dirs, b, seen } = await accepted()
    await until('the laptop holds the node too', () => holdsUnplaced(laptop))
    desktop.session.flush()
    const before = new Map(
      filesUnder(dirs[0])
        .filter((path) => path.endsWith('.org'))
        .map((path) => [path, readFileSync(join(dirs[0], path), 'utf8')]),
    )

    // A row of the node links to a node of Ana's own.
    const linked = `Book the ferry [[id:${LIST}][Harbour list]]`
    typeOn(desktop, FERRY, linked)
    await until('the laptop holds the link', () => text(laptop, FERRY)?.includes(LIST) === true)
    desktop.session.flush()
    const orgFiles = (): Map<string, string> =>
      new Map(
        filesUnder(dirs[0])
          .filter((path) => path.endsWith('.org'))
          .map((path) => [path, readFileSync(join(dirs[0], path), 'utf8')]),
      )
    expect(orgFiles()).toEqual(before)
    // Ana's node is where it was: the link files it nowhere.
    expect(placesOf(desktop, LIST)).toEqual([HOME_BLOCK_ID])

    // A row of Ana's own links to the node: her row's line changes, and nothing else.
    typeOn(desktop, NOTES, `${OWN} ${TITLED}`)
    await until('the laptop holds Ana’s row', () => text(laptop, NOTES)?.includes(TRIP) === true)
    await until('the desktop wrote her row', () => readFileSync(join(dirs[0], 'home.org'), 'utf8').includes(`[[id:${TRIP}]`))
    desktop.session.flush()
    const after = orgFiles()
    expect([...after.keys()].sort()).toEqual([...before.keys()].sort())
    expect(new Map([...after].filter(([path]) => path !== 'home.org'))).toEqual(new Map([...before].filter(([path]) => path !== 'home.org')))
    // Her row's own line, apart from the time it was edited and the file's last line, which a save writes.
    const changed = present(after.get('home.org'))
      .split('\n')
      .filter((line) => !/^(# Written by Aleph|:UPDATED:)/u.test(line) && !present(before.get('home.org')).split('\n').includes(line))
    expect(changed).toHaveLength(1)
    // The link carries the node's title as its label (#2245, answer 2).
    expect(changed[0]).toContain(TITLED)
    for (const one of [desktop, laptop]) {
      expect(placesOf(one, TRIP)).toEqual([SHARED_BLOCK_ID])
      expect(placesOf(one, TRIP)).not.toContain(LIBRARY_BLOCK_ID)
    }
    expect(existsSync(join(dirs[0], sharedFile(TRIP)))).toBe(false)
    expect(filesHolding(dirs[0], TEXTS.slice(1))).toEqual([])

    // Bea renames the node: Ana's link takes the new title, on both of her computers and in her file (#2281).
    b.window(TRIP).type(TRIP, 'Trip plan'.length, ', May')
    await relabelledOnBoth(desktop, laptop, dirs[0])
    expect(fileText(dirs[0], 'home.org').split(`[[id:${TRIP}]`)).toHaveLength(2)
    expect(existsSync(join(dirs[0], sharedFile(TRIP)))).toBe(false)

    // An index built again from those files reads Ana's link as a link to a node the folder lacks. The node takes its place back.
    desktop.session.open(desktop.session.getStatus(), { rebuild: true })
    await until('the index is built again', () => desktop.session.getStatus().status === 'ready' && desktop.session.getCtx() !== null)
    await desktop.service.settle()
    await until('the node is back', () => holdsUnplaced(desktop, [RENAMED, linked, TEXTS[2], TEXTS[3]]))
    desktop.session.flush()
    expect(existsSync(join(dirs[0], sharedFile(TRIP)))).toBe(false)
    expect(filesHolding(dirs[0], TEXTS.slice(1))).toEqual([])
    // The title stands in Ana's link, in her file and in the phone's snapshot a save writes 10 s after it; no text of a row.
    expect([...seen].filter((hit) => !hit.endsWith(': Trip plan'))).toEqual([])

    // Placed, it is in her files, with the row that links out of it.
    place(desktop)
    await desktop.service.settle()
    await until('the desktop’s files hold the node whole', () => folderHoldsNode(dirs[0]))
    expect(readFileSync(join(dirs[0], sharedFile(TRIP)), 'utf8')).toContain(`[[id:${LIST}]`)
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)
})

describe('a node someone else shared, renamed by them (#2281)', () => {
  it('placed, relabels the person’s links to it on both of their computers and in their files', async () => {
    const { desktop, laptop, dirs, b } = await accepted()
    await until('the laptop holds the node too', () => holdsUnplaced(laptop))
    typeOn(desktop, NOTES, `${OWN} ${TITLED}`)
    place(desktop)
    await desktop.service.settle()
    await until('the desktop’s files hold the node whole', () => folderHoldsNode(dirs[0]))
    await until('the laptop holds the link and the place', () => text(laptop, NOTES) === `${OWN} ${TITLED}` && placesOf(laptop, TRIP).includes(NOTES))

    b.window(TRIP).type(TRIP, 'Trip plan'.length, ', May')
    await relabelledOnBoth(desktop, laptop, dirs[0])
    await until('the node’s file holds the new title', () => fileText(dirs[0], sharedFile(TRIP)).includes(`${RENAMED}\n`))
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)
})

/**
 * A mention of the node inside a row of it reads the node's name on each computer: the node's document holds it as
 * a pill, the node's id alone, which each member's Aleph labels from its own index (`@aleph/shared`'s
 * `shared-text.ts`). So however the rename arrives, every index relabels it, the files of whoever placed the node
 * follow, and the document takes no edit for it (#2420).
 */
describe('a mention inside a row of a shared node, when the node is renamed (#2420)', () => {
  const mentioning = `Pack the maps for ${TITLED}`
  const followed = `Pack the maps for ${RENAMED_LINK}`
  const aliases = (db: ReturnType<typeof ctxOf>['db']): string | null =>
    db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(TRIP) as string | null

  /** Bea's node names itself in one of its rows, and has the other name it is renamed to; a row of her own links to it. Ana links to it and places it. */
  async function mentioned(): Promise<Scene> {
    const top = heading(3, 'Trip plan', TRIP)
    const trip = TRIP_WORKSPACE.replace(top, top.replace(':END:', `:ALIASES: "${RENAMED}"\n:END:`))
      .replace(heading(4, 'Pack the maps', PACK), heading(4, mentioning, PACK))
      .replace(heading(3, 'Notes', NOTES), heading(3, `Notes ${TITLED}`, NOTES))
    const scene = await accepted(trip)
    const { desktop, laptop, dirs, b } = scene
    await until('the laptop holds the node too', () => text(laptop, MAPS) === TEXTS[3] && text(laptop, PACK) === mentioning)
    typeOn(desktop, NOTES, `${OWN} ${TITLED}`)
    place(desktop)
    await desktop.service.settle()
    await until('the desktop’s files hold the node whole', () => folderHoldsNode(dirs[0]))
    await until('the laptop holds Ana’s link and the place', () => text(laptop, NOTES) === `${OWN} ${TITLED}` && placesOf(laptop, TRIP).includes(NOTES))
    expect({ pack: b.text(PACK), names: aliases(b.db) }).toEqual({ pack: mentioning, names: JSON.stringify([RENAMED]) })
    for (const one of [desktop, laptop]) await one.service.settle()
    await b.service.settle()
    return scene
  }

  /** The mention reads the new name in Ana's two indexes and Bea's, in the node's file Ana's desktop writes, and in Bea's. */
  async function followsEverywhere({ desktop, laptop, dirs, b }: Scene): Promise<void> {
    await until('every index relabelled the mention', () => text(desktop, PACK) === followed && text(laptop, PACK) === followed && b.text(PACK) === followed)
    for (const one of [desktop, laptop]) await one.service.settle()
    await b.service.settle()
    desktop.session.flush()
    for (const one of [desktop, laptop]) expect(text(one, PACK)).toBe(followed)
    expect(b.text(PACK)).toBe(followed)
    await until('the desktop wrote the node’s file', () => fileText(dirs[0], sharedFile(TRIP)).includes(followed))
    expect(b.sharedFile(TRIP)).toContain(followed)
  }

  it('follows when the rename comes through another member’s document, which takes no edit for it', async () => {
    const scene = await mentioned()
    const { desktop, laptop, dirs, b } = scene
    const ours = [desktop, laptop].map((one) => aliases(ctxOf(one).db))
    const document = present(b.service.peek(TRIP)).document
    const before = document.counters()

    const window = b.window(TRIP)
    window.type(TRIP, 'Trip plan'.length, ', May')
    await relabelledOnBoth(desktop, laptop, dirs[0])
    // Bea's own row follows her rename, made in her window, as Ana's do.
    await until('Bea’s own link follows', () => b.text(NOTES) === `Notes ${RENAMED_LINK}`)
    await followsEverywhere(scene)
    // The node's other names are as they were, on every computer.
    expect([desktop, laptop].map((one) => aliases(ctxOf(one).db))).toEqual(ours)
    expect(aliases(b.db)).toBe(JSON.stringify([RENAMED]))
    // Bea's document gained her window's rename and nothing from the relabels.
    const after = document.counters()
    expect([...after].filter(([peer, counter]) => before.get(peer) !== counter).map(([peer]) => peer)).toEqual([window.doc.peerIdStr])
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)

  it('follows when the rename is made through the title editor on one computer, and the document takes only the rename', async () => {
    const scene = await mentioned()
    const { desktop, laptop, dirs, b } = scene
    const document = present(b.service.peek(TRIP)).document
    const at = document.point()

    // Ana renames the node on her desktop, as the node page's title editor does: a typing save, then the edit's end.
    asWindow(1, () => {
      updateBlock(ctxOf(desktop), TRIP, RENAMED, null, { labels: 'later' })
      settleLabels(ctxOf(desktop), TRIP)
    })
    await until('Bea holds the new title', () => b.text(TRIP) === RENAMED)
    await relabelledOnBoth(desktop, laptop, dirs[0])
    await followsEverywhere(scene)
    // The rename is the one row whose text the document changed.
    expect(document.changedSince(at)).toEqual([TRIP])
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)
})

/** The services' quick timer, a fiftieth of each wait, with the rest a shared row's labels wait for left whole: each of Bea's letters reaches Ana well within it. */
const restWhole: Wait = (ms, then) => {
  const handle = setTimeout(then, ms === LABELS_REST_MS ? ms : Math.ceil(ms / 50))
  return () => {
    clearTimeout(handle)
  }
}

/** Every text `id` takes on `one` from now, read when called: a temporary trigger of its index's connection records each write. */
function writesOf(one: Computer, id: string): () => string[] {
  const { db } = ctxOf(one)
  db.exec('CREATE TEMP TABLE IF NOT EXISTS row_writes (id TEXT, content TEXT)')
  db.exec(
    'CREATE TEMP TRIGGER IF NOT EXISTS row_writes_kept AFTER UPDATE OF content ON main.blocks WHEN NEW.content IS NOT OLD.content ' +
      'BEGIN INSERT INTO row_writes (id, content) VALUES (NEW.id, NEW.content); END',
  )
  return () => db.prepare('SELECT content FROM row_writes WHERE id = ? ORDER BY rowid').pluck().all(id) as string[]
}

describe('a node someone else shared, renamed by them as they type (#2421)', () => {
  it('relabels the person’s links once, when the typing rests, and leaves a label of theirs alone', async () => {
    const { desktop, laptop, dirs, b } = await accepted(TRIP_WORKSPACE, restWhole)
    await until('the laptop holds the node too', () => holdsUnplaced(laptop))
    typeOn(desktop, NOTES, `${OWN} ${TITLED}`)
    // A label of Ana's own, equal to one of the names Bea's typing passes through.
    const hers = `Harbour list [[id:${TRIP}][Trip plan, M]]`
    typeOn(desktop, LIST, hers)
    place(desktop)
    await desktop.service.settle()
    await until('the desktop’s files hold the node whole', () => folderHoldsNode(dirs[0]))
    await until(
      'the laptop holds her links and the place',
      () => text(laptop, NOTES) === `${OWN} ${TITLED}` && text(laptop, LIST) === hers && placesOf(laptop, TRIP).includes(NOTES),
    )
    const writes = [desktop, laptop].map((one) => writesOf(one, NOTES))

    // Bea types ", May" a letter at a time, each letter written on both of Ana's computers before the next: a pass
    // each. A row's text is kept without the space it ends on.
    const window = b.window(TRIP)
    let typed = 'Trip plan'
    for (const letter of ', May') {
      window.type(TRIP, typed.length, letter)
      typed += letter
      const held = typed.trimEnd()
      await until(`both hold “${held}”`, () => text(desktop, TRIP) === held && text(laptop, TRIP) === held)
    }
    const row = `${OWN} ${RENAMED_LINK}`
    await until('both relabelled Ana’s link', () => text(desktop, NOTES) === row && text(laptop, NOTES) === row)
    await until('the desktop wrote her row', () => fileText(dirs[0], 'home.org').includes(RENAMED_LINK))
    for (const one of [desktop, laptop]) await one.service.settle()
    desktop.session.flush()
    // Each computer wrote her row once, with the name the typing ended on, and kept her own label as she wrote it.
    for (const written of writes) expect(written()).toEqual([row])
    for (const one of [desktop, laptop]) expect(text(one, LIST)).toBe(hers)
    expect(fileText(dirs[0], 'home.org')).toContain(hers)
    // The workspace's document holds her link as the link alone on both computers: the relabel was no change between them.
    for (const one of [desktop, laptop]) {
      const held = documentOf(one)
      expect(held).toContain(`${OWN} [[id:${TRIP}]]`)
      expect(held).not.toContain(`${OWN} [[id:${TRIP}][`)
    }
    for (const one of [desktop, laptop]) expect(one.notes).toEqual([])
  }, 120_000)
})

describe('a node someone joined by its link', () => {
  it('lands in Network alone, in none of their files, until they place it', async () => {
    const dir = join(root, 'copy-a')
    mkdirSync(dir, { recursive: true })
    writeFolderText(dir, WORKSPACE)
    const desktop = await startComputer(all(), 'desktop', dir, anaDesktop)
    const seen = watchFolders([dir])
    typeOn(desktop, NOTES, OWN)
    await until('the desktop writes the files', () => desktop.session.writesFiles())
    // Bea shares her trip plan and sends Ana a link, which Ana joins by.
    const b = beaWithTrip()
    others.push(b)
    expect(await b.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => b.service.peek(TRIP)?.state.seeded === true)
    const invited = await b.service.invite(TRIP)
    if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
    expect(await desktop.service.join(invited.link)).toEqual({ ok: true })
    await until('the node lands under the Shared node alone', () => holdsUnplaced(desktop), 45_000)
    expect((await desktop.service.nodes())[0]).toMatchObject({ node: TRIP, owner: bea.key, role: 'edit', opened: true })
    expect(await desktop.service.joins()).toEqual([])
    // No file holds its heading, its rows or a line to it: not the day's file, not its own file, not its manifest.
    desktop.session.flush()
    await until('the desktop wrote Ana’s row', () => fileText(dir, 'home.org').includes(OWN))
    expect(existsSync(join(dir, sharedFile(TRIP)))).toBe(false)
    expect(existsSync(join(dir, manifest(TRIP)))).toBe(false)
    expect(filesHolding(dir, [...TEXTS, `:ID: ${TRIP}`, `[[id:${TRIP}]`])).toEqual([])
    expect([...seen]).toEqual([])
    if (watching !== null) clearInterval(watching)
    watching = null

    // Ana places it from Network: the files hold it whole.
    place(desktop)
    await desktop.service.settle()
    await until('the files hold the node whole', () => folderHoldsNode(dir))
    expect(unplacedNodes(ctxOf(desktop).db)).toEqual(new Set())
    expect(desktop.notes).toEqual([])
    expect(b.notes).toEqual([])
  }, 120_000)
})

/** What a stop leaves on the disk at one moment: the folder and the computer's app data, each copied whole. */
interface Stop {
  name: string
  folder: string
  app: string
}

describe('a computer stopped while a node shared with its person is accepted, placed or taken out', () => {
  /** The folder and the app data as they stand now, copied aside: what a start after a stop at this moment would find. */
  function stopHere(one: Computer, name: string): Stop {
    const at = { name, folder: join(root, 'stops', name, 'folder'), app: join(root, 'stops', name, 'app') }
    cpSync(one.dir, at.folder, { recursive: true })
    cpSync(one.app, at.app, { recursive: true })
    return at
  }

  /** The computer started again on what `stop` left, in the same folder and the same app data, once the one that runs has stopped. */
  async function startAfter(stop: Stop, change?: (folder: string, app: string) => void): Promise<Computer> {
    const actor = present(computers[0]).actor
    for (const one of computers.splice(0)) {
      await one.service.stop()
      one.session.close()
    }
    const [dir, app] = [join(root, 'folder'), join(root, 'app-desktop')]
    for (const path of [dir, app]) rmSync(path, { recursive: true, force: true })
    cpSync(stop.folder, dir, { recursive: true })
    cpSync(stop.app, app, { recursive: true })
    change?.(dir, app)
    return startComputer(all(), 'desktop', dir, anaDesktop, {}, actor)
  }

  const once = (one: Computer): boolean =>
    TEXTS.every((words) => ctxOf(one).db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get(words) === 1)
  /** The node waits for Ana's answer in her inbox: nothing of it on the computer, no row in the index, nothing in the folder. */
  const waits = (one: Computer): boolean => one.service.peek(TRIP) === null && text(one, TRIP) === undefined && nothingInFolder(one.dir)
  /** The node is in the index and in no place, and the folder holds nothing of it. */
  const unplaced = (one: Computer): boolean => holdsUnplaced(one) && once(one) && one.service.peek(TRIP)?.state.stage === 'open' && nothingInFolder(one.dir)
  /** The node is placed under Ana's Notes, and the folder holds it whole. */
  const placed = (one: Computer): boolean =>
    JSON.stringify(placesOf(one, TRIP)) === JSON.stringify([NOTES, SHARED_BLOCK_ID].sort()) &&
    once(one) &&
    unplacedNodes(ctxOf(one).db).size === 0 &&
    one.service.peek(TRIP)?.state.stage === 'open' &&
    folderHoldsNode(one.dir)
  const nothingInFolder = (dir: string): boolean =>
    !existsSync(join(dir, sharedFile(TRIP))) && !existsSync(join(dir, manifest(TRIP))) && filesHolding(dir, [...TEXTS, `[[id:${TRIP}]`]).length === 0

  /**
   * Starts on what `stop` left and waits for the computer to come to rest in one of `states`, by name. The save and the
   * service's settle run once more, and it is still there: the name of the state it rests in.
   */
  async function restsIn(stop: Stop, states: Record<string, (one: Computer) => boolean>, change?: (folder: string, app: string) => void): Promise<string> {
    const one = await startAfter(stop, change)
    const which = (): string[] => Object.keys(states).filter((name) => states[name]?.(one) === true)
    const settle = async (): Promise<void> => {
      await one.service.settle()
      one.session.flush()
      await one.service.settle()
    }
    await settle()
    await until(`the start after “${stop.name}” comes to rest`, () => which().length === 1)
    await settle()
    await new Promise((resolve) => setTimeout(resolve, 400))
    await settle()
    expect(one.notes).toEqual([])
    const [state, ...others] = which()
    expect(others).toEqual([])
    return present(state)
  }

  it('starts next in one of the two states, with no file that holds half a node', async () => {
    const dir = join(root, 'folder')
    mkdirSync(dir, { recursive: true })
    writeFolderText(dir, WORKSPACE)
    const desktop = await startComputer(all(), 'desktop', dir, anaDesktop)
    typeOn(desktop, NOTES, OWN)
    await until('the desktop writes the files', () => desktop.session.writesFiles())
    desktop.session.flush()
    const b = beaWithTrip()
    others.push(b)
    await shareWithAna(b)
    const request = await requestOn(desktop)
    const stops: Stop[] = []

    // Accepting: stopped before the write that makes the node's rows, after it, and once the answer is given.
    const held: Array<string | undefined> = []
    desktop.around.before = () => {
      if (stops.length > 0) return
      held.push(text(desktop, TRIP))
      stops.push(stopHere(desktop, 'accepting, before the rows are made'))
    }
    desktop.around.after = () => {
      if (stops.length !== 1 || ctxOf(desktop).db.inTransaction) return
      held.push(text(desktop, TRIP))
      stops.push(stopHere(desktop, 'accepting, the rows made'))
    }
    expect(await acceptOn(desktop, request)).toEqual({ ok: true, node: TRIP })
    delete desktop.around.before
    delete desktop.around.after
    // The two stops stand on either side of the write: no row of the node before it, its rows after it.
    expect(held).toEqual([undefined, 'Trip plan'])
    stops.push(stopHere(desktop, 'accepted, before a save'))
    await until('the node is in the index and in no place', () => unplaced(desktop))
    desktop.session.flush()
    const before = stopHere(desktop, 'accepted and saved')

    // Placing: stopped once the index holds the place and no file does, and between the two files the save writes.
    place(desktop)
    stops.push(stopHere(desktop, 'placing, before a save'))
    // The save lands the node's file, its manifest and the link line together, before the sharing service settles.
    desktop.session.flush()
    expect(folderHoldsNode(dir)).toBe(true)
    await desktop.service.settle()
    await until('the folder holds the node whole', () => placed(desktop))
    desktop.session.flush()
    const whole = stopHere(desktop, 'placed and saved')

    // Taking out: stopped once the index holds no place and the files still do, and between the two files the save writes.
    const { db } = ctxOf(desktop)
    const at = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, NOTES) as string
    asWindow(1, () => {
      removePlacement(ctxOf(desktop), at)
    })
    const taking = stopHere(desktop, 'taking out, before a save')
    // The save takes the node's file and its manifest away with the link line, before the sharing service settles.
    desktop.session.flush()
    for (const path of [sharedFile(TRIP), manifest(TRIP)]) expect(existsSync(join(dir, path))).toBe(false)
    expect(fileText(dir, 'home.org')).not.toContain(`[[id:${TRIP}]`)
    await desktop.service.settle()
    await until('the folder holds nothing of the node', () => unplaced(desktop))
    desktop.session.flush()
    const out = stopHere(desktop, 'taken out and saved')
    expect(desktop.notes).toEqual([])
    const staging = relative(desktop.app, orgWriteStaging(present(ctxOf(desktop).indexDir)))

    const copy = (from: Stop, path: string) => (folder: string) => {
      mkdirSync(join(folder, 'shared'), { recursive: true })
      cpSync(join(from.folder, path), join(folder, path))
    }
    /**
     * A save's landing cut short once its list of renames is written, as the landing orders it: `writes` take their
     * texts from the folder of `from`, `removes` follow, and the first `done` steps are made in the folder. Each step
     * not made has its text staged in the app data's `org-write/`, where the list names it.
     */
    const cutShort = (from: Stop, writes: readonly string[], removes: readonly string[], done: number) => (folder: string, app: string) => {
      const at = join(app, staging)
      mkdirSync(at, { recursive: true })
      const steps = [
        ...writes.map((path, n) => {
          const text = join(from.folder, path)
          const into = n < done ? join(folder, path) : join(at, `${n}.org`)
          mkdirSync(dirname(into), { recursive: true })
          cpSync(text, into)
          return { from: join(at, `${n}.org`), to: path }
        }),
        ...removes.map((path, n) => {
          if (writes.length + n < done) rmSync(join(folder, path))
          return { remove: path }
        }),
      ]
      writeFileSync(join(at, 'renames.json'), JSON.stringify({ dir: folder, steps }))
    }
    const placingWrites = [sharedFile(TRIP), manifest(TRIP), 'home.org']
    const outRemoves = [sharedFile(TRIP), manifest(TRIP)]
    const rested: Record<string, string> = {}
    // Accepting: the node waits for an answer, or it is accepted and in no place.
    for (const stop of stops.slice(0, 3)) rested[stop.name] = await restsIn(stop, { waits, unplaced })
    // Placing: it is in no place and in no file, or it is placed and whole in the files.
    const placing = present(stops[3])
    rested[placing.name] = await restsIn(placing, { unplaced, placed })
    rested['placing, the node’s file written and the link line not'] = await restsIn(placing, { unplaced, placed }, copy(whole, sharedFile(TRIP)))
    rested['placing, the link line written and the node’s file not'] = await restsIn(placing, { unplaced, placed }, copy(whole, 'home.org'))
    // Placing with its list of renames written: an open finishes it, nothing renamed yet or the node's file and manifest in.
    rested['placing, the list written and nothing renamed'] = await restsIn(placing, { unplaced, placed }, cutShort(whole, placingWrites, [], 0))
    rested['placing, the node’s file and manifest renamed and the link line not'] = await restsIn(
      placing,
      { unplaced, placed },
      cutShort(whole, placingWrites, [], 2),
    )
    // Taking out: the same two.
    rested[taking.name] = await restsIn(taking, { unplaced, placed })
    rested['taking out, the node’s file gone and the link line not'] = await restsIn(taking, { unplaced, placed }, (folder) => {
      rmSync(join(folder, sharedFile(TRIP)))
    })
    rested['taking out, the link line gone and the node’s file not'] = await restsIn(taking, { unplaced, placed }, copy(out, 'home.org'))
    // Taking out with its list of renames written: nothing done yet, or the link line gone and the node's file and manifest still there.
    rested['taking out, the list written and nothing done'] = await restsIn(taking, { unplaced, placed }, cutShort(out, ['home.org'], outRemoves, 0))
    rested['taking out, the link line gone by the list and the node’s file and manifest not'] = await restsIn(
      taking,
      { unplaced, placed },
      cutShort(out, ['home.org'], outRemoves, 1),
    )
    // And the stops at rest start as they stopped.
    rested[before.name] = await restsIn(before, { unplaced, placed })
    rested[whole.name] = await restsIn(whole, { unplaced, placed })
    rested[out.name] = await restsIn(out, { unplaced, placed })
    expect(rested).toEqual({
      'accepting, before the rows are made': 'unplaced',
      'accepting, the rows made': 'unplaced',
      'accepted, before a save': 'unplaced',
      'placing, before a save': 'placed',
      'placing, the node’s file written and the link line not': 'placed',
      'placing, the link line written and the node’s file not': 'placed',
      'placing, the list written and nothing renamed': 'placed',
      'placing, the node’s file and manifest renamed and the link line not': 'placed',
      'taking out, before a save': 'unplaced',
      'taking out, the node’s file gone and the link line not': 'unplaced',
      'taking out, the link line gone and the node’s file not': 'unplaced',
      'taking out, the list written and nothing done': 'unplaced',
      'taking out, the link line gone by the list and the node’s file and manifest not': 'unplaced',
      'accepted and saved': 'unplaced',
      'placed and saved': 'placed',
      'taken out and saved': 'unplaced',
    })
  }, 360_000)
})
