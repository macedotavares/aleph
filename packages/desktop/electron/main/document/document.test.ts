// The document holds what the index holds (EA13a, docs/plans/ea13-devices-in-sync.md,
// Tests): after each write of a random walk through the services, every
// record, list, tag, value and setting read back from the buckets equals the
// index read in the document's form, and a seed of the files the walk saved
// equals it. A rename writes one record. The device's log and the base hold
// the document: a device reading them builds the same buckets.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, DOCUMENT_ROOTS, LIBRARY_BLOCK_ID, bucketOf, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { throughFolder } from '../org-sync/test-support.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { renameTag, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { PERSON, SCENARIOS, SOURCE, TASK, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { WorkspaceDocument } from './document.js'
import { DocumentFolder } from './folder.js'
import { loro, wasmBytes } from './loro.js'
import { DocumentReader, SETTINGS } from './reader.js'
import type { BucketStore } from './store.js'

/** What the document holds, as plain values: records, lists and settings rows. */
interface State {
  blocks: Record<string, Record<string, unknown>>
  lists: Record<string, Array<{ b: string; r?: 1 }>>
  settings: Record<string, Record<string, unknown>>
}

/** A block's record as the state compares it: tags as a sorted list, nothing empty. */
function canonical(own: Record<string, unknown>, tags: string[], fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...own }
  if (tags.length > 0) out['tags'] = [...tags].sort()
  if (Object.keys(fields).length > 0) out['fields'] = fields
  return out
}

/** Buckets' plain values folded into a state. */
function addBucket(state: State, json: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(json)) {
    const entries = value as Record<string, unknown>
    if (name === 'blocks') {
      for (const [id, rec] of Object.entries(entries as Record<string, Record<string, unknown>>)) {
        const { tags, fields, ...own } = rec
        state.blocks[id] = canonical(own, Object.keys((tags as object | undefined) ?? {}), (fields as Record<string, unknown> | undefined) ?? {})
      }
    } else if (name === 'lists') {
      for (const [parent, list] of Object.entries(entries as Record<string, Array<Record<string, unknown>>>)) {
        if (list.length === 0) continue
        state.lists[parent] = list.map(e => (e['r'] === 1 ? { b: String(e['b']), r: 1 } : { b: String(e['b']) }))
      }
    } else {
      for (const [key, row] of Object.entries(entries)) (state.settings[name] ??= {})[key] = row
    }
  }
}

/** The document as the store holds it. */
function documentState(store: BucketStore): State {
  const state: State = { blocks: {}, lists: {}, settings: {} }
  for (const b of store.stored()) {
    const doc = store.load(b)
    addBucket(state, doc.toJSON() as Record<string, unknown>)
    doc.free()
  }
  return state
}

/** The index in the document's form. */
function indexState(db: Database): State {
  const reader = new DocumentReader(db)
  reader.begin()
  const state: State = { blocks: {}, lists: {}, settings: {} }
  for (const id of db.prepare('SELECT id FROM blocks').pluck().all() as string[]) {
    // A value's block written as its line has no record.
    const rec = reader.block(id)
    if (rec !== null) state.blocks[id] = canonical(rec.own, rec.tags, Object.fromEntries(rec.fields))
  }
  const parents = db.prepare(`SELECT DISTINCT ifnull(parent_id, '') FROM placements WHERE parent_id IS NULL OR parent_id != ?`).pluck().all(LIBRARY_BLOCK_ID) as string[]
  for (const p of parents) {
    const list = reader.list(p)
    if (list.length > 0) state.lists[p] = list
  }
  for (const table of SETTINGS) {
    const where = table.where === undefined ? '' : ` WHERE ${table.where}`
    let owners =
      table.owner === null
        ? db.prepare(`SELECT 1 FROM ${table.table}${where} LIMIT 1`).get() === undefined
          ? []
          : [DOCUMENT_ROOTS]
        : (db.prepare(`SELECT DISTINCT ${table.owner} FROM ${table.table}${where}`).pluck().all() as string[])
    if (table.table === 'tag_properties') owners = owners.map(name => reader.tagId(name))
    for (const owner of owners) for (const row of reader.settings(table, owner)) (state.settings[table.table] ??= {})[row.key] = row.value
  }
  return state
}

/** The differences between two states, one line each, for a failure that names where they part. */
function differences(got: State, want: State): string[] {
  const out: string[] = []
  for (const part of ['blocks', 'lists', 'settings'] as const) {
    const g = got[part] as Record<string, unknown>
    const w = want[part] as Record<string, unknown>
    for (const k of new Set([...Object.keys(g), ...Object.keys(w)])) {
      if (JSON.stringify(sortKeys(g[k])) !== JSON.stringify(sortKeys(w[k]))) out.push(`${part} ${k}: ${JSON.stringify(g[k])} != ${JSON.stringify(w[k])}`)
    }
  }
  return out
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v === null || typeof v !== 'object') return v
  return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)]))
}

interface Session {
  ctx: Ctx
  doc: WorkspaceDocument
  folder: string
  dir: string
  clock: { now: number }
}

/** A session over the walk's workspace with its document open and seeded; everything goes after `fn`. */
async function withDocument(fn: (s: Session) => void | Promise<void>, source = SOURCE): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'aleph-document-'))
  const zone = hostTimeZone()
  const db = openDatabase(join(root, 'index'))
  const clock = { now: Date.UTC(2026, 10, 5, 12) }
  let doc: WorkspaceDocument | null = null
  try {
    loadWorkspace(db, source === SOURCE ? throughFolder(source, zone) : source, { zone })
    doc = new WorkspaceDocument(db, { dir: join(root, 'index'), folder: join(root, 'folder'), zone, later: () => {}, now: () => clock.now })
    doc.open()
    doc.settle()
    await fn({ ctx: { db, requestOrgSync: () => {} }, doc, folder: join(root, 'folder'), dir: join(root, 'index'), clock })
  } finally {
    doc?.close()
    db.close()
    rmSync(root, { recursive: true, force: true })
  }
}

/** The document a seed of the files the index would save holds. */
function seedOfSaved(db: Database): State {
  const zone = hostTimeZone()
  const out = renderWorkspace(db)
  const trash = renderTrash(db, out.written).text
  const root = mkdtempSync(join(tmpdir(), 'aleph-document-seed-'))
  const fresh = openDatabase(join(root, 'index'))
  try {
    loadWorkspace(fresh, out.text, { zone, trash })
    const doc = new WorkspaceDocument(fresh, { dir: join(root, 'index'), folder: join(root, 'folder'), zone, later: () => {} })
    doc.open()
    doc.settle()
    const state = documentState(doc.store)
    doc.close()
    return state
  } finally {
    fresh.close()
    rmSync(root, { recursive: true, force: true })
  }
}

/** The buckets the updates waiting for the log touch. */
function outboxBuckets(doc: WorkspaceDocument): number[] {
  return [...new Set(doc.store.takeOutbox().map(([b]) => b))].sort((a, b) => a - b)
}

// More walks, longer: `DOCUMENT_SEEDS=5 DOCUMENT_STEPS=2000` runs five of 2,000 steps.
const SEEDS = Number(process.env['DOCUMENT_SEEDS'] ?? 1)
const STEPS = Number(process.env['DOCUMENT_STEPS'] ?? 400)

/**
 * The writer's cases that reach a state a load of the files builds
 * otherwise, and the step from which they do: the index holds what the
 * files can't, and a load rebuilds it as they say.
 */
const SEED_STOPS: ReadonlyArray<[caseStart: string, step: string]> = [
  // A row whose whole text is one link is the file's placement line: it loads as a place of its node.
  ['after rows Aleph takes away for good', 'a row of one link'],
  // A row in the trash under a day the files leave out loads where the trash file can put it, in the Library.
  ['after days visited', 'the day emptied'],
  ['after a trail kept', 'the Keep undone'],
  // A value's block linked from elsewhere is written as a link, and loads back from that link's label.
  ['after values, and a value written as its own line', 'the own-line value linked to'],
  // Two definitions whose drawer keys collide: a value or a view loads under the first.
  ['after a field hidden, renamed while hidden, made to collide', 'a slug collision while hidden'],
  ['after a view set, its field renamed and made to collide', 'a slug collision'],
]

describe('the document (EA13a)', () => {
  it('seeded, holds what the index holds', async () => {
    await withDocument(({ ctx, doc }) => {
      expect(differences(documentState(doc.store), indexState(ctx.db))).toEqual([])
      expect(doc.store.meta('seeded')).toBe('1')
    })
  })

  // The walk moves and tags blocks as the app never does (a calendar's own),
  // which leaves an index a load of its files wouldn't build: that one is
  // `kept-index.test.ts`'s, and the writer's cases below hold the seed.
  it.each(Array.from({ length: SEEDS }, (_, i) => i))('after each write of a random walk, holds what the index holds (seed %i)', async seed => {
    await withDocument(async ({ ctx, doc }) => {
      const { ops, at, pick } = walkOps(ctx, seeded(0xd0c + seed))
      for (at.n = 0; at.n < STEPS; at.n++) {
        if (at.n % 50 === 0) await new Promise(resolve => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing.
        }
        doc.changed()
        doc.settle()
        if (at.n % 10 === 9) expect(differences(documentState(doc.store), indexState(ctx.db)), `step ${at.n}`).toEqual([])
      }
    })
  }, 300_000)

  it.each(SCENARIOS)('after the writer\'s case %s, holds what the index holds, and what a seed of the saved files holds', async (name, run) => {
    // The seed holds until a case reaches what a load of the files builds
    // otherwise, by the file's design, which these cases hold the writer to.
    const loadsOtherwise = SEED_STOPS.find(([prefix]) => name.startsWith(prefix))?.[1]
    let seeding = true
    await withDocument(({ ctx, doc }) => {
      run(ctx, label => {
        doc.settle()
        const state = documentState(doc.store)
        expect(differences(state, indexState(ctx.db)), label).toEqual([])
        if (label === loadsOtherwise) seeding = false
        if (seeding) expect(differences(seedOfSaved(ctx.db), state), `seed after ${label}`).toEqual([])
      })
    })
    // A seed of the saved files at each step.
  }, 30_000)

  it('writes one record for a rename, whatever rows show the name', async () => {
    await withDocument(({ ctx, doc }) => {
      doc.store.takeOutbox()
      // Ana is mentioned in a row's text and in a value's text.
      updateBlock(ctx, PERSON, 'Ana Sousa', null)
      doc.settle()
      expect(outboxBuckets(doc)).toEqual([bucketOf(PERSON)])
      expect(differences(documentState(doc.store), indexState(ctx.db))).toEqual([])
    })
  })

  it("writes one record for a tag's rename, its carriers and binding kept by its id", async () => {
    await withDocument(({ ctx, doc }) => {
      doc.store.takeOutbox()
      renameTag(ctx, 'task', 'chore')
      updateBlock(ctx, TASK, 'chore', null)
      doc.settle()
      expect(outboxBuckets(doc)).toEqual([bucketOf(TASK)])
      expect(differences(documentState(doc.store), indexState(ctx.db))).toEqual([])
    })
  })

  it('makes the same buckets from the same saved files, seeded twice', async () => {
    // The files as Aleph saves them: a load writes no block the files don't name.
    let saved = ''
    await withDocument(({ ctx }) => {
      saved = renderWorkspace(ctx.db).text
    })
    const snapshots: Array<Map<number, string>> = []
    for (let i = 0; i < 2; i++) {
      await withDocument(({ doc }) => {
        snapshots.push(new Map(doc.store.stored().map(b => [b, Buffer.from(doc.store.snapshot(b)!).toString('base64')])))
      }, saved)
    }
    expect(snapshots[0]!.size).toBeGreaterThan(10)
    expect([...snapshots[1]!]).toEqual([...snapshots[0]!])
  })

  it("keeps WASM's memory flat over a long walk", async () => {
    await withDocument(async ({ ctx, doc }) => {
      const { ops, at, pick } = walkOps(ctx, seeded(0x3e3))
      const walk = async (steps: number) => {
        for (let i = 0; i < steps; i++, at.n++) {
          if (i % 50 === 0) await new Promise(resolve => setImmediate(resolve))
          try {
            pick(ops)()
          } catch {
            // Refused.
          }
          doc.settle()
        }
      }
      await walk(200)
      const before = wasmBytes()
      await walk(800)
      expect(wasmBytes() - before).toBeLessThan(8 * 1024 * 1024)
    })
  }, 300_000)

  it("writes each save's updates into the device's log, the base after the seed, and a day's log folded once it's past", async () => {
    await withDocument(({ ctx, doc, folder, clock }) => {
      const files = new DocumentFolder(folder, doc.identity.id)
      const base = files.latestBase()
      expect(base?.buckets).toBe(4096)
      expect(new Set(files.readBase(base!).map(([b]) => b))).toEqual(new Set(doc.store.stored()))

      updateBlock(ctx, PERSON, 'Ana Sousa', null)
      doc.saved()
      const today = files.logs()
      expect(today.map(l => l.day)).toEqual(['2026-11/05'])
      expect(files.readLog(today[0]!.path).records.map(([b]) => b)).toEqual([bucketOf(PERSON)])
      updateBlock(ctx, PERSON, 'Ana Sousa Lima', null)
      doc.saved()
      expect(files.readLog(today[0]!.path).records).toHaveLength(2)

      // The next day: yesterday's log is folded, one update a bucket.
      clock.now += 24 * 3600 * 1000
      updateBlock(ctx, PERSON, 'Ana', null)
      doc.saved()
      const days = files.logs()
      expect(days.map(l => l.day)).toEqual(['2026-11/05', '2026-11/06'])
      const yesterday = files.readLog(days[0]!.path)
      expect(yesterday.folded).toBe(true)
      expect(yesterday.records.map(([b]) => b)).toEqual([bucketOf(PERSON)])

      // A device reading the base and the logs builds the same buckets.
      const read = new Map<number, Uint8Array[]>()
      for (const [b, bytes] of files.readBase(base!)) read.set(b, [bytes])
      for (const log of files.logs()) for (const [b, bytes] of files.readLog(log.path).records) read.set(b, [...(read.get(b) ?? []), bytes])
      const state: State = { blocks: {}, lists: {}, settings: {} }
      for (const [, blobs] of read) {
        const d = new loro.LoroDoc()
        d.importBatch(blobs)
        addBucket(state, d.toJSON() as Record<string, unknown>)
        d.free()
      }
      expect(differences(state, documentState(doc.store))).toEqual([])
      expect(state.blocks[DAYS_BLOCK_ID]).toBeDefined()
    })
  })

  it("names the device in the folder, with this Mac's name", async () => {
    await withDocument(({ doc, folder }) => {
      const files = new DocumentFolder(folder, doc.identity.id)
      expect(doc.identity.name).not.toBe('')
      expect(files.deviceDir).toContain(doc.identity.id)
    })
  })
})
