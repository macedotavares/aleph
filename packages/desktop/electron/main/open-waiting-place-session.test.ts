// Two computers, and a restart between the two halves of an edit (backlog #2100, docs/plans/waiting-for-a-place.md).
// The first writes the files and makes a row; the sync brings the second the row's record without the list that
// places it. The second restarts before the rest comes: the row waits in its index, its log says nothing of it, and
// once the rest is in the row stands in its place on both. Each computer has its own copy of the folder and its own
// app data, with a stand-in sync between them. One computer and its open: `open-waiting-place.test.ts`. Last, one
// computer whose list of waiting rows names a row that has its place since, and edits made outside Aleph while it was
// closed: a rebuild at the launch keeps them. And a field's value whose node comes after the row that holds it, with
// the same restart between them (backlog #2128, docs/plans/value-waits-for-its-node.md). Then a value moved from one
// row's field to another's, its removal taken before its addition, with the same restart between (#2120).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import Sqlite from 'better-sqlite3'
import { DOCUMENT_BUCKETS, bucketOf, hostTimeZone, present } from '@aleph/shared'
import { asWindow } from './ipc/graph-changed.js'
import { readOrgFileState } from './org-file-state.js'
import { LOAD_STAMP } from './org-sync/load-version.js'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { addPropertyValue } from './services/block-properties.js'
import { movePlacement } from './services/placement-edits.js'
import { removeValue } from './services/value-removal.js'
import { DocumentFolder } from './document/folder.js'
import { BucketStore, DOCUMENT_DB } from './document/store.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { FolderSync } from '../../test-support/folder-sync.js'
import { sleep, waitUntil, watchArmed } from '../../test-support/session-waits.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const ERRANDS = 'aa000000-0000-4000-a000-000000000001'
const LATER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Errands
${drawer(ERRANDS)}*** Later
${drawer(LATER)}`
const PROPS = '00000000-0000-0000-0000-000000000005'
const DIRECTOR = 'aa000000-0000-4000-a000-000000000005'
const WITH_FIELD = `${ORG}** Properties
${drawer(PROPS)}*** director
:PROPERTIES:
:ID: ${DIRECTOR}
:CREATED: [2026-10-05 Mon 09:00]
:TYPE: free
:END:
`
const ROW = 'Buy oat milk'
const UNDER = 'The carton with the blue cap'

let root: string
let dirs: readonly [string, string]
let sync: FolderSync
const open: WorkspaceSession[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-open-waiting-place-'))
  dirs = [join(root, 'copy-a'), join(root, 'copy-b')]
  for (const d of dirs) mkdirSync(d, { recursive: true })
  writeFolderText(dirs[0], ORG)
  sync = new FolderSync(dirs, 0, root)
  sync.step()
})

afterEach(() => {
  sync.stop()
  for (const s of open.splice(0)) s.close()
  rmSync(root, { recursive: true, force: true })
})

/** A computer: a session with app data of its own, over its copy of the folder. */
async function computer(name: 'a' | 'b'): Promise<WorkspaceSession> {
  const dir = dirs[name === 'a' ? 0 : 1]
  const s = createWorkspaceSession(join(root, `app-${name}`), 'build-1')
  s.open({ path: join(dir, 'home.org'), dir, status: 'ready' })
  open.push(s)
  await watchArmed(dir)
  return s
}

const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
const count = (s: WorkspaceSession, content: string) => ctxOf(s).db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get(content) as number
const parents = (s: WorkspaceSession, content: string) =>
  ctxOf(s).db.prepare('SELECT p.parent_id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE b.content = ?').pluck().all(content) as string[]
/** The node `holder`'s field names, or null when the index holds none. */
const valueOf = (s: WorkspaceSession, holder: string) =>
  (ctxOf(s)
    .db.prepare('SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?')
    .pluck()
    .get(holder) as string | undefined) ?? null
const valueIdOn = (s: WorkspaceSession, holder: string) =>
  ctxOf(s)
    .db.prepare('SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?')
    .pluck()
    .get(holder) as string
const holdsBlock = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const placesOf = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id) as string[]
const until = (check: () => boolean, ms = 20000) => waitUntil(check, ms, 50)
/** The bytes of every log `device` has written, as copy `side` of the folder holds them. */
const logBytes = (side: 0 | 1, device: string) => new DocumentFolder(dirs[side], device).logs().reduce((sum, log) => sum + statSync(log.path).size, 0)

/** The first computer's newest log, as its own copy of the folder holds it. */
function newestLog(first: string): { path: string; seed: string | null; records: Array<[bucket: number, bytes: Uint8Array]> } {
  const folder = new DocumentFolder(dirs[0], first)
  const log = present(folder.logs().at(-1))
  return { path: relative(dirs[0], log.path), ...folder.readLog(log.path) }
}

/**
 * The sync brings the second computer the first's log without the records of `bucket` written since it heard
 * `heard` of them: half of an edit. Returns the bringing of the rest.
 */
function halfArrives(first: string, bucket: number, heard: number): () => void {
  const log = newestLog(first)
  const staged = (name: string, records: typeof log.records): Buffer => {
    // A workspace folder holds `home.org`: no log is written into one that doesn't.
    mkdirSync(join(root, name), { recursive: true })
    writeFileSync(join(root, name, 'home.org'), '')
    const stage = new DocumentFolder(join(root, name), first)
    stage.append(records, Date.now(), hostTimeZone(), log.seed)
    return readFileSync(present(stage.logs().at(-1)).path)
  }
  const kept = log.records.filter(([b], i) => i < heard || b !== bucket)
  const back = log.records.filter(([b], i) => i >= heard && b === bucket)
  expect(back.length).toBeGreaterThan(0)
  sync.arrive(1, log.path, staged('half', kept))
  return () => {
    sync.arrive(1, log.path, staged('whole', [...kept, ...back]))
  }
}

describe('a row taken from another computer without its place, and a restart before the rest', () => {
  for (const kind of ['a new row', 'a row moved with a row under it'] as const) {
    it(`${kind} waits through the restart, and stands in its place once the rest is in`, async () => {
      const a = await computer('a')
      const first = present(readdirSync(join(dirs[0], '.aleph', 'devices'))[0])
      sync.step()
      sync.start()
      const b = await computer('b')
      asWindow(1, () => updateBlock(ctxOf(a), ERRANDS, 'Errands for the week', null))
      await until(() => a.writesFiles() && !b.writesFiles())
      await until(() => count(b, 'Errands for the week') === 1)
      const second = present(readdirSync(join(dirs[1], '.aleph', 'devices')).find((d) => d !== first))
      // From here the first computer's log crosses by hand alone.
      const hold = () => {
        a.flush()
        sync.held = (path) => path.startsWith(`.aleph/devices/${first}/log/`)
        return newestLog(first).records.length
      }
      let heard: number
      let late: string
      if (kind === 'a new row') {
        heard = hold()
        late = ERRANDS
        // Its record lies in another bucket than the list that places it: the two travel apart.
        for (let i = 0, id = ''; i < 20 && (id === '' || bucketOf(id, DOCUMENT_BUCKETS) === bucketOf(late, DOCUMENT_BUCKETS)); i++) {
          id = asWindow(1, () => createBlock(ctxOf(a), ROW, null, ERRANDS, `a${String(i)}`)).block.id
        }
      } else {
        const row = asWindow(1, () => createBlock(ctxOf(a), ROW, null, ERRANDS, 'a1')).block.id
        asWindow(1, () => createBlock(ctxOf(a), UNDER, null, row, 'a1'))
        await until(() => parents(b, ROW).length === 1 && parents(b, UNDER).length === 1)
        heard = hold()
        late = LATER
        const placement = ctxOf(a).db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(row) as string
        asWindow(1, () => movePlacement(ctxOf(a), placement, LATER, 'a1'))
      }
      a.flush()
      const lateBucket = bucketOf(late, DOCUMENT_BUCKETS)
      await until(() =>
        newestLog(first)
          .records.slice(heard)
          .some(([bucket]) => bucket === lateBucket),
      )
      const theRest = halfArrives(first, lateBucket, heard)
      await until(() => count(b, ROW) === 1 && parents(b, ROW).length === 0)

      // The second computer restarts between the two halves.
      const said = logBytes(1, second)
      open.splice(open.indexOf(b), 1)
      b.close()
      const again = await computer('b')
      await sleep(3000)
      // A write after the restart asks for a save, as the window's own upkeep does in the app.
      ctxOf(again).requestOrgSync()
      await sleep(3000)
      expect(count(again, ROW)).toBe(1)
      expect(parents(again, UNDER)).toHaveLength(kind === 'a new row' ? 0 : 1)
      // Its log says nothing of the row: no removal leaves for the other computers.
      expect(logBytes(1, second)).toBe(said)
      expect(count(a, ROW)).toBe(1)

      theRest()
      await until(() => parents(again, ROW).length === 1)
      expect(parents(again, ROW)).toEqual([late])
      expect(parents(a, ROW)).toEqual([late])
      expect(again.writesFiles()).toBe(false)
    }, 120_000)
  }
})

const FERNS = 'aa000000-0000-4000-a000-000000000003'
const BOOKS = 'aa000000-0000-4000-a000-000000000004'

/** A key of the document store's meta in the index folder `dir`, read beside the session that holds the store; null before it is there. */
function storeMeta(dir: string, key: string): string | null {
  try {
    const db = new Sqlite(join(dir, DOCUMENT_DB), { readonly: true, fileMustExist: true })
    try {
      return (db.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined) ?? null
    } finally {
      db.close()
    }
  } catch {
    // why: the store is made as the session opens; until then the key isn't there.
    return null
  }
}

describe('a list of waiting rows that names a row with its place, and edits made outside Aleph while it was closed', () => {
  it('keeps both edits through a rebuild at the launch, in the index and in the file', async () => {
    writeFolderText(dirs[0], `${ORG}*** Water the ferns\n${drawer(FERNS)}*** Return the library books\n${drawer(BOOKS)}`)
    const home = join(dirs[0], 'home.org')
    const index = workspaceIndexDir(join(root, 'app-a'), dirs[0])
    const first = await computer('a')
    updateBlock(ctxOf(first), ERRANDS, 'Errands for the week', null)
    await until(() => readFileSync(home, 'utf8').includes('Errands for the week'))
    await until(() => storeMeta(index, 'seeded') === '1')
    open.splice(open.indexOf(first), 1)
    first.close()
    // The next launch builds the index again from the files, as after a change of the computer's time zone.
    const db = new Sqlite(join(index, 'index.db'))
    db.prepare("UPDATE org_file_state SET build = 'load:0'").run()
    db.close()
    // The list still names a row that stands under Home: one this computer filed itself, say.
    const store = new BucketStore(join(index, DOCUMENT_DB), 5n)
    store.setMeta('unplaced', JSON.stringify([ERRANDS]))
    store.close()
    // In Emacs, with Aleph closed: one row renamed, another deleted.
    const text = readFileSync(home, 'utf8')
    const at = text.lastIndexOf('\n', text.indexOf(' Return the library books')) + 1
    const end = text.indexOf(':END:\n', at) + ':END:\n'.length
    writeFileSync(home, (text.slice(0, at) + text.slice(end)).replace('Water the ferns', 'Water the ferns on Sunday'))
    expect(readFileSync(home, 'utf8')).toBe(
      text.replace(`* Return the library books\n${drawer(BOOKS)}`, '').replace('Water the ferns', 'Water the ferns on Sunday'),
    )

    const again = await computer('a')
    await until(() => readOrgFileState(ctxOf(again).db)?.loadVersion === LOAD_STAMP)
    await sleep(2500)
    // A write after the open: its save writes every row as the index holds it.
    updateBlock(ctxOf(again), LATER, 'Later this month', null)
    await until(() => readFileSync(home, 'utf8').includes('Later this month'))
    const content = (id: string) => ctxOf(again).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) ?? null
    expect([content(FERNS), content(BOOKS)]).toEqual(['Water the ferns on Sunday', null])
    const file = readFileSync(home, 'utf8')
    expect(file).toContain('Water the ferns on Sunday')
    expect(file).not.toContain('Return the library books')
  }, 60_000)
})

describe('a value whose block comes after its holder, and a restart before the rest', () => {
  it('waits through the restart, and stands in its field on both once its block is in', async () => {
    writeFolderText(dirs[0], WITH_FIELD)
    const a = await computer('a')
    const first = present(readdirSync(join(dirs[0], '.aleph', 'devices'))[0])
    sync.step()
    sync.start()
    const b = await computer('b')
    asWindow(1, () => updateBlock(ctxOf(a), ERRANDS, 'Errands for the week', null))
    await until(() => a.writesFiles() && !b.writesFiles())
    await until(() => count(b, 'Errands for the week') === 1)
    const second = present(readdirSync(join(dirs[1], '.aleph', 'devices')).find((d) => d !== first))
    // From here the first computer's log crosses by hand alone.
    a.flush()
    sync.held = (path) => path.startsWith(`.aleph/devices/${first}/log/`)
    const heard = newestLog(first).records.length

    // A value whose node lies in another bucket than its holder: the two travel apart.
    let holder = ''
    let node = ''
    for (const h of [ERRANDS, LATER]) {
      asWindow(1, () => addPropertyValue(ctxOf(a), { id: 'held', blockId: h, propertyId: DIRECTOR }, 'Ada Lind', null))
      holder = h
      node = present(valueOf(a, h))
      if (bucketOf(node, DOCUMENT_BUCKETS) !== bucketOf(h, DOCUMENT_BUCKETS)) break
    }
    // This edit travels in the holder's bucket: it tells that the holder's half has arrived.
    asWindow(1, () => updateBlock(ctxOf(a), holder, 'Watch a film on Sunday', null))
    a.flush()
    const lateBucket = bucketOf(node, DOCUMENT_BUCKETS)
    await until(() =>
      newestLog(first)
        .records.slice(heard)
        .some(([bucket]) => bucket === lateBucket),
    )
    const theRest = halfArrives(first, lateBucket, heard)
    await until(() => count(b, 'Watch a film on Sunday') === 1)
    expect(valueOf(b, holder)).toBeNull()

    // The second computer restarts between the two halves.
    const said = logBytes(1, second)
    open.splice(open.indexOf(b), 1)
    b.close()
    const again = await computer('b')
    await sleep(3000)
    // A write after the restart asks for a save, as the window's own upkeep does in the app.
    ctxOf(again).requestOrgSync()
    await sleep(3000)
    expect(valueOf(a, holder), 'the first computer’s field keeps it').toBe(node)
    // The second computer's log says nothing of the holder: the value leaves no computer.
    expect(logBytes(1, second), 'the second computer’s log').toBe(said)

    theRest()
    await until(() => valueOf(again, holder) === node)
    expect(valueOf(a, holder)).toBe(node)
    expect(again.writesFiles()).toBe(false)
  }, 120_000)
})

describe('a value moved from one row’s field to another’s, and a restart before the rest', () => {
  it('waits through the restart, and stands in the second field on both once the rest is in', async () => {
    writeFolderText(dirs[0], WITH_FIELD)
    const a = await computer('a')
    const first = present(readdirSync(join(dirs[0], '.aleph', 'devices'))[0])
    sync.step()
    sync.start()
    const b = await computer('b')
    asWindow(1, () => updateBlock(ctxOf(a), ERRANDS, 'Errands for the week', null))
    await until(() => a.writesFiles() && !b.writesFiles())
    await until(() => count(b, 'Errands for the week') === 1)
    const second = present(readdirSync(join(dirs[1], '.aleph', 'devices')).find((d) => d !== first))
    asWindow(1, () => addPropertyValue(ctxOf(a), { id: `field-${ERRANDS}`, blockId: ERRANDS, propertyId: DIRECTOR }, 'Ada Lind', null))
    const node = present(valueOf(a, ERRANDS))
    await until(() => valueOf(b, ERRANDS) === node)

    a.flush()
    sync.held = (path) => path.startsWith(`.aleph/devices/${first}/log/`)
    const heard = newestLog(first).records.length
    // The move as a person makes it: the node picked in the second row's field, then taken out of the first's.
    asWindow(1, () => addPropertyValue(ctxOf(a), { id: `field-${LATER}`, blockId: LATER, propertyId: DIRECTOR }, '', node))
    asWindow(1, () => removeValue(ctxOf(a), valueIdOn(a, ERRANDS), true))
    a.flush()
    const lateBucket = bucketOf(LATER, DOCUMENT_BUCKETS)
    const earlyBucket = bucketOf(ERRANDS, DOCUMENT_BUCKETS)
    await until(() => {
      const since = newestLog(first).records.slice(heard)
      return since.some(([bucket]) => bucket === lateBucket) && since.some(([bucket]) => bucket === earlyBucket)
    })
    const theRest = halfArrives(first, lateBucket, heard)
    await until(() => valueOf(b, ERRANDS) === null)
    expect([valueOf(b, LATER), holdsBlock(b, node), placesOf(b, node)]).toEqual([null, true, []])

    // The second computer restarts between the two halves.
    const said = logBytes(1, second)
    open.splice(open.indexOf(b), 1)
    b.close()
    const again = await computer('b')
    await sleep(3000)
    ctxOf(again).requestOrgSync()
    await sleep(3000)
    expect(holdsBlock(again, node)).toBe(true)
    // Its log says nothing of the node: no removal leaves for the other computer.
    expect(logBytes(1, second)).toBe(said)
    expect(holdsBlock(a, node)).toBe(true)

    theRest()
    await until(() => valueOf(again, LATER) === node)
    expect([valueOf(a, LATER), valueOf(a, ERRANDS), valueOf(again, ERRANDS)]).toEqual([node, null, null])
    expect([placesOf(a, node), placesOf(again, node)]).toEqual([[], []])
    expect(again.writesFiles()).toBe(false)
  }, 120_000)
})
