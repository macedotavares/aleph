// The snapshot's and a capture's formats (docs/formats/snapshot-and-captures.md),
// which a port to another phone reads and writes by: the snapshot the desktop
// builds from the load version's corpus, every kind of heading it holds,
// stands to `snapshotProblems`, and the capture the phone writes to
// `captureProblems`.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { GraphSnapshot, SnapshotFormula, SnapshotInline } from '@aleph/shared'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Database } from 'better-sqlite3'
import { captureProblems, hostTimeZone, present, snapshotProblems, SNAPSHOT_VERSION } from '@aleph/shared'
import { openWorkspaceIndex } from '../open-workspace.js'
import { loadWorkspace } from './load.js'
import { buildSnapshot } from './snapshot.js'
import { loadSerializeData } from './serialize-data.js'
import { corpusText, writeFolderText } from './test-support.js'
import { SnapshotWriter } from './snapshot.js'
import { snapshotsHere, startSnapshotThread } from './snapshot-builds.js'
import { ComputedReads } from './snapshot-computed.js'
import { DB_FILENAME } from '../db/index.js'
import { FormulaKeeper } from '../services/formula-kept.js'
import type { Ctx } from '../services/context.js'
import { INV1, INV2, INVOICES, LIST, LOOSE, NOTE1, TOTAL, id } from '../../../test-support/invoice-workspace.js'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('the formats a port reads and writes', () => {
  it('the snapshot built from the corpus is the format the document names', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-format-'))
    dirs.push(root)
    const folder = join(root, 'w')
    writeFolderText(folder, corpusText())
    const opened = openWorkspaceIndex(join(root, 'index'), folder, {
      load: (db: Database, content: string, trash: string) => {
        loadWorkspace(db, content, { trash })
      },
      loadVersion: 'b',
      zone: hostTimeZone(),
    })
    if (!opened.ok) throw opened.error
    try {
      const snapshot = buildSnapshot({ db: opened.db, requestOrgSync: () => {} }, loadSerializeData(opened.db))
      expect(snapshot).not.toBeNull()
      expect(present(snapshot).version).toBe(SNAPSHOT_VERSION)
      expect(Object.keys(present(snapshot).nodes).length).toBeGreaterThan(20)
      expect(snapshotProblems(JSON.parse(JSON.stringify(snapshot)))).toEqual([])
      // The corpus's Project has an icon and a cover (docs/plans/page-icons-and-covers.md).
      expect(present(snapshot).nodes['fd000000-0000-4000-a000-000000000001']).toMatchObject({ icon: '🧭', cover: 'assets/ridge-at-dawn.jpg' })
      expect(snapshotProblems({ ...snapshot, version: 2 })).toEqual(['version is 2, not 1'])
    } finally {
      opened.db.close()
    }
  })

  it('the fixture the phones read holds no problem, formula rows included', () => {
    const fixture = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../shared/fixtures/snapshot.json'), 'utf8')) as {
      nodes: Record<string, { kind?: string; formula?: unknown }>
    }
    expect(snapshotProblems(fixture)).toEqual([])
    const formulas = Object.values(fixture.nodes).filter((n) => n.kind === 'formula')
    expect(formulas.length).toBeGreaterThanOrEqual(7)
    expect(formulas.every((n) => n.formula !== undefined)).toBe(true)
  })

  it('a formula field of the wrong shape is named', () => {
    const base = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../shared/fixtures/snapshot.json'), 'utf8')) as {
      nodes: Record<string, unknown>
    }
    const id = Object.keys(base.nodes).find((k) => (base.nodes[k] as { kind?: string }).kind === 'formula') ?? ''
    const problems = (formula: unknown): string[] => snapshotProblems({ ...base, nodes: { ...base.nodes, [id]: { ...(base.nodes[id] as object), formula } } })
    const at = `nodes.${id}.formula`
    expect(problems('965')).toEqual([`${at} is not an object`])
    expect(problems({ value: 965 })).toEqual([`${at}.value is not a string`])
    expect(problems({ name: 3, value: '1' })).toEqual([`${at}.name is not a string`])
    expect(problems({ error: { token: '#REF!' } })).toEqual([`${at}.error has no token and words`])
    expect(problems({ value: '1', error: { token: '#REF!', words: 'x' } })).toEqual([`${at} has both a value and an error`])
    expect(problems({ name: 'Rent' })).toEqual([`${at} has neither a value nor an error`])
    expect(problems({ name: 'Rent', value: '800' })).toEqual([])
  })

  it('a capture the phone writes is the format the document names, its example among them', () => {
    const doc = readFileSync(resolve(import.meta.dirname, '../../../../../docs/formats/snapshot-and-captures.md'), 'utf8')
    const example = /```json capture\n([\s\S]*?)```/.exec(doc)?.[1]
    expect(example).toBeDefined()
    expect(captureProblems(JSON.parse(present(example)))).toEqual([])
    expect(captureProblems({ version: 1, day: '2026-02-30', draft: {} })).not.toEqual([])
  })
})

// A property set by a formula on the phone (FX4 2.16): each node of the
// snapshot that has it carries the value the Mac worked out, as a field whose
// one value is the text the Mac shows; what a node held before Set by became
// Formula is left out; a formula value's node carries its result. A node
// carrying a tag that binds the property reads it from the keeper's column
// across the tag (step 11); one holding a row of it alone is worked out
// alone. The values cross to the snapshot's thread as a column a property,
// and a write with no time to wait reads the columns as they stand.
describe('a property set by a formula in the snapshot', () => {
  /** The invoices' workspace opened, its keeper's values worked out: Invoice 1 holding the Total of 99 it held before Total was set by a formula, and Loose, which carries no tag, a row of Total too. */
  async function invoices(): Promise<{ folder: string; index: string; db: Database; ctx: Ctx; keeper: FormulaKeeper }> {
    const root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-computed-'))
    dirs.push(root)
    const folder = join(root, 'w')
    const held = `****** [[id:${TOTAL}][Total]]\n******* 99\n:PROPERTIES:\n:ID: ${id(34)}\n:END:\n`
    const at = INVOICES.indexOf('****** [[id:')
    const alone = `***** [[id:${TOTAL}][Total]]\n****** 5\n:PROPERTIES:\n:ID: ${id(35)}\n:END:\n`
    const loose = INVOICES.indexOf('\n***** [[id:') + 1
    writeFolderText(folder, INVOICES.slice(0, at) + held + INVOICES.slice(at, loose) + alone + INVOICES.slice(loose))
    const opened = openWorkspaceIndex(join(root, 'index'), folder, {
      load: (db: Database, content: string, trash: string) => {
        loadWorkspace(db, content, { trash })
      },
      loadVersion: 'b',
      zone: hostTimeZone(),
    })
    if (!opened.ok) throw opened.error
    const keeper = new FormulaKeeper()
    const ctx: Ctx = { db: opened.db, requestOrgSync: () => {}, formulas: keeper }
    keeper.open(ctx)
    await keeper.settled()
    return { folder, index: join(root, 'index', DB_FILENAME), db: opened.db, ctx, keeper }
  }
  const writerOf = ({ folder, db, ctx, keeper }: Awaited<ReturnType<typeof invoices>>) =>
    new SnapshotWriter({
      folder,
      ctx: () => ctx,
      builds: () => snapshotsHere(folder, () => db),
      pending: () => false,
      siteIcons: () => ({}),
      formulas: (ids) => keeper.snapshotOf(ids),
    })
  const written = (folder: string) => JSON.parse(readFileSync(join(folder, '.aleph', 'snapshot.json'), 'utf8')) as GraphSnapshot
  const totalOf = (snapshot: GraphSnapshot, node: string) => present(snapshot.nodes[node]).fields?.filter((f) => f.field === TOTAL) ?? []
  const total = (text: string) => [{ field: TOTAL, values: [text] }]

  it('carries each holder’s value worked out, and leaves out what it held before', async () => {
    const opened = await invoices()
    // The index holds the 99 the file wrote, which Total no longer reads.
    const stale = `SELECT COUNT(*) FROM block_property_values v JOIN block_properties p ON p.id = v.property_id
      WHERE p.block_id = ? AND p.property_id = ? AND v.ref_block_id = ?`
    expect(opened.db.prepare(stale).pluck().get(INV1, TOTAL, id(34))).toBe(1)
    const writer = writerOf(opened)
    try {
      writer.saved()
      await writer.finish(10_000)
      const snapshot = written(opened.folder)
      expect(totalOf(snapshot, INV1)).toEqual(total('36'))
      // No Qty: 10 times empty is 0.
      expect(totalOf(snapshot, INV2)).toEqual(total('0'))
      // A node with a row of Total and no tag binding it: its Price of 7 times no Qty.
      expect(totalOf(snapshot, LOOSE)).toEqual(total('0'))
      // A node with no tag binding Total, and no row of it, has none.
      expect(totalOf(snapshot, LIST)).toEqual([])
      expect(snapshot.fields[TOTAL]?.name).toBe('Total')
      // The Note that is a formula: its node carries its result.
      expect(present(snapshot.nodes[NOTE1]).formula).toEqual({ value: '24' })
      expect(snapshotProblems(snapshot)).toEqual([])
    } finally {
      writer.close()
      opened.db.close()
    }
  })

  it('written with no time to wait, carries the values as the keeper’s columns hold them, and none before a first run', async () => {
    const opened = await invoices()
    const writer = writerOf(opened)
    try {
      // A switch before any run: no column is held, and no value is waited for.
      writer.saved()
      writer.flush()
      expect(totalOf(written(opened.folder), INV1)).toEqual([])
      writer.saved()
      await writer.finish(10_000)
      // After a run: the columns it left, and the node no column holds worked out alone.
      writer.saved()
      writer.flush()
      const snapshot = written(opened.folder)
      expect([INV1, INV2, LOOSE].map((node) => totalOf(snapshot, node))).toEqual([total('36'), total('0'), total('0')])
      expect(snapshotProblems(snapshot)).toEqual([])
    } finally {
      writer.close()
      opened.db.close()
    }
  })

  it('with no property asked, answers within the turn it is asked in', async () => {
    // A run of a workspace with no property set by a formula waits on nothing: a quit's
    // last snapshot must not wait for a turn of the loop, which a test's fake timers hold.
    const opened = await invoices()
    try {
      let answered: unknown = null
      void new ComputedReads().values(opened.ctx, []).then((values) => (answered = values))
      for (let i = 0; i < 10; i++) await Promise.resolve()
      expect(answered).toEqual([])
    } finally {
      opened.db.close()
    }
  })

  it('crosses to the snapshot’s thread as a column of texts, which writes what the main process does', async () => {
    const opened = await invoices()
    // The thread's TypeScript runs through tsx, by a shim that registers it.
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../snapshot-worker.ts')
    const thread = startSnapshotThread({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: opened.index,
      folder: opened.folder,
      db: () => opened.db,
    })
    const here = snapshotsHere(opened.folder, () => opened.db)
    const read = () => ({ ...written(opened.folder), writtenAt: 0 })
    try {
      const built = present(await thread.build())
      expect(await here.build()).toEqual(built)
      // The nodes are asked by their blocks' rowids; their ids stay with the build.
      expect(built.computedFields.map((f) => [f.def, f.rowids.length])).toEqual([[TOTAL, 3]])
      const computed = present(await new ComputedReads().values(opened.ctx, built.computedFields))
      expect(computed.map((c) => [...c.texts].sort())).toEqual([['0', '0', '36']])
      const worked = { formulas: new Map<string, SnapshotFormula>(), inline: new Map<string, SnapshotInline[]>(), computed }
      await here.write(new Map(), built.orgSha256, {}, new Map(), worked)
      const fromHere = read()
      await thread.write(new Map(), built.orgSha256, {}, new Map(), worked)
      expect(read()).toEqual(fromHere)
      expect([INV1, INV2, LOOSE].map((node) => totalOf(fromHere, node))).toEqual([total('36'), total('0'), total('0')])
      // A write takes the snapshot its build left: values asked of an earlier build are found by their nodes' rowids.
      const turned = computed.map((c) => ({ def: c.def, rowids: c.rowids.slice().reverse(), texts: [...c.texts].reverse() }))
      await thread.build()
      await thread.write(new Map(), built.orgSha256, {}, new Map(), { ...worked, computed: turned })
      expect(read()).toEqual(fromHere)
    } finally {
      thread.stop()
      opened.db.close()
    }
  })
})
