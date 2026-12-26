// The three options a phone gives the workspace's document (M6,
// docs/plans/m6-phone-peer.md, step 6): its kind, the identity its host
// keeps, and a first read that lands in parts. A computer gives none of them,
// and its document is what it was: the first case holds that, with every
// other test of the document, which give none either.
//
// A read in parts is held to a read in one go, table by table. Three things
// are read apart, since no two reads of one document give them alike: the ids
// a read draws at random (a place's, a typed field's, a value's line's, a
// year's and a month's it makes for a day), which are named by what they
// belong to; the Library's keys, which follow the order its pages were
// written in; and the order of two of its pages made in the same minute.

import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, bucketOf, hostTimeZone, present } from '@aleph/shared'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { deviceIdentity } from './device.js'
import { WorkspaceDocument, documentSeeded } from './document.js'
import type { DocumentOptions } from './document-options.js'
import { PACK_BUCKETS } from './folder.js'
import { differences, indexState, layoutOps, type State } from './test-support.js'
import { settled, withDevices, type Device } from '../../../test-support/devices.js'
import { listRowsApart } from '../../../test-support/list-rows.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { actAs, withSeededSources } from '../../../test-support/seeded-sources.js'
import { everyTable } from '../../../test-support/twin-writes.js'
import { seeded, walkOps } from '../../../test-support/writer-workspace.js'

// More walks, longer: `OPTIONS_SEEDS=5 OPTIONS_STEPS=600` runs five of 600 steps.
const SEEDS = Number(process.env['OPTIONS_SEEDS'] ?? 2)
const STEPS = Number(process.env['OPTIONS_STEPS'] ?? 150)

// Each case loads the workspace twice, seeds a document and opens up to six more over it: past the five seconds a test gets when the Mac is busy.
const LONG = 60_000

const PHONE = { id: '0f000000-0000-4000-8000-000000000001', name: 'A phone' }

/** An index and its document, opened by a test. */
interface Opened {
  db: Database
  doc: WorkspaceDocument
  dir: string
  /** Each call of `parts.progress`, in order. */
  progress: Array<[done: number, of: number]>
}

type Options = Partial<Pick<DocumentOptions, 'kind' | 'identity' | 'writes'>> & {
  /** The size of the parts a read lands in; absent, it lands in one. */
  size?: number
  /** The files its index is loaded from before its document opens; absent, the index is new. */
  files?: { text: string; trash: string }
  /** Leaves the document closed, for the test to open. */
  closed?: true
  /** Throws from `parts.progress` at its call of this number, as a read stopped there. */
  stopAt?: number
}

type Open = (name: string, how: Options) => Opened

/** A phone's options: its kind, its host's identity, and no files to write. */
const phone = (size?: number): Options => ({ kind: 'phone', identity: PHONE, writes: () => false, ...(size === undefined ? {} : { size }) })

/**
 * The walk's workspace on a computer that seeded its document and wrote its
 * base, with every random source seeded. `open` makes another device over
 * the same folder; all of them close after `fn`.
 */
async function withComputer(fn: (mac: Device, open: Open) => void | Promise<void>, seed = 7): Promise<void> {
  await withSeededSources(seed, () =>
    withDevices(
      async (mac) => {
        const folder = mac.doc.folder.folder
        const opened: Opened[] = []
        const open: Open = (name, how) => {
          const dir = join(folder, '..', name)
          actAs(name)
          const db = openDatabase(dir)
          const zone = hostTimeZone()
          if (how.files !== undefined) loadWorkspace(db, how.files.text, { zone, trash: how.files.trash })
          const progress: Opened['progress'] = []
          const parts = {
            size: how.size ?? 0,
            progress: (done: number, of: number): void => {
              progress.push([done, of])
              if (progress.length === how.stopAt) throw new Error('the read was stopped')
            },
          }
          const doc = new WorkspaceDocument(db, {
            dir,
            folder,
            zone,
            later: () => {},
            now: () => mac.clock.now,
            ...(how.writes === undefined ? {} : { writes: how.writes }),
            ...(how.kind === undefined ? {} : { kind: how.kind }),
            ...(how.identity === undefined ? {} : { identity: how.identity }),
            ...(how.size === undefined ? {} : { parts }),
          })
          const made = { db, doc, dir, progress }
          opened.push(made)
          if (how.closed !== true) doc.open()
          return made
        }
        try {
          await fn(mac, open)
        } finally {
          for (const o of opened) {
            o.doc.close()
            o.db.close()
          }
        }
      },
      [true, false],
    ),
  )
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

const blockIds = (db: Database): string[] => db.prepare('SELECT id FROM blocks').pluck().all() as string[]

/**
 * The name of each id `db`'s read drew at random, by what it belongs to: a
 * typed field's row, a value, a value's line, a block the read made (a year
 * or a month, by its text), and a place. `both` holds the blocks the two
 * indexes compared share, whose ids no read drew.
 */
function drawn(db: Database, both: ReadonlySet<string>): Map<string, string> {
  const ids = new Map<string, string>()
  const fields = db.prepare('SELECT id, block_id, key FROM block_properties WHERE property_id IS NULL').all() as Array<{
    id: string
    block_id: string
    key: string
  }>
  for (const f of fields) ids.set(f.id, `field(${f.block_id}/${f.key})`)
  const values = db.prepare('SELECT id, property_id, ref_block_id, position FROM block_property_values').all() as Array<{
    id: string
    property_id: string
    ref_block_id: string | null
    position: number
  }>
  for (const v of values) {
    const field = ids.get(v.property_id) ?? v.property_id
    ids.set(v.id, `value(${field}/${String(v.position)})`)
    if (v.ref_block_id !== null && !both.has(v.ref_block_id)) ids.set(v.ref_block_id, `line(${field}/${String(v.position)})`)
  }
  for (const b of db.prepare('SELECT id, content FROM blocks').all() as Array<{ id: string; content: string }>) {
    if (!both.has(b.id) && !ids.has(b.id)) ids.set(b.id, `made(${b.content})`)
  }
  const name = (id: string | null): string => (id === null ? '' : (ids.get(id) ?? id))
  const places = db.prepare('SELECT id, block_id, parent_id FROM placements').all() as Array<{ id: string; block_id: string; parent_id: string | null }>
  for (const p of places) ids.set(p.id, `place(${name(p.parent_id)}/${name(p.block_id)})`)
  return ids
}

/** `text` with each id a read drew named by what it belongs to. */
const named = (text: string, ids: ReadonlyMap<string, string>): string => text.replace(UUID, (id) => ids.get(id) ?? id)

/**
 * The three logs the index's triggers keep of its writes, for the jobs that
 * settle what is counted from them: a row for each place, tag or link made
 * or taken away, each parent whose days are to be counted again, each block
 * that became a place or stopped being one.
 */
const LOGS = ['count_changes', 'day_rows_pending', 'pin_changes']

/**
 * What the logs come to: each count's changes summed, a pair that undoes
 * itself gone, and each other row once. A read over an index that held rows
 * writes a block's places with its record and again once its lists are in,
 * which a read in one go does once.
 */
function logsNet(db: Database): string[] {
  const counts = db
    .prepare('SELECT kind, id, other, SUM(delta) AS delta, MAX(delta = 0) AS marked FROM count_changes GROUP BY kind, id, other')
    .all() as Array<{
    kind: string
    id: string
    other: string | null
    delta: number
    marked: number
  }>
  const out = counts.filter((c) => c.delta !== 0 || c.marked === 1).map((c) => `count ${c.kind} ${c.id} ${String(c.other)} ${String(c.delta)}`)
  for (const pin of db.prepare('SELECT DISTINCT block_id, place FROM pin_changes').all() as Array<{ block_id: string; place: number }>) {
    out.push(`pin ${pin.block_id} ${String(pin.place)}`)
  }
  return out.sort()
}

/** Every table of `db`, each row as text, its drawn ids named, and the Library's keys left to `libraryOrder`; `leaveOut` as `everyTable` takes it. */
function tables(db: Database, ids: ReadonlyMap<string, string>, leaveOut: readonly string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const [table, rows] of Object.entries(everyTable(db, leaveOut))) {
    out[table] = rows
      .map((row) => {
        if (table !== 'placements') return named(row, ids)
        const place = JSON.parse(row) as Record<string, unknown>
        if (place['parent_id'] === LIBRARY_BLOCK_ID) delete place['position']
        return named(JSON.stringify(place), ids)
      })
      .sort()
  }
  return out
}

/**
 * The Library's pages in its order, each with the time it was made. Pages
 * made at one time stand together and are sorted here: which of them a read
 * files first follows the order it wrote them in.
 */
function libraryOrder(db: Database, ids: ReadonlyMap<string, string>): string[] {
  const pages = db
    .prepare('SELECT p.block_id AS id, b.created_at AS created FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position')
    .all(LIBRARY_BLOCK_ID) as Array<{ id: string; created: number }>
  const out: string[] = []
  let from = 0
  for (let i = 1; i <= pages.length; i++) {
    if (i < pages.length && pages[i]?.created === pages[from]?.created) continue
    out.push(
      ...pages
        .slice(from, i)
        .map((p) => `${String(p.created)} ${named(p.id, ids)}`)
        .sort(),
    )
    from = i
  }
  return out
}

/** What a table holds in one index and not in the other, a few rows of each. */
function tablesApart(a: Record<string, string[]>, b: Record<string, string[]>): string[] {
  const out: string[] = []
  for (const table of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const mine = new Set(a[table] ?? [])
    const theirs = new Set(b[table] ?? [])
    const onlyMine = [...mine].filter((row) => !theirs.has(row))
    const onlyTheirs = [...theirs].filter((row) => !mine.has(row))
    if (onlyMine.length + onlyTheirs.length === 0 && (a[table]?.length ?? 0) === (b[table]?.length ?? 0)) continue
    out.push(`${table}: in parts only ${onlyMine.slice(0, 3).join(' ')} | whole only ${onlyTheirs.slice(0, 3).join(' ')}`)
  }
  return out
}

/**
 * How the index a read in parts left reads otherwise than the one a read
 * whole left, table by table; empty when alike. `logs`: 'alike' holds the
 * triggers' logs row for row, as a first read into a new index leaves them;
 * 'net' holds them to what they come to (`logsNet`), with each parent a
 * read whole left to count again left so by the read in parts.
 */
function indexApart(parts: Opened, whole: Opened, logs: 'alike' | 'net' = 'alike'): string[] {
  const inWhole = new Set(blockIds(whole.db))
  const both = new Set(blockIds(parts.db).filter((id) => inWhole.has(id)))
  const [p, w] = [drawn(parts.db, both), drawn(whole.db, both)]
  // In the document's form first, which says what differs in its words.
  const state = (o: Opened, ids: ReadonlyMap<string, string>): State => JSON.parse(named(JSON.stringify(indexState(o.db)), ids)) as State
  const leaveOut = logs === 'net' ? LOGS : []
  const out = [...differences(state(parts, p), state(whole, w)), ...tablesApart(tables(parts.db, p, leaveOut), tables(whole.db, w, leaveOut))]
  if (logs === 'net') {
    const [mine, theirs] = [logsNet(parts.db), logsNet(whole.db)]
    if (mine.join('\n') !== theirs.join('\n'))
      out.push(`the logs come to: ${mine.filter((l) => !theirs.includes(l)).join(', ')} != ${theirs.filter((l) => !mine.includes(l)).join(', ')}`)
    const pending = (db: Database): string[] => db.prepare('SELECT id FROM day_rows_pending').pluck().all() as string[]
    const again = new Set(pending(parts.db))
    const missed = pending(whole.db).filter((id) => !again.has(id))
    if (missed.length > 0) out.push(`days left to count again by the read whole alone: ${missed.join(', ')}`)
  }
  const [mine, theirs] = [libraryOrder(parts.db, p), libraryOrder(whole.db, w)]
  if (mine.join('\n') !== theirs.join('\n')) out.push(`the Library's order: ${mine.join(', ')} != ${theirs.join(', ')}`)
  const counts = listRowsApart(parts.db)
  if (counts !== '') out.push(counts)
  // What the two documents keep past the read: each block's projection, the lists that wait, and the files the index was read at.
  for (const id of both) {
    const [a, b] = [JSON.stringify(parts.doc.store.projection(id)), JSON.stringify(whole.doc.store.projection(id))]
    if (a !== b) out.push(`the projection of ${id}: ${a} != ${b}`)
  }
  for (const key of ['waiting', 'files']) {
    const [a, b] = [parts.doc.store.meta(key), whole.doc.store.meta(key)]
    if (a !== b) out.push(`the store's ${key}: ${String(a)} != ${String(b)}`)
  }
  return out
}

/** Where a read's progress went wrong; empty when it spoke after each part, never went back, and ended with all of it. */
function progressFaults(read: Opened): string[] {
  const { progress } = read
  const first = progress[0]
  if (first === undefined) return ['no part reported']
  const of = first[1]
  const out: string[] = of > 0 ? [] : ['it counted no names']
  let last = 0
  for (const [done, total] of progress) {
    if (total !== of) out.push(`of ${String(total)} after of ${String(of)}`)
    if (done < last) out.push(`${String(done)} after ${String(last)}`)
    last = done
  }
  if (last !== of) out.push(`ended at ${String(last)} of ${String(of)}`)
  return out
}

/** How a read in parts of each of `sizes` differs from `whole`, the same devices' read in one go; empty when none does. */
function partsApart(open: Open, whole: Opened, sizes: readonly number[], how: Options, logs: 'alike' | 'net' = 'alike'): string[] {
  const out: string[] = []
  for (const size of sizes) {
    const parts = open(`parts-${String(size)}`, { ...how, size })
    for (const line of [...indexApart(parts, whole, logs), ...progressFaults(parts)]) out.push(`${String(size)} a part: ${line}`)
  }
  return out
}

/** A random walk of `STEPS` writes on `mac`, picked from `start`, its log written every ten. */
async function walked(mac: Device, start: number): Promise<void> {
  const walk = walkOps(mac.ctx, seeded(start))
  const { at, pick } = walk
  const ops = [...walk.ops, ...layoutOps(mac.ctx, walk)]
  for (at.n = 0; at.n < STEPS; at.n++) {
    try {
      pick(ops)()
    } catch {
      // why: a refused operation changes nothing, and the walk goes on.
    }
    if (at.n % 10 !== 9) continue
    await new Promise((resolve) => setImmediate(resolve))
    mac.clock.now += 60_000
    settled(mac)
  }
  settled(mac)
}

describe('a document given none of a phone’s options', () => {
  it(
    'says it is a computer, under the identity its index folder keeps, and seeds',
    async () => {
      await withComputer((mac) => {
        const kept = deviceIdentity(present(mac.dir))
        expect(mac.doc.identity).toEqual(kept)
        expect(mac.doc.folder.readDevice(kept.id)).toMatchObject({ kind: 'desktop', name: kept.name })
        expect(mac.doc.joined).toBeNull()
        expect(documentSeeded(present(mac.dir))).toBe(true)
        expect(mac.doc.folder.latestBase()).not.toBeNull()
      })
    },
    LONG,
  )
})

describe('a phone’s document', () => {
  it(
    'says it is a phone in its file, under the identity its host keeps, with none written beside its index',
    async () => {
      await withComputer((mac, open) => {
        const read = open('phone', phone())
        expect(read.doc.identity).toEqual(PHONE)
        expect(mac.doc.folder.readDevice(PHONE.id)).toMatchObject({ kind: 'phone', name: PHONE.name })
        expect(existsSync(join(read.dir, 'device.json'))).toBe(false)
        expect(read.doc.joined).toBe('whole')
        expect(differences(indexState(read.db), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )

  it('never seeds: with no base in the folder its open throws, and it makes no document folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-options-'))
    const folder = join(root, 'folder')
    // A workspace's folder no computer has seeded a document in.
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'home.org'), '')
    const dir = join(root, 'phone')
    const db = openDatabase(dir)
    const doc = new WorkspaceDocument(db, { dir, folder, zone: hostTimeZone(), later: () => {}, kind: 'phone', identity: PHONE, writes: () => false })
    try {
      const before = blockIds(db)
      expect(() => {
        doc.open()
      }).toThrow(/never seeds/)
      expect(existsSync(join(folder, '.aleph', 'document'))).toBe(false)
      expect(doc.folder.latestBase()).toBeNull()
      expect(documentSeeded(dir)).toBe(false)
      expect(blockIds(db)).toEqual(before)
      // A computer over the same folder, with an index as empty, seeds.
      const macDb = openDatabase(join(root, 'mac'))
      const mac = new WorkspaceDocument(macDb, { dir: join(root, 'mac'), folder, zone: hostTimeZone(), later: () => {} })
      try {
        mac.open()
        mac.settle()
        expect(documentSeeded(join(root, 'mac'))).toBe(true)
      } finally {
        mac.close()
        macDb.close()
      }
    } finally {
      doc.close()
      db.close()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it(
    'waits for a base still arriving, and joins it once it is whole',
    async () => {
      await withComputer((mac, open) => {
        const base = present(mac.doc.folder.latestBase())
        // The pack holding Home's bucket has not arrived yet.
        const pack = Math.floor(bucketOf(HOME_BLOCK_ID, base.buckets) / PACK_BUCKETS)
        const path = join(mac.doc.folder.folder, '.aleph', 'document', base.version, `pack-${String(pack).padStart(2, '0')}.loro`)
        renameSync(path, `${path}.away`)
        const early = open('phone', { ...phone(), closed: true })
        expect(() => {
          early.doc.open()
        }).toThrow(/never seeds/)
        expect(documentSeeded(early.dir)).toBe(false)
        const written = readdirSync(join(mac.doc.folder.folder, '.aleph', 'document'), { recursive: true }).map(String)
        expect(written.filter((name) => name.includes(PHONE.id))).toEqual([])
        early.doc.close()
        // The pack comes, and the phone opens again on what it has.
        renameSync(`${path}.away`, path)
        const doc = new WorkspaceDocument(early.db, {
          dir: early.dir,
          folder: mac.doc.folder.folder,
          zone: hostTimeZone(),
          later: () => {},
          now: () => mac.clock.now,
          ...phone(),
        })
        early.doc = doc
        doc.open()
        expect(doc.joined).toBe('whole')
        expect(differences(indexState(early.db), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )
})

describe('a first read that lands in parts', () => {
  it(
    'leaves the index a read in one go leaves, table by table, at every size of part',
    async () => {
      await withComputer((_mac, open) => {
        expect(partsApart(open, open('whole', phone()), [1, 2, 5, 40, 2000], phone())).toEqual([])
      })
    },
    LONG,
  )

  it(
    'writes a part in a transaction of its own: a read stopped after its second part keeps the first two, and a new read ends as a whole one',
    async () => {
      await withComputer((mac, open) => {
        const whole = open('whole', phone())
        const stopped = open('stopped', { ...phone(3), closed: true, stopAt: 2 })
        const empty = blockIds(stopped.db).length
        expect(() => {
          stopped.doc.open()
        }).toThrow('the read was stopped')
        expect(stopped.progress.length).toBe(2)
        const held = blockIds(stopped.db).length
        expect(held).toBeGreaterThan(empty)
        expect(held).toBeLessThan(blockIds(whole.db).length)
        // The document is kept and the index starts again (the plan's decision 14).
        expect(documentSeeded(stopped.dir)).toBe(true)
        stopped.doc.close()
        stopped.db.close()
        for (const file of readdirSync(stopped.dir)) if (file.startsWith(DB_FILENAME)) rmSync(join(stopped.dir, file))
        stopped.db = openDatabase(stopped.dir)
        stopped.progress.length = 0
        const progress = (done: number, of: number): void => void stopped.progress.push([done, of])
        stopped.doc = new WorkspaceDocument(stopped.db, {
          dir: stopped.dir,
          folder: mac.doc.folder.folder,
          zone: hostTimeZone(),
          later: () => {},
          now: () => mac.clock.now,
          kind: 'phone',
          identity: PHONE,
          writes: () => false,
          parts: { size: 3, progress },
        })
        stopped.doc.open({ intoIndex: true })
        expect([...indexApart(stopped, whole), ...progressFaults(stopped)]).toEqual([])
      })
    },
    LONG,
  )

  it(
    'reads the lists still waiting for a block once more at its end, and keeps them waiting as a read in one go does',
    async () => {
      await withComputer((mac, open) => {
        // A row whose bucket is not Home's, and the computer's log without that bucket's records, as a log half arrived.
        const n = mac.doc.store.n
        let row: string | null = null
        for (let tries = 0; tries < 20 && row === null; tries++) {
          const id = createBlock(mac.ctx, 'A row whose record comes late', null, HOME_BLOCK_ID, positionAfterLast(mac.ctx.db, HOME_BLOCK_ID)).block.id
          if (bucketOf(id, n) !== bucketOf(HOME_BLOCK_ID, n)) row = id
        }
        settled(mac)
        const late = bucketOf(present(row), n)
        const logs = mac.doc.folder.logs()
        const log = present(logs[logs.length - 1])
        const read = mac.doc.folder.readLog(log.path)
        mac.doc.folder.removeLog(log.path)
        mac.doc.folder.append(
          read.records.filter(([b]) => b !== late),
          mac.clock.now,
          hostTimeZone(),
          read.seed,
        )
        const whole = open('whole', phone())
        expect(whole.doc.store.meta('waiting'), 'a list waits').toContain(HOME_BLOCK_ID)
        expect(blockIds(whole.db)).not.toContain(row)
        expect(partsApart(open, whole, [1, 4, 2000], phone())).toEqual([])
      })
    },
    LONG,
  )

  it.each(SCENARIOS)(
    'leaves the index a read in one go leaves after the writer’s case %s',
    async (name, run) => {
      await withComputer((mac, open) => {
        run(mac.ctx, () => {
          mac.clock.now += 60_000
          settled(mac)
        })
        settled(mac)
        expect(partsApart(open, open('whole', phone()), [1, 4], phone()), name).toEqual([])
      })
    },
    LONG,
  )

  it.each(Array.from({ length: SEEDS }, (_, i) => i))(
    'leaves the index a read in one go leaves after a random walk (seed %i)',
    async (seed) => {
      await withComputer(async (mac, open) => {
        await walked(mac, 0x0b7 + seed)
        expect(partsApart(open, open('whole', phone()), [1, 7], phone())).toEqual([])
      }, seed)
    },
    Math.max(120_000, STEPS * 600),
  )

  it.each(Array.from({ length: SEEDS }, (_, i) => i))(
    'leaves an index loaded from older files as a read in one go leaves it, the blocks the walk took away gone (seed %i)',
    async (seed) => {
      await withComputer(async (mac, open) => {
        // The files as the computer saved them before the walk: what a second computer loads when they come late.
        const saved = renderWorkspace(mac.ctx.db)
        const files = { text: saved.text, trash: renderTrash(mac.ctx.db, saved.written).text }
        await walked(mac, 0x57a1e + seed)
        const whole = open('whole', { writes: () => false, files })
        expect(partsApart(open, whole, [1, 7], { writes: () => false, files }, 'net')).toEqual([])
      }, seed)
    },
    Math.max(120_000, STEPS * 600),
  )
})
