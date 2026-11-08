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
import { DAYS_BLOCK_ID, bucketOf, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { throughFolder } from '../org-sync/test-support.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { renameTag, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { NOTE_TAG, PERSON, SCENARIOS, SOURCE, TASK, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { setTagChildTag } from '../services/tag-children.js'
import { trashBlock } from '../services/trash.js'
import { WorkspaceDocument } from './document.js'
import { DocumentFolder } from './folder.js'
import { DocumentReader } from './reader.js'
import { loro, wasmBytes } from './loro.js'
import { addBucket, differences, documentState, indexState, layoutOps, type State } from './test-support.js'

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

// More walks, longer: `DOCUMENT_SEEDS=5 DOCUMENT_STEPS=2000` runs five of 2,000 steps;
// `DOCUMENT_LOAD_SEEDS` sets the walks a load of the saved files is held over.
const SEEDS = Number(process.env['DOCUMENT_SEEDS'] ?? 1)
const STEPS = Number(process.env['DOCUMENT_STEPS'] ?? 400)
const LOAD_SEEDS = Number(process.env['DOCUMENT_LOAD_SEEDS'] ?? 6)

/**
 * The writer's cases that reach a state a load of the files builds
 * otherwise, and the step from which they do: the index holds what the
 * files can't, and a load rebuilds it as they say.
 */
const SEED_STOPS: ReadonlyArray<[caseStart: string, step: string]> = [
  // A row whose whole text is one link is the file's placement line: it loads as a place of its node.
  ['after rows Aleph takes away for good', 'a row of one link'],
  ['after a trail kept', 'the Keep undone'],
  // A value's block linked from elsewhere is written as a link, and loads back from that link's label.
  ['after values, and a value written as its own line', 'the own-line value linked to'],
  // A field in the trash: the index keeps its rows and views for an undo, the
  // files key the rows by their own names and drop the views' sort and group,
  // and the next open rebuilds (EA4).
  ['after a view set, its field renamed and made to collide', 'its group field trashed, a field shown'],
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
      const walk = walkOps(ctx, seeded(0xd0c + seed))
      const { at, pick } = walk
      const ops = [...walk.ops, ...layoutOps(ctx, walk)]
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

  // A load of the files a writer saved reads as its index, in the
  // document's form, wherever a walk of the app's gestures leaves it: what
  // a computer new to the workspace needs to read only what the logs
  // changed past the base (EA13d, question 10).
  it.each(Array.from({ length: LOAD_SEEDS }, (_, i) => i))('a load of the files a walk saved reads as the index that saved them (seed %i)', async seed => {
    await withDocument(async ({ ctx }) => {
      const zone = hostTimeZone()
      const walk = walkOps(ctx, seeded(0x10ad + seed), { calendar: false })
      const { at, pick } = walk
      const ops = [...walk.ops, ...layoutOps(ctx, walk)]
      for (at.n = 0; at.n < STEPS; at.n++) {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing.
        }
        if (at.n % 50 !== 49) continue
        await new Promise(resolve => setImmediate(resolve))
        const saved = renderWorkspace(ctx.db)
        const root = mkdtempSync(join(tmpdir(), 'aleph-document-load-'))
        const loaded = openDatabase(join(root, 'index'))
        try {
          loadWorkspace(loaded, saved.text, { zone, trash: renderTrash(ctx.db, saved.written).text })
          // The folder's `.aleph/` copies load apart from the files.
          const apart = (lines: string[]) => lines.filter(l => !/^settings (graph_node_positions|asset_widths|workspace_settings):/.test(l))
          expect(apart(differences(indexState(loaded), indexState(ctx.db))), `step ${at.n}`).toEqual([])
        } finally {
          loaded.close()
          rmSync(root, { recursive: true, force: true })
        }
      }
    })
  }, 120_000)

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

  it('names the files it saves as holding its base, unless a row names a tag or a field in the trash (EA13d)', async () => {
    await withDocument(({ ctx, doc }) => {
      doc.rendered()
      expect(doc.held()).not.toBeNull()
      // #task's new rows take #note, and #note goes to the trash: the link
      // stays for an undo, and the files leave it out until the next open.
      setTagChildTag(ctx, TASK, NOTE_TAG)
      trashBlock(ctx, NOTE_TAG)
      doc.changed()
      doc.settle()
      doc.rendered()
      expect(doc.held()).toBeNull()
      setTagChildTag(ctx, TASK, null)
      doc.changed()
      doc.settle()
      doc.rendered()
      expect(doc.held()).not.toBeNull()
    })
  })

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
        snapshots.push(new Map(doc.store.stored().map(b => [b, Buffer.from(doc.store.snapshot(b)!.snapshot).toString('base64')])))
      }, saved)
    }
    expect(snapshots[0]!.size).toBeGreaterThan(10)
    expect([...snapshots[1]!]).toEqual([...snapshots[0]!])
  })

  it('makes the same document from the same files, loaded a day apart', async () => {
    // A field's value its holder names by link alone has no heading in the
    // files, so no times: each load gives it the load's own (found in
    // EA13d: a new computer's join rewrote 407 of showoff's blocks).
    const VALUE = '69629186-a4b0-4fd0-812c-1c58dcbd852c'
    const drawer = (id: string, more = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-05-29 Fri 20:40]\n${more}:END:\n`
    const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Farol Retail
${drawer('aa000000-0000-4000-a000-000100000001', `:sector: [[id:${VALUE}][retalho]]\n`)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** sector
${drawer('edd05a71-2e21-4e1b-bea3-fac525627256', ':TYPE: text\n:MULTI: false\n')}`
    const zone = hostTimeZone()
    const states: State[] = []
    for (const now of [Date.UTC(2026, 10, 5, 12), Date.UTC(2026, 10, 6, 12)]) {
      const root = mkdtempSync(join(tmpdir(), 'aleph-document-day-'))
      const db = openDatabase(join(root, 'index'))
      try {
        loadWorkspace(db, source, { zone, now })
        expect(db.prepare('SELECT count(*) FROM placements WHERE block_id = ? OR parent_id = ?').pluck().get(VALUE, VALUE)).toBe(0)
        expect(new DocumentReader(db).block(VALUE)?.own['text']).toBe('retalho')
        const doc = new WorkspaceDocument(db, { dir: join(root, 'index'), folder: join(root, 'folder'), zone, later: () => {}, now: () => now })
        doc.open()
        doc.settle()
        states.push(documentState(doc.store))
        doc.close()
      } finally {
        db.close()
        rmSync(root, { recursive: true, force: true })
      }
    }
    expect(differences(states[1]!, states[0]!)).toEqual([])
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
      for (const [b, bytes] of files.readBase(base!)) read.set(b, [...(read.get(b) ?? []), bytes])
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
