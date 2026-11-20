// P2's guarantee (docs/plans/p2-saves-write-what-changed.md): a save that
// reads only what changed writes the files a full render writes (by file
// since EA12a, and rendering only the files its writes reach since EA12b,
// docs/plans/ea12-the-folder-of-org-files.md; by heading since EA15b, the
// headings the writes reached from the index and every other one from the
// text the last save wrote, docs/plans/ea15-the-budgets.md), and the files join into the
// one text the index renders whole: a load of them builds what the index
// holds, the order of every list included. Each case drives the services,
// then saves through the writer into a copy of the folder that only the
// saves change, and holds every file of it to a full render; a seeded random
// walk then mixes the same operations. The cases and the walk are shared
// with the change sets' test (`test-support/writer-workspace.ts`).

import { linkRows } from '../../../test-support/link-rows.js'
import {
  DIRECTOR,
  DETAIL,
  FILM,
  MENTION,
  PERSON,
  PROJECT,
  SCENARIOS,
  SOURCE,
  STEP,
  seeded,
  walkOps,
  type Check,
} from '../../../test-support/writer-workspace.js'
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { blobId, leftOut, readIndexZone, recordUnwritten, unwrittenBlocks } from '../org-file-state.js'
import { addTag, addTagProperty, getOrCreateDate, removeTagProperty, updateBlock } from '../services/blocks.js'
import { movePlacement } from '../services/placements.js'
import type { Ctx } from '../services/context.js'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, ROOT_BLOCK_ID, joinFolder, serialize, serializeSubtree } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { TrashFile, unwrittenAfter, unwrittenBeside } from '../workspace-trash.js'
import { loadWorkspace } from './load.js'
import { OrgWriter, type RenderedOrg } from './org-writer.js'
import { SerializeModel, loadSerializeData } from './serialize-data.js'
import { renderFolder } from './sync.js'
import { IndexFiles, renderFiles } from './file-scope.js'
import { throughFolder } from './test-support.js'
import { renderTrash, type RenderedTrash } from './trash-render.js'

/** `got` against `want`, line by line, failing where they part. */
function same(label: string, got: string, want: string): void {
  if (got === want) return
  const a = got.split('\n')
  const b = want.split('\n')
  const at = a.findIndex((line, i) => line !== b[i])
  expect.fail(
    `${label} at line ${at + 1}\n` +
      `  saved: ${a.slice(Math.max(0, at - 2), at + 3).join('\n         ')}\n` +
      `  full:  ${b.slice(Math.max(0, at - 2), at + 3).join('\n         ')}`,
  )
}

/** The index as one text, Root as the join makes it from Home's creation. */
function whole(db: Parameters<typeof loadSerializeData>[0]): string {
  const data = loadSerializeData(db)
  const created = data.blocks.get(HOME_BLOCK_ID)![1]
  const blocks = new Map(data.blocks)
  blocks.set(ROOT_BLOCK_ID, ['Root', created, created])
  return serialize({ ...data, blocks })
}

/** Each file the render reached, against a full render's. */
function sameAsFull(db: Database, out: RenderedOrg): void {
  const full = renderFolder(db).files
  for (const [path, text] of out.files) expect(text, path).toBe(full.get(path) ?? null)
}

/** A drawer line naming a node by its label: `:key: [[id:…][label]]`. */
const VALUE_LINE = /^(:[^\s:]+:) \[\[id:([^\]]+)\]\[.*\]\]$/u

/**
 * Before a rename's catch-up (EA15b part 2c): the files differ from a full
 * render only in the labels of the values that name a node `labels_behind`
 * lists, line for line.
 */
function behindOnly(label: string, db: Database, folder: ReadonlyMap<string, string>): void {
  const behind = new Set(db.prepare('SELECT id FROM labels_behind').pluck().all() as string[])
  const full = renderFolder(db).files
  expect(
    { extra: [...folder.keys()].filter(path => !full.has(path)), missing: [...full.keys()].filter(path => !folder.has(path)) },
    `${label}: the files before the catch-up`,
  ).toEqual({ extra: [], missing: [] })
  for (const [path, text] of full) {
    const saved = folder.get(path)!
    if (saved === text) continue
    const a = saved.split('\n')
    const b = text.split('\n')
    if (a.length !== b.length) same(`${label}: ${path} before the catch-up differs from a full render beyond its holders' labels`, saved, text)
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue
      const was = VALUE_LINE.exec(a[i]!)
      const now = VALUE_LINE.exec(b[i]!)
      if (was === null || now === null || was[1] !== now[1] || was[2] !== now[2] || !behind.has(was[2]!)) {
        expect.fail(`${label}: ${path} before the catch-up differs from a full render at line ${i + 1} beyond its holders' labels\n  saved: ${a[i]}\n  full:  ${b[i]}`)
      }
    }
  }
}

/** How often each file rendered alone (`renderFiles`, the idle check's) found a shape it can't scope. */
const unscoped = { checks: 0, whole: 0 }

/** Whether a copied row's child goes in as a link: `livesElsewhere` in `rows-clipboard.ts`. */
function copyAsLink(db: Database): (blockId: string, parentId: string) => boolean {
  const others = db
    .prepare(
      'SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id IS NOT ? AND parent_id IS NOT ? AND parent_id NOT IN (SELECT block_id FROM trash)',
    )
    .pluck()
  return (blockId, parentId) => Number(others.get(blockId, parentId, FAVORITES_BLOCK_ID) ?? 0) > 0
}

/**
 * `fn` on SOURCE's workspace, its times read and written in `zone`, the
 * Mac's unless named. The writer keeps `held` files at most: each file it
 * lets go starts again from its text as the saves left it.
 */
async function withWorkspace(fn: (ctx: Ctx, check: Check) => void | Promise<void>, zone = hostTimeZone(), held?: number): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, throughFolder(SOURCE, zone), { zone })
    // The folder as the saves leave it, and what it leaves out, as the
    // session records them: from the load, then only what each save changes.
    const start = renderFolder(db)
    const folder = new Map<string, string>(start.files)
    // A file the writer doesn't hold starts from its text there, as the
    // session's starts from the copy its last save wrote (EA15b).
    const writer = new OrgWriter(db, null, path => folder.get(path) ?? null, held)
    writer.install()
    // And each file recorded, as a save records it: what a month's file was
    // before a save is read from there.
    const record = (path: string, text: string | null) => {
      if (text === null) db.prepare('DELETE FROM org_files WHERE path = ?').run(path)
      else {
        db.prepare(
          'INSERT INTO org_files (path, blob, size, mtime_ms) VALUES (?, ?, ?, 0) ON CONFLICT(path) DO UPDATE SET blob = excluded.blob, size = excluded.size',
        ).run(path, blobId(text), Buffer.byteLength(text))
      }
    }
    for (const [path, text] of start.files) record(path, text)
    const trashFile = new TrashFile(db, dir)
    let trash: RenderedTrash | null = trashFile.render(start.written, { blocks: [], parents: [], globals: true })
    recordUnwritten(db, { all: unwrittenBeside(db, leftOut(db, start.written), trash) })
    // Every file a render has written, so one the index no longer writes is asked for too.
    const seen = new Set<string>()
    let steps = 0
    /** A render landed as the session lands a save: its files, their record, the trash file and what the files leave out. */
    const land = (saved: RenderedOrg) => {
      for (const [path, text] of saved.files) {
        if (text === null) folder.delete(path)
        else folder.set(path, text)
        record(path, text)
      }
      if (saved.whole) {
        for (const path of [...folder.keys()]) {
          if (saved.files.has(path)) continue
          folder.delete(path)
          record(path, null)
        }
      }
      const before = trash
      trash = trashFile.render(saved.carries, saved.touched)
      recordUnwritten(db, unwrittenAfter(db, saved, trash, before))
      writer.landed(saved.labels)
    }
    const check = (label: string) => {
      const saved = writer.render()
      land(saved)
      // A rename's holders keep the old name until the catch-up writes
      // them, a step at a time (EA15b part 2c).
      behindOnly(label, db, folder)
      for (let step = 0; writer.stepLabels(); step++) {
        if (step > 1000) expect.fail(`${label}: the catch-up doesn't end`)
        land(writer.render())
      }
      expect(db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get(), `${label}: renamed nodes left behind`).toBe(0)
      const full = renderFolder(db)
      const extra = [...folder.keys()].filter(path => !full.files.has(path))
      const missing = [...full.files.keys()].filter(path => !folder.has(path))
      expect({ extra, missing }, `${label}: the files, the save reaching ${[...saved.files.keys()].join(', ')}`).toEqual({ extra: [], missing: [] })
      for (const [path, text] of full.files) same(`${label}: ${path} as the saves left it differs from a full render`, folder.get(path)!, text)
      same(`${label}: the files join into another text than the index's`, joinFolder(folder).text, whole(db))

      // The trash file from the saves' answers of what the files carry, and
      // the record of what they leave out, kept by the blocks each save asks
      // about again, as the session keeps them.
      const fullTrash = renderTrash(db, full.written)
      same(`${label}: the trash file from the save's answer`, trash!.text, fullTrash.text)
      expect(unwrittenBlocks(db).sort(), `${label}: what the files leave out`).toEqual(
        unwrittenBeside(db, leftOut(db, full.written), fullTrash).sort(),
      )

      // And each file rendered alone, as the idle check renders it (EA12a).
      for (const path of full.files.keys()) seen.add(path)
      // And where the index says each heading and each placement line is
      // written: the reload by file reads the files those name (EA12a).
      const where = new IndexFiles(db)
      for (const [path, text] of full.files) {
        let level = 0
        let line: string | null = null
        // A heading whose whole text is one link is a placement line when no
        // drawer follows it (rule 2); a row whose text is a link has its own.
        let placing: string | null = null
        const placed = () => {
          if (placing !== null && !where.placeFiles(placing).includes(path)) {
            expect.fail(`${label}: the line placing ${placing} is in ${path}, and the index names ${where.placeFiles(placing).join(', ')}`)
          }
          placing = null
        }
        for (const l of text.split('\n')) {
          if (placing !== null && l !== ':PROPERTIES:') placed()
          placing = null
          const stars = /^(\*+) (.*)$/u.exec(l)
          if (stars !== null) {
            level = stars[1]!.length
            line = stars[2]!
            placing = /^\[\[(?:id|ref):([^\]]+)\]\[[^\]]*\]\]$/u.exec(line)?.[1] ?? null
            continue
          }
          const id = /^:ID: (\S+)$/u.exec(l)
          if (id === null || line === null) continue
          if (where.headingFile(id[1]!) !== path) {
            expect.fail(`${label}: the heading of ${id[1]} (${line}, level ${level}) is in ${path}, and the index names ${where.headingFile(id[1]!)}`)
          }
          line = null
        }
      }
      // One at a time: what a file reads from the others comes from the index.
      for (const path of seen) {
        const alone = renderFiles(db, [path])
        unscoped.checks++
        if (alone === null) {
          unscoped.whole++
          continue
        }
        same(`${label}: ${path} rendered alone differs from a full render`, alone.get(path) ?? '(no file)', full.files.get(path) ?? '(no file)')
      }

      // Rows copied from a read of their own (EA12b), as from the whole index.
      if (steps++ % 10 === 0) {
        const asLink = copyAsLink(db)
        const rows = db
          .prepare('SELECT block_id, parent_id FROM placements WHERE parent_id IS NOT NULL AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY rowid')
          .all() as Array<{ block_id: string; parent_id: string }>
        const all = loadSerializeData(db)
        for (const r of [0, 1, 2].map(k => rows[(steps * 7 + k * 31) % rows.length]!)) {
          const roots = [{ blockId: r.block_id, parentId: r.parent_id, asLink: false }]
          const own = SerializeModel.loadRows(db, [{ id: r.block_id, whole: true }], asLink).data
          for (const drawers of [true, false]) {
            same(
              `${label}: ${r.block_id} copied from its own rows`,
              serializeSubtree(own, roots, { drawers, childAsLink: asLink }),
              serializeSubtree(all, roots, { drawers, childAsLink: asLink }),
            )
          }
        }
      }
    }
    await fn({ db, requestOrgSync: () => {} }, check)
    writer.uninstall()
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('a save that reads what changed writes what a full render writes', () => {
  for (const [name, run] of SCENARIOS) it(name, () => withWorkspace(run))
})

describe('a tag change writes what it touches (P3)', () => {
  it('a binding renders the tag\'s own headings alone, however many blocks carry it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      for (const id of [PROJECT, STEP, DETAIL, PERSON, MENTION, FILM]) addTag(ctx, id, 'task')
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      addTagProperty(ctx, 'task', DIRECTOR)
      const saved = writer.render()
      sameAsFull(db, saved)
      // The definition's heading and its new line in Fields, and the files
      // the tags' bindings are read with. Before P3 each of the seven blocks
      // carrying #task took an empty row and rendered.
      const schema = ['home.org', 'properties.org', 'tags.org']
      expect([...saved.files.keys()].filter(path => !schema.includes(path))).toEqual([])
      removeTagProperty(ctx, 'task', DIRECTOR)
      expect([...writer.render().files.keys()].filter(path => !schema.includes(path))).toEqual([])
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// F1 (EA15b part 2d): a tag's task setting writes its field and its options
// as links with their names, on the tag's heading in tags.org. A rename of
// one writes its own row, in properties.org, and reached no tag.
describe("a task tag's setting follows the names it reads (EA15b part 2d)", () => {
  it("a rename of the option a tag's task setting names writes the tag's heading", () => {
    const TAG = 'f1000000-0000-4000-a000-000000000001'
    const F = 'f1000000-0000-4000-a000-000000000002'
    const D = 'f1000000-0000-4000-a000-000000000003'
    const T = 'f1000000-0000-4000-a000-000000000004'
    const at = '[2026-01-05 Mon 09:00]'
    const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${at}\n${extra}:END:\n`
    const source =
      `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}` +
      `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
      `*** tarefa\n${drawer(TAG, `:TASK: on\n:TASK_FIELD: [[id:${F}][estado]]\n:TASK_DONE: [[id:${D}][terminado]]\n:TASK_TODO: [[id:${T}][activo]]\n`)}` +
      `**** Fields\n${drawer('f1000000-0000-4000-a000-000000000005', ':KIND: fields\n')}` +
      `***** [[ref:${F}][estado]]\n` +
      `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
      `*** estado\n${drawer(F, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}` +
      `**** Options\n${drawer('f1000000-0000-4000-a000-000000000006', ':KIND: options\n')}` +
      `***** activo\n${drawer(T)}` +
      `***** terminado\n${drawer(D)}`
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      expect(folder.get('tags.org')).toContain(`:TASK_DONE: [[id:${D}][terminado]]`)
      expect(folder.get('tags.org')).toContain(`:TASK_FIELD: [[id:${F}][estado]]`)
      const writer = new OrgWriter(db, null, path => folder.get(path) ?? null)
      writer.install()
      const land = (out: RenderedOrg) => {
        for (const [path, text] of out.files) {
          if (text === null) folder.delete(path)
          else folder.set(path, text)
        }
        writer.landed(out.labels)
      }
      const held = (label: string) => {
        const full = renderFolder(db).files
        expect([...folder.keys()].sort(), label).toEqual([...full.keys()].sort())
        for (const [path, text] of full) same(`${label}: ${path}`, folder.get(path)!, text)
      }
      land(writer.render())
      updateBlock(ctx, D, 'feito', null)
      land(writer.render())
      held('the option renamed')
      expect(folder.get('tags.org')).toContain(`:TASK_DONE: [[id:${D}][feito]]`)
      updateBlock(ctx, F, 'situação', null)
      land(writer.render())
      held('the field renamed')
      expect(folder.get('tags.org')).toContain(`:TASK_FIELD: [[id:${F}][situação]]`)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('what a write changed (E5, docs/efficiency-audit.md)', () => {
  it('records nothing for a write that changes nothing the file holds, and the rest as before', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      let asked = 0
      const ctx: Ctx = { db, requestOrgSync: () => { asked++ } }
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      expect(writer.changed()).toBe(false)
      // Rows written as they were: an update, and an upsert of the same value.
      db.prepare('UPDATE blocks SET content = content, updated_at = updated_at WHERE id = ?').run(STEP)
      db.prepare('UPDATE placements SET position = position WHERE block_id = ?').run(STEP)
      expect(writer.changed()).toBe(false)
      // A day found asks for no save; a day made does.
      getOrCreateDate(ctx, 2026, 9, 30)
      expect(asked).toBe(0)
      expect(writer.changed()).toBe(false)
      getOrCreateDate(ctx, 2026, 10, 1)
      expect(asked).toBe(1)
      expect(writer.changed()).toBe(true)
      sameAsFull(db, writer.render())
      expect(writer.changed()).toBe(false)
      // A column changed is a change, as before.
      updateBlock(ctx, STEP, 'A step, retold', null)
      expect(writer.changed()).toBe(true)
      writer.render()
      // The tables read whole name no block, and still stale the file.
      db.prepare('UPDATE tag_properties SET required = 1 - required WHERE tag = ?').run('task')
      expect(writer.changed()).toBe(true)
      sameAsFull(db, writer.render())
      db.prepare('INSERT OR REPLACE INTO org_preamble (id, text) VALUES (1, ?)').run('#+TITLE: Notes')
      expect(writer.changed()).toBe(true)
      sameAsFull(db, writer.render())
      expect(writer.changed()).toBe(false)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('away from home (docs/plans/home-time-zone.md)', () => {
  it('500 steps with the workspace in Lisbon and the Mac on Cape Verde time, each save equal to a full render', async () => {
    const was = process.env['TZ']
    process.env['TZ'] = 'Atlantic/Cape_Verde'
    try {
      await withWorkspace(async (ctx, check) => {
        expect(readIndexZone(ctx.db)).toBe('Europe/Lisbon')
        const { ops, at, pick } = walkOps(ctx, seeded(0x5eed))
        for (at.n = 0; at.n < 500; at.n++) {
          if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
          try {
            pick(ops)()
          } catch {
            // A refused operation changes nothing.
          }
          check(`step ${at.n}`)
        }
      }, 'Europe/Lisbon')
    } finally {
      if (was === undefined) delete process.env['TZ']
      else process.env['TZ'] = was
    }
  }, 300_000)
})

// More walks, each from a seed of its own: `WRITER_SEEDS=20` runs twenty.
const SEEDS = Number(process.env['WRITER_SEEDS'] ?? 1)
const FIRST_SEED = Number(process.env['WRITER_SEED_FROM'] ?? 0)

describe('a save by heading (EA15b, docs/plans/ea15-the-budgets.md, part 1)', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => FIRST_SEED + i))('1,000 steps keeping one file, each other file started again from its text, each save equal to a full render (seed %i)', async seed => {
    await withWorkspace(
      async (ctx, check) => {
        const { ops, at, pick } = walkOps(ctx, seeded(0x15b + seed))
        for (at.n = 0; at.n < 1000; at.n++) {
          if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
          try {
            pick(ops)()
          } catch {
            // A refused operation changes nothing.
          }
          check(`step ${at.n}`)
        }
      },
      hostTimeZone(),
      1,
    )
  }, 300_000)

  it('a Tab in a page of 50,000 rows reads the rows it moved and the lists above them', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      const PAGE = 'bb000000-0000-4000-a000-000000000000'
      const row = (n: number) => `bb000000-0000-4000-a000-${(n + 1).toString(16).padStart(12, '0')}`
      const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-27 Sun 09:00]\n:END:\n`
      let text = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A page\n${drawer(PAGE)}`
      for (let i = 0; i < 50_000; i++) text += `**** Row ${i}\n${drawer(row(i))}`
      loadWorkspace(db, text)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      const writer = new OrgWriter(db, null, path => folder.get(path) ?? null)
      writer.install()
      const placement = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck()
      // Row n under row n - 1, its first child: the page's list and row n - 1's change.
      const tab = (n: number): RenderedOrg => {
        movePlacement(ctx, placement.get(row(n), PAGE) as string, row(n - 1), 'a0')
        const saved = writer.render()
        for (const [path, text] of saved.files) if (text !== null) folder.set(path, text)
        sameAsFull(db, saved)
        return saved
      }
      // Home's file, started from its text, then held. The rows read: Root's
      // six anchors, which the walk reads to find Home's file (Home among
      // them), the page and the two rows; none of the page's other rows.
      for (const saved of [tab(25_000), tab(30_000)]) {
        expect([...saved.files.keys()]).toEqual(['home.org'])
        expect(saved.rows).toBe(9)
      }
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }, 120_000)
})

describe("a rename's holders written in steps (EA15b part 2c)", () => {
  const NODE = 'cc000000-0000-4000-a000-000000000001'
  const FIELD = 'cc000000-0000-4000-a000-000000000002'
  const page = (m: number, n: number) => `cc000000-0000-4000-a${String(m).padStart(3, '0')}-${String(n).padStart(12, '0')}`
  const drawer = (id: string, created: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n${extra}:END:\n`
  const at = '[2026-01-05 Mon 09:00]'
  const BOARD = 'cc000000-0000-4000-a000-000000000003'
  /**
   * Phase 1 on Home; six months of Library pages, three a month, each naming
   * it in its field. With `board`, a row on Home holding each page again, as
   * a link line, and each page tagged: a tagged page keeps its heading in the
   * Library wherever else it is placed.
   */
  function source(board = false): string {
    // Named by values, it is filed in the Library too: its heading is in its month's file, December's.
    let text = `* Root\n${drawer(ROOT_BLOCK_ID, at)}** Home\n${drawer(HOME_BLOCK_ID, at)}*** Phase 1\n${drawer(NODE, '[2025-12-01 Mon 09:00]')}`
    if (board) {
      text += `*** Board\n${drawer(BOARD, at)}`
      for (let m = 1; m <= 6; m++) for (let n = 0; n < 3; n++) text += `**** [[id:${page(m, n)}][Page ${m}.${n}]]\n`
    }
    text += `** Library\n${drawer('00000000-0000-0000-0000-000000000002', at)}`
    for (let m = 1; m <= 6; m++) {
      for (let n = 0; n < 3; n++) {
        text += `*** Page ${m}.${n}${board ? '  :page:' : ''}\n${drawer(page(m, n), `[2026-0${m}-0${n + 1} Thu 10:00]`, `:fase: [[id:${NODE}][Phase 1]]\n`)}`
      }
    }
    return text + `** Properties\n${drawer('00000000-0000-0000-0000-000000000005', at)}*** fase\n${drawer(FIELD, at, ':TYPE: free\n')}`
  }

  it("writes the node's heading at once, then its holders' files four at a time; the list empties with the last, and a rename between starts again", () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source())
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      const writer = new OrgWriter(db, null, path => folder.get(path) ?? null)
      writer.install()
      const months = [1, 2, 3, 4, 5, 6].map(m => `library/2026-0${m}.org`)
      const behind = () => db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get() as number
      const named = (text: string) => (text.match(new RegExp(`\\[\\[id:${NODE}\\]\\[([^\\]]*)\\]\\]`, 'gu')) ?? []).map(l => l.slice(l.indexOf('][') + 2, -2))
      const land = (out: RenderedOrg) => {
        for (const [path, text] of out.files) if (text !== null) folder.set(path, text)
        writer.landed(out.labels)
        return [...out.files.keys()].sort()
      }

      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      expect(behind()).toBe(1)
      // The save writes the node's own files, its heading and its line on Home, and no holder's.
      const own = land(writer.render())
      expect(own.filter(path => months.includes(path))).toEqual([])
      expect([...folder.values()].some(text => text.includes('* Phase 1 — Local\n:PROPERTIES:'))).toBe(true)
      for (const path of months) expect(named(folder.get(path)!)).toEqual(['Phase 1', 'Phase 1', 'Phase 1'])
      expect(writer.labelsBehind()).toBe(true)

      // The first step: four months' pages, and the node stays listed.
      expect(writer.stepLabels()).toBe(true)
      expect(land(writer.render())).toEqual(months.slice(0, 4))
      for (const path of months.slice(0, 4)) expect(named(folder.get(path)!)).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      expect(behind()).toBe(1)

      // Renamed again between steps: the catch-up starts over for the new name.
      updateBlock(ctx, NODE, 'Phase 1 — Local single player', null)
      expect(land(writer.render())).toEqual(own)
      expect(writer.stepLabels()).toBe(true)
      expect(land(writer.render())).toEqual(months.slice(0, 4))
      expect(behind()).toBe(1)
      // The last step writes the last two months, and the node leaves the list as it lands.
      expect(writer.stepLabels()).toBe(true)
      const last = writer.render()
      expect(behind()).toBe(1)
      expect(land(last)).toEqual(months.slice(4))
      expect(behind()).toBe(0)
      expect(writer.stepLabels()).toBe(false)
      expect(writer.labelsBehind()).toBe(false)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, folder.get(path)!, text)

      // A step that lands after another rename leaves the node listed: its files took the name before.
      updateBlock(ctx, NODE, 'Phase 1', null)
      land(writer.render())
      expect(writer.stepLabels()).toBe(true)
      const first = writer.render()
      expect(writer.stepLabels()).toBe(true)
      const second = writer.render()
      updateBlock(ctx, NODE, 'Phase One', null)
      land(first)
      land(second)
      expect(behind()).toBe(1)
      land(writer.render())
      while (writer.stepLabels()) land(writer.render())
      expect(behind()).toBe(0)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up again`, folder.get(path)!, text)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // EA15b part 2d: a value's label is written in its holder's drawer, at its
  // heading. A step marked its holders as changed blocks, and every file a
  // holder is placed in rendered with it: 63 files for 3 written at 100k.
  it("a step renders only its holders' heading files, never a file they are placed in", () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source(true))
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      // Each page's heading is in its month's file, and its place under Board in Home's.
      expect(folder.get('library/2026-01.org')).toContain(`:ID: ${page(1, 0)}\n`)
      expect(db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(page(1, 0), BOARD)).toBe(1)
      expect(folder.get('home.org')).toContain(`** [[id:${page(1, 0)}]`)
      const writer = new OrgWriter(db, null, path => folder.get(path) ?? null)
      writer.install()
      const months = [1, 2, 3, 4, 5, 6].map(m => `library/2026-0${m}.org`)
      const land = (out: RenderedOrg) => {
        for (const [path, text] of out.files) if (text !== null) folder.set(path, text)
        writer.landed(out.labels)
        return [...out.files.keys()].sort()
      }
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      let steps = 0
      while (writer.stepLabels()) {
        const rendered = land(writer.render())
        expect(rendered.filter(path => !months.includes(path)), `step ${steps}`).toEqual([])
        expect(rendered.length, `step ${steps}`).toBeGreaterThan(0)
        steps++
      }
      expect(steps).toBe(2)
      expect(writer.labelsBehind()).toBe(false)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, folder.get(path)!, text)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('a full render writes every holder, and its landing empties the list', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source())
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      writer.reset('a test')
      const out = writer.render()
      expect(out.whole).toBe(true)
      sameAsFull(db, out)
      writer.landed(out.labels)
      expect(writer.labelsBehind()).toBe(false)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('a random walk over the same operations', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => FIRST_SEED + i))('2,000 steps, each save equal to a full render (seed %i)', async seed => {
    await withWorkspace(async (ctx, check) => {
      const { ops, at, pick, clipboardSteps } = walkOps(ctx, seeded(0x5eed + seed))
      for (at.n = 0; at.n < 2000; at.n++) {
        // A statement's native memory goes back when the process yields, as
        // the app does between requests; a loop that never yields keeps it.
        if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation (a move into its own subtree, a name taken)
          // changes nothing, or rolls back what it began.
        }
        check(`step ${at.n}`)
      }
      expect(clipboardSteps()).toBeGreaterThan(100)
      // The idle check rendered the files alone nearly always: on this seed's
      // walk; another may keep a shape no file alone holds (two years under
      // one heading) for hundreds of steps.
      if (seed === 0) expect(unscoped.whole).toBeLessThan(unscoped.checks / 20)
      // And the links table kept through all of it, as a parse of every text reads them (EA5).
      const links = linkRows(ctx.db)
      expect(links.table).toEqual(links.texts)
    })
  }, 300_000)
})
