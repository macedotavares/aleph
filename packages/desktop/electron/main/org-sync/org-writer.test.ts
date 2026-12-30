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
//
// A large save renders in the jobs process (EA15b part 3, `../save-job.ts`):
// one walk sends every save there, from what the writer hands over (`away`),
// and holds the folder to a full render as the others do.
import { linkRows } from '../../../test-support/link-rows.js'
import {
  DIRECTOR,
  DETAIL,
  FILM,
  MENTION,
  PERSON,
  PROJECT,
  DAY,
  DAY_ROW,
  MONTH,
  SOURCE,
  STEP,
  seeded,
  walkOps,
  type Check,
} from '../../../test-support/writer-workspace.js'
import { SCENARIOS, SHARED_SCENARIOS, THEIRS_SCENARIOS, withSharing } from '../../../test-support/shared-scenarios.js'
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { blobId, leftOut, readIndexZone, recordUnwritten, unwrittenBlocks, type Unwritten } from '../org-file-state.js'
import { addTag } from '../services/tag-edits.js'
import { setBlockNote, updateBlock } from '../services/block-edits.js'
import { addTagProperty, removeTagProperty } from '../services/tag-schema.js'
import { getOrCreateDate } from '../services/calendar-dates.js'
import { movePlacement } from '../services/placement-edits.js'
import { settleLabels } from '../services/labels.js'
import { trashBlock } from '../services/trash.js'
import type { Ctx } from '../services/context.js'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, ROOT_BLOCK_ID, joinFolder, libraryFile, serialize, serializeSubtree } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { TrashFile, unwrittenAfter, unwrittenBeside } from '../workspace-trash.js'
import { loadWorkspace } from './load.js'
import { OrgWriter, STEP_COSTS, planStep, type LabelStep, type RenderedOrg } from './org-writer.js'
import { SerializeModel, loadSerializeData } from './serialize-data.js'
import { renderFolder } from './sync.js'
import { IndexFiles, renderFiles } from './file-scope.js'
import { throughFolder } from './test-support.js'
import { runSaveJob } from '../save-job.js'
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
  const created = present(data.blocks.get(HOME_BLOCK_ID))[1]
  const blocks = new Map(data.blocks)
  blocks.set(ROOT_BLOCK_ID, ['Root', created, created])
  return serialize({ ...data, blocks })
}

/** Each file the render reached, against a full render's. */
function sameAsFull(db: Database, out: RenderedOrg): void {
  const full = renderFolder(db).files
  for (const [path, text] of out.files) expect(text, path).toBe(full.get(path) ?? null)
}

/**
 * A value's line naming a node by its label: a drawer's, `:key: [[id:…][label]]`,
 * or one in a Properties outline, `**** [[id:…][label]]` (docs/plans/fields-as-rows.md).
 */
const VALUE_LINE = /^(:[^\s:]+: |\*+ )\[\[id:([^\]]+)\]\[.*\]\]$/u

/**
 * The lines of `lines` that are a value's line in a Properties outline: a
 * heading's line there places nothing. With `depth` 1, the property
 * headings' lines instead, each one link to its definition
 * (docs/plans/leaner-files.md).
 */
function outlineValueLines(lines: readonly string[], depth = 2): Set<number> {
  const out = new Set<number>()
  const outlines: number[] = []
  let level = 0
  let headed = false
  for (let i = 0; i < lines.length; i++) {
    const stars = /^(\*+) /u.exec(present(lines[i]))
    if (stars !== null) {
      level = present(stars[1]).length
      headed = true
      while (outlines.length > 0 && present(outlines[outlines.length - 1]) >= level) outlines.pop()
      if (outlines.length > 0 && level === present(outlines[outlines.length - 1]) + depth) out.add(i)
      continue
    }
    if (lines[i] === ':ID: ' || present(lines[i]).startsWith(':ID: ')) headed = false
    if (lines[i] === ':KIND: properties' && headed) outlines.push(level)
  }
  return out
}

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
    const saved = present(folder.get(path))
    if (saved === text) continue
    const a = saved.split('\n')
    const b = text.split('\n')
    if (a.length !== b.length) same(`${label}: ${path} before the catch-up differs from a full render beyond its holders' labels`, saved, text)
    const values = outlineValueLines(b)
    const properties = outlineValueLines(b, 1)
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue
      const was = VALUE_LINE.exec(present(a[i]))
      const now = VALUE_LINE.exec(present(b[i]))
      const valueLine = was !== null && (present(was[1]).startsWith(':') || values.has(i))
      // A property heading's title, its definition renamed and listed: the
      // holders' headings catch up by steps (docs/plans/fields-as-rows.md, decision 7).
      const property = /^(\*+) /u.exec(present(a[i]))?.[1]
      const definition = b[i + 1] === ':PROPERTIES:' ? /^:PROPERTY: (\S+)$/u.exec(b[i + 2] ?? '')?.[1] : undefined
      if (property !== undefined && present(b[i]).startsWith(`${property} `) && a[i + 2] === b[i + 2] && definition !== undefined && behind.has(definition)) continue
      // The same, its heading one link to its definition (docs/plans/leaner-files.md).
      if (properties.has(i) && was !== null && now !== null && was[1] === now[1] && was[2] === now[2] && behind.has(present(now[2]))) continue
      if (!valueLine || now === null || present(was)[1] !== now[1] || present(was)[2] !== now[2] || !behind.has(present(present(was)[2]))) {
        expect.fail(`${label}: ${path} before the catch-up differs from a full render at line ${i + 1} beyond its holders' labels\n  saved: ${String(a[i])}\n  full:  ${String(b[i])}`)
      }
    }
  }
}

/** How often each file rendered alone (`renderFiles`, the idle check's) found a shape it can't scope. */
const unscoped = { checks: 0, whole: 0 }

/**
 * How often a check left a catch-up's steps rendered and not written, and how
 * many steps (EA15b part 2e); and the files the steps rendered by their pages
 * (E107, docs/plans/e107-catch-up-memory.md).
 */
const left = { checks: 0, steps: 0, pages: 0 }
/** The saves of a walk through the jobs process's render that it answered, and those the writer rendered whole (EA15b part 3). */
const away = { saves: 0, whole: 0 }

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
 * `count` steps of a walk's operations, `check` after each. A statement's native memory goes back when the process
 * yields, as the app does between requests; a loop that never yields keeps it. A refused operation (a move into its own
 * subtree, a name taken) changes nothing, or rolls back what it began.
 */
async function walkSteps(walk: Pick<ReturnType<typeof walkOps>, 'ops' | 'at' | 'pick'>, check: Check, count: number): Promise<void> {
  const { ops, at, pick } = walk
  for (at.n = 0; at.n < count; at.n++) {
    if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
    try {
      pick(ops)()
    } catch {
      // Refused: nothing changed.
    }
    check(`step ${at.n}`)
  }
}

/**
 * `fn` on SOURCE's workspace, its times read and written in `zone`, the
 * Mac's unless named. The writer keeps `held` files at most: each file it
 * lets go starts again from its text as the saves left it. With `job`, each
 * check's save renders as a large save does (EA15b part 3): the writer hands
 * over what it recorded, `runSaveJob` renders it over a connection of its
 * own, and its answer lands as the session lands it.
 */
async function withWorkspace(fn: (ctx: Ctx, check: Check) => void | Promise<void>, zone = hostTimeZone(), held?: number, job = false): Promise<void> {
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
    // A holder a step, so a rename a walk reaches takes several (EA15b part 2e).
    const writer = new OrgWriter(db, null, path => folder.get(path) ?? null, held, { costs: { ...STEP_COSTS, maxHolders: 1, firstHolders: 1 } })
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
    /** The checks that met a rename's catch-up due. */
    let due = 0
    /**
     * A render landed as the session lands a save: its files, their record,
     * the trash file and what the files leave out. `from` is a large save's
     * answer, whose trash file and record of what the files leave out the
     * jobs process made.
     */
    const land = (saved: RenderedOrg, from?: { trash: RenderedTrash; unwritten: Unwritten }) => {
      for (const [path, text] of saved.files) {
        if (text === null) folder.delete(path)
        else folder.set(path, String(text))
        record(path, text === null ? null : String(text))
      }
      if (saved.whole) {
        for (const path of [...folder.keys()]) {
          if (saved.files.has(path)) continue
          folder.delete(path)
          record(path, null)
        }
      }
      if (from !== undefined) {
        trashFile.take(from.trash)
        trash = from.trash
        recordUnwritten(db, from.unwritten)
      } else {
        const before = trash
        trash = trashFile.render(saved.carries, saved.touched)
        recordUnwritten(db, unwrittenAfter(db, saved, trash, before))
      }
      writer.landed(saved.labels)
    }
    const staging = join(dir, 'org-write')
    let jobs = 0
    /**
     * A save through the jobs process's render, landed: each file that
     * changed from the text the job staged, each other as the folder holds
     * it. One the writer renders whole, or whose files a render alone can't
     * scope, is rendered here, as the session renders it.
     */
    const saveAway = (): RenderedOrg => {
      const ask = writer.away()
      if (ask === null) {
        away.whole++
        const saved = writer.render()
        land(saved)
        return saved
      }
      const answer = runSaveJob({ kind: 'save', dir, staging, label: `j${++jobs}`, ...ask, writes: true })
      if (answer.files === null || answer.trash === null || answer.unwritten === null) {
        away.whole++
        writer.giveBack(ask)
        writer.reset("a file a render alone can't scope")
        const saved = writer.render()
        land(saved)
        return saved
      }
      away.saves++
      const staged = new Map(answer.staged?.files ?? [])
      const files = new Map<string, string | null>()
      for (const file of answer.files) {
        if (file.blob === null) files.set(file.path, null)
        else files.set(file.path, file.changed ? readFileSync(present(staged.get(file.path)), 'utf8') : present(folder.get(file.path)))
      }
      rmSync(staging, { recursive: true, force: true })
      const saved: RenderedOrg = {
        files,
        whole: false,
        carries: { has: () => false },
        asked: [],
        moved: [],
        full: null,
        read: 0,
        lists: 0,
        rendered: answer.rendered,
        rows: null,
        touched: { blocks: [], parents: [], globals: false },
        labels: [],
      }
      writer.tookAway(answer.keys)
      land(saved, { trash: answer.trash, unwritten: answer.unwritten })
      return saved
    }
    // The files the steps rendered by pages, counted at each check, so a walk's own count is in before its end.
    let pagesSeen = 0
    const countPages = () => {
      left.pages += writer.stepsBy.pages - pagesSeen
      pagesSeen = writer.stepsBy.pages
    }
    const check = (label: string) => {
      countPages()
      let saved: RenderedOrg
      if (job) saved = saveAway()
      else {
        saved = writer.render()
        land(saved)
      }
      // A rename's holders keep the old name until the catch-up writes
      // them (EA15b part 2c).
      behindOnly(label, db, folder)
      // Its steps render the holders into the writer's files, and a save
      // lands them (EA15b part 2e). Every other check that meets a catch-up
      // due leaves two steps rendered and not written, for the next write
      // and its save to meet; the rest run the steps to their end and land
      // them in one save.
      if (writer.labelsDue() && due++ % 2 === 0) {
        for (let n = 0; n < 2 && writer.stepLabels() !== null; n++) left.steps++
        left.checks++
        return
      }
      for (let step = 0; writer.stepLabels() !== null; step++) {
        if (step > 1000) expect.fail(`${label}: the catch-up doesn't end`)
      }
      if (writer.ahead()) land(writer.render())
      expect(db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get(), `${label}: renamed nodes left behind`).toBe(0)
      const full = renderFolder(db)
      const extra = [...folder.keys()].filter(path => !full.files.has(path))
      const missing = [...full.files.keys()].filter(path => !folder.has(path))
      expect({ extra, missing }, `${label}: the files, the save reaching ${[...saved.files.keys()].join(', ')}`).toEqual({ extra: [], missing: [] })
      for (const [path, text] of full.files) same(`${label}: ${path} as the saves left it differs from a full render`, present(folder.get(path)), text)
      same(`${label}: the files join into another text than the index's`, joinFolder(folder).text, whole(db))

      // The trash file from the saves' answers of what the files carry, and
      // the record of what they leave out, kept by the blocks each save asks
      // about again, as the session keeps them.
      const fullTrash = renderTrash(db, full.written)
      same(`${label}: the trash file from the save's answer`, present(trash).text, fullTrash.text)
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
        // In a Properties outline (docs/plans/fields-as-rows.md) a value's
        // line places nothing: its node lives elsewhere.
        let placing: string | null = null
        /** The levels of the Properties nodes the read stands in, innermost last. */
        const outlines: number[] = []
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
            level = present(stars[1]).length
            line = present(stars[2])
            while (outlines.length > 0 && present(outlines[outlines.length - 1]) >= level) outlines.pop()
            const inOutline = outlines.length > 0 && level <= present(outlines[outlines.length - 1]) + 2
            placing = inOutline ? null : (/^\[\[(?:id|ref):([^\]]+)\]\[[^\]]*\]\]$/u.exec(line)?.[1] ?? null)
            continue
          }
          if (l === ':KIND: properties' && line !== null) {
            outlines.push(level)
            continue
          }
          const id = /^:ID: (\S+)$/u.exec(l)
          if (id === null || line === null) continue
          if (where.headingFile(present(id[1])) !== path) {
            expect.fail(`${label}: the heading of ${String(id[1])} (${line}, level ${level}) is in ${path}, and the index names ${String(where.headingFile(present(id[1])))}`)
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
        for (const r of [0, 1, 2].map(k => present(rows[(steps * 7 + k * 31) % rows.length]))) {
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
    countPages()
    writer.uninstall()
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('a save that reads what changed writes what a full render writes', () => {
  for (const [name, run] of [...SCENARIOS, ...SHARED_SCENARIOS, ...THEIRS_SCENARIOS]) it(name, async () => { const before = unscoped.checks; await withWorkspace(run); expect(unscoped.checks, 'the scenario held its saves to a full render at least once').toBeGreaterThan(before) })
})

// docs/plans/leaner-files.md: a month and a day write their `:ID:` and no
// times, whatever a write on them sets.
describe('a day keeps its drawer with its id alone through a note set and cleared', () => {
  const month = (ctx: Ctx) => present(renderFolder(ctx.db).files.get('calendar/2026-09.org'))
  const day = `* 2026-09-30 Wednesday\n:PROPERTIES:\n:ID: ${DAY}\n:END:\n`

  it('a note on a day, set and cleared', () =>
    withWorkspace((ctx, check) => {
      expect(month(ctx)).toContain(`${day}** Something happened\n`)
      setBlockNote(ctx, DAY, 'A line on the day')
      check('a note on a day')
      expect(month(ctx)).toContain(`${day}A line on the day\n`)
      setBlockNote(ctx, DAY, '')
      check('the note cleared')
      expect(month(ctx)).toContain(`${day}** Something happened\n`)
      expect(month(ctx).startsWith(`:PROPERTIES:\n:ID: ${MONTH}\n:END:\n#+title: 2026-09 September\n`)).toBe(true)
    }))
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
          else folder.set(path, String(text))
        }
        writer.landed(out.labels)
      }
      const held = (label: string) => {
        const full = renderFolder(db).files
        expect([...folder.keys()].sort(), label).toEqual([...full.keys()].sort())
        for (const [path, text] of full) same(`${label}: ${path}`, present(folder.get(path)), text)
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
    const was = process.env.TZ
    process.env.TZ = 'Atlantic/Cape_Verde'
    try {
      await withWorkspace(async (ctx, check) => {
        expect({ indexZone: readIndexZone(ctx.db), clockMinutesBehindUtc: new Date(Date.UTC(2026, 8, 15, 9)).getTimezoneOffset() }).toEqual({ indexZone: 'Europe/Lisbon', clockMinutesBehindUtc: 60 })
        const { ops, at, pick } = walkOps(ctx, seeded(0x5eed))
        await walkSteps({ ops, at, pick }, check, 500)
      }, 'Europe/Lisbon')
    } finally {
      if (was === undefined) delete process.env.TZ
      else process.env.TZ = was
    }
  }, 300_000)
})

// More walks, each from a seed of its own: `WRITER_SEEDS=20` runs twenty.
const SEEDS = Number(process.env['WRITER_SEEDS'] ?? 1)
const FIRST_SEED = Number(process.env['WRITER_SEED_FROM'] ?? 0)

describe('a save by heading (EA15b, docs/plans/ea15-the-budgets.md, part 1)', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => FIRST_SEED + i))('1,000 steps keeping one file, each other file started again from its text, each save equal to a full render (seed %i)', async seed => {
    const before = unscoped.checks
    await withWorkspace(
      async (ctx, check) => {
        const walk = withSharing(ctx, walkOps(ctx, seeded(0x15b + seed))) // two nodes shared part-way, and words typed in their rows (SN1)
        expect(await walkSteps(walk, check, 1000).then(() => walk.shared()), 'the nodes the walk shared').toBe(2)
      },
      hostTimeZone(),
      1,
    )
    expect(unscoped.checks - before, 'the walk\'s steps were held to a full render').toBeGreaterThanOrEqual(1000)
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
        for (const [path, text] of saved.files) if (text !== null) folder.set(path, String(text))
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

  // EA15b part 4 (E50): a reload moves a file's copy to the file as found,
  // which is no render, so the save after it had no text to start from and
  // rendered the file whole. The writer takes the text first (`prime`).
  it('a file primed from the text its last save wrote renders the row written since, and reads no other', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      const PAGE = 'bc000000-0000-4000-a000-000000000000'
      const row = (n: number) => `bc000000-0000-4000-a000-${(n + 1).toString(16).padStart(12, '0')}`
      const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-27 Sun 09:00]\n:END:\n`
      let text = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A page\n${drawer(PAGE)}`
      for (let i = 0; i < 2_000; i++) text += `**** Row ${i}\n${drawer(row(i))}`
      loadWorkspace(db, text)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      const save = (writer: OrgWriter): RenderedOrg => {
        const saved = writer.render()
        for (const [path, text] of saved.files) if (text !== null) folder.set(path, String(text))
        sameAsFull(db, saved)
        expect([...saved.files.keys()]).toEqual(['home.org'])
        return saved
      }
      // No copy to start from, as after a reload: the file renders whole.
      const cold = new OrgWriter(db)
      cold.install()
      updateBlock(ctx, row(7), 'A word changed', null)
      expect(save(cold).rows).toBeGreaterThan(2_000)
      cold.uninstall()
      // Primed, it starts from the text given: the row and the headings above it.
      const writer = new OrgWriter(db)
      writer.install()
      const before = present(folder.get('home.org'))
      writer.prime(['home.org', 'tags.org'], path => (path === 'home.org' ? before : null))
      updateBlock(ctx, row(9), 'Another word changed', null)
      expect(save(writer).rows).toBeLessThan(20)
      // A file the writer holds is the newer: a text from before its render replaces nothing.
      writer.prime(['home.org'], () => before)
      updateBlock(ctx, row(11), 'A third', null)
      expect(save(writer).rows).toBeLessThan(20)
      writer.uninstall()
      // With a whole render owed, nothing is held: the render takes the folder.
      const owed = new OrgWriter(db, 'the index was built again')
      owed.install()
      owed.prime(['home.org'], () => before)
      updateBlock(ctx, row(13), 'A fourth', null)
      const whole = owed.render()
      expect(whole.whole).toBe(true)
      sameAsFull(db, whole)
      owed.uninstall()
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
        for (const [path, text] of out.files) if (text !== null) folder.set(path, String(text))
        writer.landed(out.labels)
        return [...out.files.keys()].sort()
      }

      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      expect(behind()).toBe(1)
      // The save writes the node's own files, its heading and its line on Home, and no holder's.
      const own = land(writer.render())
      expect(own.filter(path => months.includes(path))).toEqual([])
      expect([...folder.values()].some(text => text.includes('* Phase 1 — Local\n:PROPERTIES:'))).toBe(true)
      for (const path of months) expect(named(present(folder.get(path)))).toEqual(['Phase 1', 'Phase 1', 'Phase 1'])
      expect(writer.labelsBehind()).toBe(true)

      // The first step: four months' pages, and the node stays listed.
      expect(writer.stepLabels()).toBe('rendered')
      expect(land(writer.render())).toEqual(months.slice(0, 4))
      for (const path of months.slice(0, 4)) expect(named(present(folder.get(path)))).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      expect(behind()).toBe(1)

      // Renamed again between steps: the catch-up starts over for the new name.
      updateBlock(ctx, NODE, 'Phase 1 — Local single player', null)
      expect(land(writer.render())).toEqual(own)
      expect(writer.stepLabels()).toBe('rendered')
      expect(land(writer.render())).toEqual(months.slice(0, 4))
      expect(behind()).toBe(1)
      // The last step writes the last two months, and the node leaves the list as it lands.
      expect(writer.stepLabels()).toBe('rendered')
      const last = writer.render()
      expect(behind()).toBe(1)
      expect(land(last)).toEqual(months.slice(4))
      expect(behind()).toBe(0)
      expect(writer.stepLabels()).toBeNull()
      expect(writer.labelsBehind()).toBe(false)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)

      // A step that lands after another rename leaves the node listed: its files took the name before.
      updateBlock(ctx, NODE, 'Phase 1', null)
      land(writer.render())
      expect(writer.stepLabels()).toBe('rendered')
      const first = writer.render()
      expect(writer.stepLabels()).toBe('rendered')
      const second = writer.render()
      updateBlock(ctx, NODE, 'Phase One', null)
      land(first)
      land(second)
      expect(behind()).toBe(1)
      land(writer.render())
      while (writer.stepLabels()) land(writer.render())
      expect(behind()).toBe(0)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up again`, present(folder.get(path)), text)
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
        for (const [path, text] of out.files) if (text !== null) folder.set(path, String(text))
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
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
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

  // EA15b part 2e: a step renders its holders into the writer's files and
  // writes nothing; the next save takes every file the steps rendered, with
  // whatever the writes since changed.
  const MONTHS6 = [1, 2, 3, 4, 5, 6].map(m => `library/2026-0${m}.org`)
  const behindCount = (db: Database) => db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get() as number
  /** The 18-holder source, a month a step, each save landed by `land`; the writer keeps `held` files, and reads `large`'s file as 30 MB. */
  function monthly<T>(
    fn: (h: { db: Database; ctx: Ctx; folder: Map<string, string>; writer: OrgWriter; land: (out: RenderedOrg) => string[]; named: (path: string) => string[] }) => T,
    held?: number,
    large?: string,
  ): T {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source())
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      const writer = new OrgWriter(db, null, path => folder.get(path) ?? null, held, {
        costs: { ...STEP_COSTS, maxHolders: 3, maxFiles: 1 },
        ...(large === undefined ? {} : { sizeOf: (path: string) => (path === large ? 30 * 1_048_576 : 0) }),
      })
      writer.install()
      const land = (out: RenderedOrg) => {
        for (const [path, text] of out.files) if (text !== null) folder.set(path, String(text))
        writer.landed(out.labels)
        return [...out.files.keys()].sort()
      }
      const named = (path: string) => (present(folder.get(path)).match(new RegExp(`\\[\\[id:${NODE}\\]\\[([^\\]]*)\\]\\]`, 'gu')) ?? []).map(l => l.slice(l.indexOf('][') + 2, -2))
      try {
        return fn({ db, ctx, folder, writer, land, named })
      } finally {
        writer.uninstall()
      }
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('steps render and write nothing; one save lands every file they rendered, and the list empties with the last', () => {
    monthly(({ db, ctx, folder, writer, land, named }) => {
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      expect(writer.ahead()).toBe(false)
      for (let n = 0; n < 3; n++) expect(writer.stepLabels()).toBe('rendered')
      // Three months rendered, none written: the files keep the old name.
      for (const path of MONTHS6) expect(named(path)).toEqual(['Phase 1', 'Phase 1', 'Phase 1'])
      expect(writer.ahead()).toBe(true)
      expect(writer.aheadOf.files).toBe(3)
      expect(writer.changed()).toBe(false)
      expect(writer.labelsBehind()).toBe(true)
      const first = writer.render()
      expect(first.rendered).toBe(3)
      expect(land(first)).toEqual(MONTHS6.slice(0, 3))
      for (const path of MONTHS6.slice(0, 3)) expect(named(path)).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      for (const path of MONTHS6.slice(3)) expect(named(path)).toEqual(['Phase 1', 'Phase 1', 'Phase 1'])
      expect(writer.ahead()).toBe(false)
      expect(writer.aheadOf.files).toBe(0)
      expect(behindCount(db)).toBe(1)
      for (let n = 0; n < 3; n++) expect(writer.stepLabels()).toBe('rendered')
      // Every holder is rendered: no step is left, and the node stays listed until the save lands.
      expect(writer.stepLabels()).toBeNull()
      expect(writer.ahead()).toBe(true)
      expect(behindCount(db)).toBe(1)
      expect(land(writer.render())).toEqual(MONTHS6.slice(3))
      expect(behindCount(db)).toBe(0)
      expect(writer.labelsBehind()).toBe(false)
      expect(writer.stepLabels()).toBeNull()
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
    })
  })

  it('a write between steps is rendered with them', () => {
    monthly(({ db, ctx, folder, writer, land, named }) => {
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      for (let n = 0; n < 2; n++) expect(writer.stepLabels()).toBe('rendered')
      // A holder a step rendered, typed in, and a row of a file no step reached.
      updateBlock(ctx, page(1, 0), 'Page 1.0, typed', null)
      updateBlock(ctx, page(5, 1), 'Page 5.1, typed', null)
      expect(land(writer.render())).toEqual([MONTHS6[0], MONTHS6[1], MONTHS6[4]])
      expect(folder.get(present(MONTHS6[0]))).toContain('* Page 1.0, typed\n')
      expect(named(present(MONTHS6[0]))).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      expect(named(present(MONTHS6[1]))).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      // May's holders are still behind. Its typed row is written with the
      // name, as any row rendered now is, and the others keep the old one.
      expect(folder.get(present(MONTHS6[4]))).toContain('* Page 5.1, typed\n')
      expect(named(present(MONTHS6[4]))).toEqual(['Phase 1', 'Phase 1 — Local', 'Phase 1'])
      behindOnly('after a write between steps', db, folder)
      while (writer.stepLabels() !== null);
      land(writer.render())
      expect(behindCount(db)).toBe(0)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
    })
  })

  it('keeps every file a step rendered until its save, whatever the bound', () => {
    monthly(({ db, ctx, folder, writer, land, named }) => {
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      while (writer.stepLabels() !== null);
      expect(writer.aheadOf.files).toBe(6)
      // One file held at most: the six wait for their save all the same.
      expect(land(writer.render())).toEqual(MONTHS6)
      for (const path of MONTHS6) expect(named(path)).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      expect(behindCount(db)).toBe(0)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
    }, 1)
  })

  it('a rename between steps', () => {
    monthly(({ db, ctx, folder, writer, land, named }) => {
      const names = () => db.prepare('SELECT name FROM labels_behind_names WHERE id = ? ORDER BY name').pluck().all(NODE)
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      for (let n = 0; n < 2; n++) expect(writer.stepLabels()).toBe('rendered')
      updateBlock(ctx, NODE, 'Phase One', null)
      land(writer.render())
      // January took the name the steps rendered, March keeps the old one;
      // the node stays listed, with every name a file may hold.
      expect(named(present(MONTHS6[0]))).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
      expect(named(present(MONTHS6[2]))).toEqual(['Phase 1', 'Phase 1', 'Phase 1'])
      expect(behindCount(db)).toBe(1)
      expect(names()).toEqual(['Phase 1', 'Phase 1 — Local', 'Phase One'])
      behindOnly('after a rename between steps', db, folder)
      // The steps start again for the new name: six more, and one save.
      let steps = 0
      while (writer.stepLabels() !== null) steps++
      expect(steps).toBe(6)
      land(writer.render())
      expect(behindCount(db)).toBe(0)
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up again`, present(folder.get(path)), text)
    })
  })

  it('a step records the name it renders, whatever save came before it', () => {
    monthly(({ db, ctx, writer }) => {
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      // No render between the rename and the step.
      expect(writer.stepLabels()).toBe('rendered')
      expect(db.prepare('SELECT name FROM labels_behind_names WHERE id = ? ORDER BY name').pluck().all(NODE)).toEqual(['Phase 1', 'Phase 1 — Local'])
    })
  })

  // A large file is read and cut before any step renders it, and the cut file
  // kept for that step, whatever the bound on kept files (part 2e, 2026-11-21);
  // since E107 (decision 4) the small files ahead land before it is read.
  it.each([
    ['four small months landed, the writer keeping four, and the fifth large', undefined, 4],
    ['two small months landed, the writer keeping two, and the third large', 2, 2],
  ] as const)('a large file read and cut once the files ahead land is rendered by the next step: %s', (_name, held, ahead) => {
    monthly(
      ({ db, ctx, folder, writer, land, named }) => {
        updateBlock(ctx, NODE, 'Phase 1 — Local', null)
        land(writer.render())
        const kinds: Array<LabelStep | null> = []
        for (let n = 0; n < 30 && kinds[kinds.length - 1] !== null; n++) {
          kinds.push(writer.stepLabels())
          if (kinds[kinds.length - 1] === 'landing') land(writer.render())
        }
        // The small months first, landed; then the large one, read and cut with nothing ahead.
        expect(kinds).toEqual([...Array.from({ length: 5 }, () => 'rendered'), 'landing', 'read', 'primed', 'rendered', null])
        // Every holder is rendered, and only the large month's are not written.
        expect(writer.aheadOf.files).toBe(1)
        for (const path of MONTHS6) expect(named(path)).toEqual(Array.from({ length: 3 }, () => (path === MONTHS6[ahead] ? 'Phase 1' : 'Phase 1 — Local')))
        expect(land(writer.render())).toEqual([MONTHS6[ahead]])
        for (const path of MONTHS6) expect(named(path)).toEqual(['Phase 1 — Local', 'Phase 1 — Local', 'Phase 1 — Local'])
        expect(behindCount(db)).toBe(0)
        for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
      },
      held,
      MONTHS6[ahead],
    )
  })

  // EA15b part 2d: the holders are read in chunks over steps and taken in
  // order of making; a large file the writer doesn't hold is read in one
  // step and cut in the next, before any step renders it.
  const SMALL = { ...STEP_COSTS, gatherChunk: 4, gatherRows: 8, gatherInline: 4 }
  const MARCH = 'library/2026-03.org'
  /** The 18-holder source with March's file counted as 30 MB; `step` takes a step and lands it when it rendered. */
  function sized<T>(
    fn: (h: { db: Database; ctx: Ctx; folder: Map<string, string>; writer: OrgWriter; step: () => { kind: LabelStep | null; files: string[] }; land: (out: RenderedOrg) => string[] }) => T,
    text = source(),
  ): T {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, text)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const folder = new Map<string, string>(renderFolder(db).files)
      const writer = new OrgWriter(db, null, path => folder.get(path) ?? null, undefined, {
        costs: SMALL,
        sizeOf: path => (path === MARCH ? 30 * 1_048_576 : 0),
      })
      writer.install()
      const land = (out: RenderedOrg) => {
        for (const [path, text] of out.files) if (text !== null) folder.set(path, String(text))
        writer.landed(out.labels)
        return [...out.files.keys()].sort()
      }
      const step = () => {
        const kind = writer.stepLabels()
        return { kind, files: kind === 'rendered' || kind === 'landing' ? land(writer.render()) : [] }
      }
      try {
        return fn({ db, ctx, folder, writer, step, land })
      } finally {
        writer.uninstall()
      }
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it("gathers the holders over steps, and reads and cuts a large file's copy before the step that renders it", () => {
    sized(({ db, ctx, folder, writer, step, land }) => {
      const months = [1, 2, 3, 4, 5, 6].map(m => `library/2026-0${m}.org`)
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      const steps: Array<{ kind: LabelStep | null; files: string[] }> = []
      for (let n = 0; n < 20; n++) {
        const taken = step()
        steps.push(taken)
        if (taken.kind === null) break
      }
      // The holders' files found in a step of their own, the small months
      // rendered first, four files a step, then March, the large one, alone
      // (E107).
      expect(steps.map(s => s.kind)).toEqual(['gathered', 'gathered', 'gathered', 'rendered', 'rendered', 'read', 'primed', 'rendered', null])
      expect(steps.filter(s => s.kind === 'rendered').map(s => s.files)).toEqual([[months[0], months[1], months[3], months[4]], [months[5]], [MARCH]])
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
      expect(db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get()).toBe(0)
    })
  })

  it('a save between the read of a large file and its cut makes the step read it again', () => {
    sized(({ db, ctx, folder, writer, step, land }) => {
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      let kind: LabelStep | null
      let guard = 0
      do kind = step().kind
      while (kind !== 'read' && kind !== null && ++guard < 20)
      expect(kind).toBe('read')
      // A row of another file changed and saved: the copy read ahead is dropped with any save.
      updateBlock(ctx, page(4, 1), 'Page 4.1, typed between', null)
      expect(land(writer.render())).toEqual(['library/2026-04.org'])
      expect(step().kind).toBe('read')
      expect(step().kind).toBe('primed')
      // A write between the cut and the step that renders it is heard by the file now held.
      updateBlock(ctx, page(3, 2), 'Page 3.2, typed after the cut', null)
      for (guard = 0; step().kind !== null && guard < 20; guard++);
      expect(writer.labelsBehind()).toBe(false)
      land(writer.render())
      expect(folder.get(MARCH)).toContain('Page 3.2, typed after the cut')
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
    })
  })

  it('a save of the large file itself between its read and its cut leaves it held: the step marks it', () => {
    sized(({ db, ctx, folder, writer, step, land }) => {
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      let kind: LabelStep | null
      let guard = 0
      do kind = step().kind
      while (kind !== 'read' && kind !== null && ++guard < 20)
      expect(kind).toBe('read')
      // A row of March's file changed and saved: the copy read ahead is from before it.
      updateBlock(ctx, page(3, 1), 'Page 3.1, typed between', null)
      expect(land(writer.render())).toContain(MARCH)
      expect(folder.get(MARCH)).toContain('Page 3.1, typed between')
      // That save rendered March from its copy and holds it: the step marks it with no read of its own.
      expect(step()).toEqual({ kind: 'rendered', files: [MARCH] })
      // A write before the next step is heard by the file now held.
      updateBlock(ctx, page(3, 2), 'Page 3.2, typed after the cut', null)
      for (guard = 0; step().kind !== null && guard < 20; guard++);
      expect(writer.labelsBehind()).toBe(false)
      land(writer.render())
      expect(folder.get(MARCH)).toContain('Page 3.2, typed after the cut')
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
    })
  })

  // A step that returns `'read'` or `'primed'` for one node drops a node it
  // found finished before it, one whose holders no file writes: that node
  // is found finished again at each step, and leaves the list with the
  // first step that marks.
  it('a node whose holders are all in the trash, listed before one with a large file, leaves the list with the first step that marks', () => {
    const OTHER = 'cc000000-0000-4000-a000-000000000005'
    const TRASHED = 'cc000000-0000-4000-a000-000000000006'
    const text = source().replace(
      '** Library\n',
      `*** Other\n${drawer(OTHER, '[2025-12-02 Tue 09:00]')}*** A row for the trash\n${drawer(TRASHED, at, `:fase: [[id:${OTHER}][Other]]\n`)}** Library\n`,
    )
    sized(({ db, ctx, folder, writer, step, land }) => {
      const listed = () => db.prepare('SELECT id FROM labels_behind ORDER BY rowid').pluck().all()
      trashBlock(ctx, TRASHED)
      land(writer.render())
      // Other is listed first, its typing still going; then Phase 1, whose steps reach March's read.
      updateBlock(ctx, OTHER, 'Other, renamed', null, { labels: 'later' })
      updateBlock(ctx, NODE, 'Phase 1 — Local', null)
      land(writer.render())
      expect(listed()).toEqual([OTHER, NODE])
      expect([step().kind, step().kind, step().kind]).toEqual(['gathered', 'gathered', 'gathered'])
      // The small months first (E107), March, the large one, after them.
      const months = [1, 2, 4, 5, 6].map(m => `library/2026-0${m}.org`)
      expect(step()).toEqual({ kind: 'rendered', files: months.slice(0, 4) })
      expect(step()).toEqual({ kind: 'rendered', files: months.slice(4) })
      // Other's edit ends: it is due, before Phase 1, and none of its holders is in a file.
      settleLabels(ctx, OTHER)
      land(writer.render())
      expect(listed()).toEqual([OTHER, NODE])
      expect(step().kind).toBe('read')
      expect(listed()).toEqual([OTHER, NODE])
      expect(step().kind).toBe('primed')
      expect(listed()).toEqual([OTHER, NODE])
      expect(step()).toEqual({ kind: 'rendered', files: [MARCH] })
      expect(listed()).toEqual([])
      expect(step().kind).toBe(null)
      expect(listed()).toEqual([])
      for (const [path, text] of renderFolder(db).files) same(`${path} once caught up`, present(folder.get(path)), text)
    }, text)
  })
})

describe("a step's plan (EA15b part 2d)", () => {
  const MB = (mb: number, held: boolean) => () => ({ mb, held })
  const holders = (n: number, file: string | null = 'a.org') => Array.from({ length: n }, (_, i) => ({ holder: `h${i}`, file }))
  const marked = (plan: ReturnType<typeof planStep>) => (plan.kind === 'mark' ? [...plan.byFile.values()].reduce((n, ids) => n + ids.length, 0) : -1)

  it('a held file of 21.6 MB takes 73 holders', () => {
    const plan = planStep(holders(1_000), MB(21.6, true), STEP_COSTS)
    expect(plan.kind).toBe('mark')
    expect(marked(plan)).toBe(73)
    expect(plan.kind === 'mark' && plan.taken).toBe(73)
  })

  it("a file of 21.6 MB the writer doesn't hold is read and cut first", () => {
    expect(planStep(holders(1_000), MB(21.6, false), STEP_COSTS)).toEqual({ kind: 'prime', path: 'a.org' })
  })

  it('a held file of 30 MB, whose render alone passes the target, takes 250', () => {
    expect(marked(planStep(holders(1_000), MB(30, true), STEP_COSTS))).toBe(250)
  })

  it('a second file whose read, cut and render would pass the target ends the step before it', () => {
    const next = [...holders(10, 'small.org'), ...holders(10, 'large.org')]
    const plan = planStep(next, path => ({ mb: path === 'large.org' ? 10 : 0, held: false }), STEP_COSTS)
    expect(plan).toEqual({ kind: 'mark', byFile: new Map([['small.org', next.slice(0, 10).map(h => h.holder)]]), taken: 10 })
  })

  it('six files of 0 MB stop at four', () => {
    const next = Array.from({ length: 12 }, (_, i) => ({ holder: `h${i}`, file: `f${i >> 1}.org` }))
    const plan = planStep(next, MB(0, false), STEP_COSTS)
    expect(plan.kind === 'mark' && [...plan.byFile.keys()]).toEqual(['f0.org', 'f1.org', 'f2.org', 'f3.org'])
    expect(plan.kind === 'mark' && plan.taken).toBe(8)
  })

  // EA15b part 2e: each file a step renders costs 5 ms, whatever its size.
  it('four files of 0 MB, 100 holders each, end the step in the third', () => {
    const next = Array.from({ length: 400 }, (_, i) => ({ holder: `h${i}`, file: `f${Math.floor(i / 100)}.org` }))
    const plan = planStep(next, MB(0, true), STEP_COSTS)
    expect(plan.kind === 'mark' && [...plan.byFile].map(([path, ids]) => [path, ids.length])).toEqual([
      ['f0.org', 100],
      ['f1.org', 100],
      ['f2.org', 18],
    ])
  })

  it('holders no file writes are counted as taken', () => {
    const next = [...holders(3, null), ...holders(2), ...holders(4, null)]
    const plan = planStep(next, MB(0, true), STEP_COSTS)
    expect(marked(plan)).toBe(2)
    expect(plan.kind === 'mark' && plan.taken).toBe(9)
  })

  // E107: a step renders a held Library month's holders' pages alone, whatever its size.
  it('a held Library month of 160 MB takes 250 holders', () => {
    expect(marked(planStep(holders(1_000, 'library/2026-10.org'), () => ({ mb: 160, held: true, byPages: true }), STEP_COSTS))).toBe(250)
  })

  it("a file of 1.4 MB the writer doesn't hold takes 250", () => {
    expect(marked(planStep(holders(1_000), MB(1.4, false), STEP_COSTS))).toBe(250)
  })

  it('an empty list gives a mark with nothing taken', () => {
    expect(planStep([], MB(0, true), STEP_COSTS)).toEqual({ kind: 'mark', byFile: new Map(), taken: 0 })
  })
})

describe('a random walk over the same operations', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => FIRST_SEED + i))('2,000 steps, each save equal to a full render (seed %i)', async seed => {
    await withWorkspace(async (ctx, check) => {
      const { ops, at, pick, clipboardSteps } = walkOps(ctx, seeded(0x5eed + seed))
      await walkSteps({ ops, at, pick }, check, 2000)
      expect(clipboardSteps()).toBeGreaterThan(100)
      // Some checks left a catch-up's steps rendered and not written, for
      // the walk's next write and its save to meet (EA15b part 2e).
      expect(seed !== 0 || left.checks > 0, 'some checks left a catch-up rendered').toBe(true)
      // And some of them rendered a Library month by its pages (E107).
      expect(seed !== 0 || left.pages > 0, 'some checks rendered a month by its pages').toBe(true)
      // The idle check rendered the files alone nearly always: on this seed's
      // walk; another may keep a shape no file alone holds (two years under
      // one heading) for hundreds of steps.
      expect(seed !== 0 || unscoped.whole < unscoped.checks / 20, 'the idle check rendered the files alone nearly always').toBe(true)
      // And the links table kept through all of it, as a parse of every text reads them (EA5).
      const links = linkRows(ctx.db)
      expect(links.table).toEqual(links.texts)
    })
  }, 600_000)
})

// EA15b part 3 (docs/plans/ea15-the-budgets.md, decisions 21 to 27): a save
// that names many blocks or reaches many files renders in the jobs process,
// from what the writer's triggers recorded.
describe('a large save, handed over (EA15b part 3)', () => {
  it('2,000 steps on seed 1, every save rendered as the jobs process renders it, each equal to a full render', async () => {
    const before = { ...away }
    await withWorkspace(
      async (ctx, check) => {
        const { ops, at, pick } = walkOps(ctx, seeded(0x5eed + 1))
        await walkSteps({ ops, at, pick }, check, 2000)
      },
      hostTimeZone(),
      undefined,
      true,
    )
    // The job answered nearly every save: the rest took the folder whole on the main process.
    const saves = away.saves - before.saves
    const whole = away.whole - before.whole
    expect(saves + whole).toBe(2000)
    expect(whole).toBeLessThan(saves / 10)
  }, 600_000)

  /** SOURCE loaded, a writer recording, and `fn` after its first render. */
  function withWriter(fn: (ctx: Ctx, writer: OrgWriter) => void): void {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      fn({ db, requestOrgSync: () => {} }, writer)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('given back after it was handed over, the next render gives the files a render alone gives', () => {
    // The clock held: both indexes write the same times.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
    try {
      const writes = (ctx: Ctx) => {
        updateBlock(ctx, STEP, 'A first step', null)
        movePlacement(ctx, ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(STEP, PROJECT) as string, HOME_BLOCK_ID, 'a0')
        trashBlock(ctx, MENTION)
        updateBlock(ctx, DAY_ROW, 'Something else happened', null)
      }
      // A value typed whole on a drawer line, as the fixture's film holds one,
      // takes an id each load makes (load.ts), which the Properties outline
      // writes (docs/plans/fields-as-rows.md): two sessions' differ, so each
      // is read in the order it first appears.
      const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu
      const known = new Set(SOURCE.match(UUID) ?? [])
      const settled = (text: string | null) => {
        if (text === null) return text
        const made = new Map<string, string>()
        return text.replace(UUID, id => (known.has(id) ? id : (made.get(id) ?? (made.set(id, `made-${made.size}`), `made-${made.size - 1}`))))
      }
      const rendered = (out: RenderedOrg) => ({
        files: [...out.files].map(([path, text]) => [path, settled(text === null ? null : String(text))] as const).sort(([a], [b]) => (a < b ? -1 : 1)),
        asked: [...(out.asked ?? [])].sort(),
        moved: [...out.moved].sort(),
        touched: out.touched,
      })
      let alone: ReturnType<typeof rendered> | null = null
      withWriter((ctx, writer) => {
        writes(ctx)
        const out = writer.render()
        sameAsFull(ctx.db, out)
        expect(out.files.has('home.org') && out.files.has('calendar/2026-09.org')).toBe(true)
        alone = rendered(out)
      })
      withWriter((ctx, writer) => {
        writes(ctx)
        expect(writer.waiting()).toBeGreaterThan(0)
        const ask = present(writer.away())
        // Handed over: the writer holds nothing of it.
        expect(writer.waiting()).toBe(0)
        expect(writer.changed()).toBe(false)
        expect(ask.forced).toEqual([])
        writer.giveBack(ask)
        expect(writer.changed()).toBe(true)
        const out = writer.render()
        sameAsFull(ctx.db, out)
        expect(rendered(out)).toEqual(alone)

        // A file the save takes whatever the writes reached, and the trash
        // file with it (`touch`): handed over as a table read whole is, and
        // taken again after it comes back.
        writer.touch(['tags.org'])
        const forced = present(writer.away())
        expect(forced.forced).toEqual(['tags.org'])
        expect(forced.recorded.globals).toBe(true)
        expect(writer.changed()).toBe(false)
        writer.giveBack(forced)
        const again = writer.render()
        expect(again.files.has('tags.org')).toBe(true)
        expect(again.touched.globals).toBe(true)
        sameAsFull(ctx.db, again)
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('a render past its bounds renders nothing and keeps what it drained; the render after it gives the same files', () => {
    withWriter((ctx, writer) => {
      // Home's file and a month of the Calendar's.
      updateBlock(ctx, STEP, 'A first step', null)
      updateBlock(ctx, DAY_ROW, 'Something else happened', null)
      const waiting = writer.waiting()
      // More files than the bound allows.
      expect(writer.render({ files: 1, bytes: Infinity })).toBeNull()
      expect(writer.waiting()).toBe(waiting)
      // Several files whose recorded sizes pass the bytes; one file alone never does.
      expect(writer.render({ files: 100, bytes: -1 })).toBeNull()
      expect(writer.waiting()).toBe(waiting)
      const out = present(writer.render({ files: 100, bytes: Infinity }))
      expect(out).not.toBeNull()
      expect(out.files.size).toBeGreaterThan(1)
      sameAsFull(ctx.db, out)
      updateBlock(ctx, STEP, 'A step, typed again', null)
      const one = present(writer.render({ files: 1, bytes: -1 }))
      expect([...one.files.keys()]).toEqual(['home.org'])
      sameAsFull(ctx.db, one)
    })
  })

  it("a page's month from before the save handed over stays the one its file is asked about, whatever moved its time since", () => {
    withWriter((ctx, writer) => {
      const { db } = ctx
      const zone = readIndexZone(db)
      // A tagged row is the Library's, in the file of the month it was made.
      addTag(ctx, PERSON, 'task')
      writer.render()
      const made = db.prepare('SELECT created_at FROM blocks WHERE id = ?').pluck().get(PERSON) as number
      const month = 31 * 24 * 3_600_000
      const was = libraryFile(made, zone)
      expect(new IndexFiles(db).headingFile(PERSON)).toBe(was)
      // Its time moved a month on: its file is the next month's, and the save is handed over.
      db.prepare('UPDATE blocks SET created_at = ? WHERE id = ?').run(made + month, PERSON)
      const ask = present(writer.away())
      expect(ask.recorded.redated).toEqual([{ id: PERSON, was: made }])
      // Moved again before that save landed, and the save stopped: its record comes back.
      db.prepare('UPDATE blocks SET created_at = ? WHERE id = ?').run(made + 2 * month, PERSON)
      writer.giveBack(ask)
      const out = writer.render()
      // The file the folder holds it in is the first month's: it is rendered, without the page.
      expect(out.files.has(was)).toBe(true)
      expect(out.files.get(was) ?? '').not.toContain(PERSON)
      expect(out.files.get(libraryFile(made + 2 * month, zone))).toContain(`:ID: ${PERSON}`)
      sameAsFull(db, out)
    })
  })
})
