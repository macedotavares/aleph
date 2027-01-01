// A node someone else shared, renamed by them, and a computer of the person's that stops before their links follow
// (#2427). Since #2421 the projection waits for the rename's typing to rest before the person's own labels follow it,
// and a crash inside that wait left them at the name from before it, where they then read as labels of the person's
// own. The wait is kept in the index with the row's text (`labels_waiting`), and the next start settles it; so is the
// wait of a rename Ana types herself.
//
// Two sessions over two copies of one folder with a sync service between them, as two computers of one person are,
// each with its own app data and its own sharing service, one relay over a real socket. Ana is the person the node is
// shared with, on a desktop that writes the files and a laptop beside it. Bea shares her trip plan with Ana's handle.
// A crash is the desktop's folder and app data as they stood at one moment, copied aside and started again, as
// `shared-unplaced.test.ts` stops a computer.
//
// Every name and every row is invented.

import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop } from '../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../relay/src/test-support/relay.js'
import type { FolderSync } from '../../test-support/folder-sync.js'
import { GIT } from '../../test-support/session-waits.js'
import { acceptOn, ctxOf, requestOn, startComputer, twoSynced, until, type Computer, type Computers } from '../../test-support/shared-computers.js'
import { BucketStore, DOCUMENT_DB } from './document/store.js'
import { documentState } from './document/test-support.js'
import { asWindow } from './ipc/graph-changed.js'
import { updateBlock } from './services/block-edits.js'
import { keepTrail } from './services/trail-keep.js'
import { LABELS_REST_MS } from './sharing/projection.js'
import type { Wait } from './sharing/relay-client.js'
import { testInstance, type TestInstance } from './sharing/test-instance.js'
import { EMPTY_WORKSPACE, NOTES, TRIP, TRIP_WORKSPACE, heading, member, removeRoots, testActor, type Member } from './sharing/test-support.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

/** A row of Ana's own, which names the node by a label of hers. */
const LIST = '019b5a10-0000-7000-8000-00000000c101'
const link = (label: string): string => `[[id:${TRIP}][${label}]]`
const WORKSPACE = EMPTY_WORKSPACE + heading(3, 'Notes', NOTES) + heading(3, 'Harbour list', LIST)
/** The node's title once Bea renames it. */
const RENAMED = 'Trip plan, May'
const OWN = 'Notes for the trip'
/** Ana's row that links to the node by its title, before the rename and after it. */
const TITLED_ROW = `${OWN} ${link('Trip plan')}`
const RENAMED_ROW = `${OWN} ${link(RENAMED)}`
/** A label of Ana's own, equal to neither name. */
const HERS = `Harbour list ${link('our week away')}`

let root: string
let relay: TestRelay
let instance: TestInstance
let sync: FolderSync | null = null
const computers: Computer[] = []
const listeners: Array<() => void> = []
const others: Member[] = []
const roots: string[] = []

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'aleph-rename-crash-'))
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Nunes' },
  ])
})

afterEach(async () => {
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

/** The services' quick timer, a fiftieth of each wait, with the rest a shared row's labels wait for left whole: the crash lands inside it. */
const restWhole: Wait = (ms, then) => {
  const handle = setTimeout(then, ms === LABELS_REST_MS ? ms : Math.ceil(ms / 50))
  return () => {
    clearTimeout(handle)
  }
}

/** A wait a tenth as long as the one asked for, for Bea's computer. */
const patient: Wait = (ms, then) => {
  const handle = setTimeout(then, Math.ceil(ms / 10))
  return () => {
    clearTimeout(handle)
  }
}

const all = (): Computers => ({
  root,
  relay: relay.address,
  person: ana,
  name: 'Ana Lima',
  made: computers,
  listeners,
  git: GIT,
  instance: instance.fetch,
  wait: restWhole,
})

const text = (one: Computer, id: string) => ctxOf(one).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const trailFrom = (one: Computer, trail: string) =>
  ctxOf(one).db.prepare('SELECT from_label FROM block_trails WHERE block_id = ?').pluck().get(trail) as string | undefined
const typeOn = (one: Computer, id: string, words: string) => asWindow(1, () => updateBlock(ctxOf(one), id, words, null))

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

/** The workspace's document of `one` as its store holds it, read from a copy of the store, as text. */
function documentOf(one: Computer): string {
  const copy = mkdtempSync(join(tmpdir(), 'aleph-rename-crash-doc-'))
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

/** Bea shares her trip plan with Ana's handle, asked again while the relay is slow to answer. */
async function shareWithAna(b: Member): Promise<void> {
  expect(await b.service.network({ do: 'find', typed: '@ana' })).toMatchObject({ ok: true })
  const share = () => b.service.network({ do: 'share', node: TRIP, person: ana.key, role: 'edit' })
  let answer = await share()
  for (let tries = 0; tries < 20 && !answer.ok && answer.reason === 'unreachable'; tries++) answer = await share()
  expect(answer).toEqual({ ok: true, node: TRIP })
}

/** Ana's two computers over two copies of her folder, the desktop the one that writes the files. */
async function anasComputers(): Promise<{ desktop: Computer; laptop: Computer; dirs: readonly [string, string]; folderSync: FolderSync }> {
  const made = await twoSynced(all(), WORKSPACE, [
    [anaDesktop, { devices: () => [anaLaptop.key] }],
    [anaLaptop, { devices: () => [anaDesktop.key] }],
  ])
  const { desktop, laptop, dirs } = made
  sync = made.sync
  // Ana types on the desktop, which makes it the computer that writes the files.
  typeOn(desktop, NOTES, OWN)
  await until('the desktop writes the files', () => desktop.session.writesFiles() && !laptop.session.writesFiles())
  await until('the laptop holds what the desktop typed', () => text(laptop, NOTES) === OWN)
  return { desktop, laptop, dirs, folderSync: made.sync }
}

/**
 * The desktop crashes now: what its folder and app data hold is what it starts on next. The sync service stops at the
 * same moment, and the process ends with nothing it does from here reaching the disk, whose folder and app data are put
 * back as they stood. What starts the desktop again, the sync service running once more.
 */
async function crash(desktop: Computer, folderSync: FolderSync): Promise<() => Promise<Computer>> {
  folderSync.up = false
  const at = { folder: join(root, 'crash', 'folder'), app: join(root, 'crash', 'app') }
  cpSync(desktop.dir, at.folder, { recursive: true })
  cpSync(desktop.app, at.app, { recursive: true })
  computers.splice(computers.indexOf(desktop), 1)
  await desktop.service.stop()
  desktop.session.close()
  for (const [path, from] of [
    [desktop.dir, at.folder],
    [desktop.app, at.app],
  ] as const) {
    rmSync(path, { recursive: true, force: true })
    cpSync(from, path, { recursive: true })
  }
  return () => {
    folderSync.up = true
    return startComputer(all(), 'desktop', desktop.dir, anaDesktop, {}, desktop.actor)
  }
}

/** The desktop and the laptop settled, the rest of a shared row's labels past, and the desktop's files written. */
async function settleBoth(desktop: Computer, laptop: Computer): Promise<void> {
  for (const one of [desktop, laptop]) await one.service.settle()
  await new Promise((done) => setTimeout(done, LABELS_REST_MS + 500))
  desktop.session.flush()
  for (const one of [desktop, laptop]) await one.service.settle()
}

const homeHolds = (dir: string, words: string): boolean => existsSync(join(dir, 'home.org')) && readFileSync(join(dir, 'home.org'), 'utf8').includes(words)

describe('a rename Ana types herself, and her computer crashes before its end (#2427)', () => {
  it('relabels her links as the next open starts, once, on both of her computers', async () => {
    const { desktop, laptop, dirs, folderSync } = await anasComputers()
    const list = (label: string) => `[[id:${LIST}][${label}]]`
    typeOn(desktop, NOTES, `${OWN} ${list('Harbour list')}`)
    await until('the laptop holds her link', () => text(laptop, NOTES) === `${OWN} ${list('Harbour list')}`)
    const laptopWrites = writesOf(laptop, NOTES)

    // Ana renames her list as she types, a typing save a pause, and the desktop crashes before the edit's end.
    for (const typed of ['Harbour list, N', 'Harbour list, North']) asWindow(1, () => updateBlock(ctxOf(desktop), LIST, typed, null, { labels: 'later' }))
    expect(text(desktop, NOTES)).toBe(`${OWN} ${list('Harbour list')}`)
    const start = await crash(desktop, folderSync)

    const again = await start()
    const row = `${OWN} ${list('Harbour list, North')}`
    await until('the desktop relabelled her link', () => text(again, NOTES) === row)
    await until('the laptop holds her link by the new name', () => text(laptop, NOTES) === row)
    await until('the desktop wrote her row', () => homeHolds(dirs[0], list('Harbour list, North')))
    await settleBoth(again, laptop)
    for (const one of [again, laptop]) expect(text(one, NOTES)).toBe(row)
    expect(laptopWrites()).toEqual([row])
    for (const one of [again, laptop]) {
      const held = documentOf(one)
      expect(held).toContain(`${OWN} [[id:${LIST}]]`)
      expect(held).not.toContain(`${OWN} [[id:${LIST}][`)
    }
    for (const one of [again, laptop]) expect(one.notes).toEqual([])
  }, 180_000)
})

describe('a node someone else shared, renamed by them, and a computer of the person’s that stops before their links follow (#2427)', () => {
  it('relabels the person’s links at the next open, once, on both of their computers, and leaves a label of theirs alone', async () => {
    const { desktop, laptop, dirs, folderSync } = await anasComputers()
    const b = member({
      actor: testActor(bea, beaLaptop, 'Bea Nunes'),
      relay: relay.address,
      text: TRIP_WORKSPACE,
      clock: Date.now,
      roots,
      wait: patient,
      instance,
    })
    others.push(b)
    await shareWithAna(b)
    await requestOn(laptop)
    // An accept gives up when the relay takes too long to answer, which a busy machine can make it do, so it is asked again.
    const request = await requestOn(desktop)
    let accepted = await acceptOn(desktop, request)
    for (let tries = 0; tries < 20 && !accepted.ok && accepted.reason === 'unreachable'; tries++) accepted = await acceptOn(desktop, request)
    expect(accepted).toEqual({ ok: true, node: TRIP })
    await until('the laptop holds the node too', () => text(laptop, TRIP) === 'Trip plan')
    typeOn(desktop, NOTES, TITLED_ROW)
    typeOn(desktop, LIST, HERS)
    await until('the laptop holds her links', () => text(laptop, NOTES) === TITLED_ROW && text(laptop, LIST) === HERS)
    // Ana keeps a trail from the node to her list, whose start reads the node's title.
    const { trailId } = asWindow(1, () =>
      keepTrail(ctxOf(desktop), { from: TRIP, to: LIST, path: { stops: [TRIP, LIST], hops: [{ kind: 'link', reason: 'mentioned in' }] } }),
    )
    await until('the laptop holds her trail', () => trailFrom(laptop, trailId) === 'Trip plan')
    expect(trailFrom(desktop, trailId)).toBe('Trip plan')
    const laptopWrites = writesOf(laptop, NOTES)

    // Bea types ", May", and the desktop's projection writes the new name: her links wait for the typing to rest.
    b.window(TRIP).type(TRIP, 'Trip plan'.length, ', May')
    await until('the desktop holds the new name', () => text(desktop, TRIP) === RENAMED, 1500)
    expect(text(desktop, NOTES)).toBe(TITLED_ROW)
    // The desktop crashes here, before the rest.
    const start = await crash(desktop, folderSync)
    // Meanwhile the laptop's labels follow once the typing rests, as they always have.
    await until('the laptop relabelled her link', () => text(laptop, NOTES) === RENAMED_ROW)

    // Ana opens her workspace on the desktop again.
    const again = await start()
    await until('the desktop relabelled her link', () => text(again, NOTES) === RENAMED_ROW)
    await until('the desktop wrote her row', () => homeHolds(dirs[0], link(RENAMED)))
    await settleBoth(again, laptop)

    // Her mention and her trail read the new name on both computers, and her own label is as she wrote it.
    for (const one of [again, laptop]) {
      expect(text(one, NOTES)).toBe(RENAMED_ROW)
      expect(trailFrom(one, trailId)).toBe(RENAMED)
      expect(text(one, LIST)).toBe(HERS)
    }
    // The laptop wrote her row once: nothing from the desktop's start took it back to the old name.
    expect(laptopWrites()).toEqual([RENAMED_ROW])
    // The workspace's document holds her link as the link alone on both computers, and her own label as hers.
    for (const one of [again, laptop]) {
      const held = documentOf(one)
      expect(held).toContain(`${OWN} [[id:${TRIP}]]`)
      expect(held).not.toContain(`${OWN} [[id:${TRIP}][`)
      expect(held).toContain(HERS)
    }
    for (const one of [again, laptop]) expect(one.notes).toEqual([])
  }, 180_000)
})
