// A formula an app writes through a connection (backlog #2282): each tool
// that writes text makes one where typing the text would (`typed-formula.ts`),
// the app reads its value, its error, or that it is still being worked out,
// and the tools say where one goes. Reads of formulas made in the window are
// `connection-formula.test.ts`'s.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND } from '@aleph/shared'
import { HOME as INVOICES_HOME, INVOICES, Q } from '../../../test-support/invoice-workspace.js'
import { lateClock } from '../../../test-support/late-clock.js'
import { DIRECTOR, HOME, PROJECT, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { applyStepOps, GUIDE, runTool, TOOLS, type ToolAnswer } from './connection-tools.js'
import type { Ctx } from './context.js'
import { FormulaKeeper } from './formula-kept.js'
import type { LateOptions } from './formula-late.js'
import { applyOp } from './workspace-ops.js'

let dir: string
let db: Database

/** The index of a workspace's file, in place of the one open. */
function reopen(source: string): void {
  db.close()
  rmSync(dir, { recursive: true, force: true })
  start(source)
}

function start(source: string): void {
  dir = mkdtempSync(join(tmpdir(), 'aleph-connection-formula-writes-'))
  db = openDatabase(dir)
  loadWorkspace(db, source)
}

beforeEach(() => {
  start(SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** What read_node answers of a formula, and of a page holding one. */
interface Read {
  id: string
  text: string
  value?: string
  error?: { token: string; words: string }
  calculating?: true
  properties: Record<string, unknown[]>
  rows: Array<{ id: string; text: string; value?: string; calculating?: true }>
}

// An invented trip: a page of costs. The session's own change sets reach the
// keeper after each write, as the main process drains them once a call ends.
describe('a formula an app writes (backlog #2282)', () => {
  interface Made {
    parent: { id: string }
    made: Array<{ id: string; text: string; calculating?: true }>
  }
  const kindOf = (id: string) => db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(id) as string | null
  const contentOf = (id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
  const under = (id: string) => db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(id) as string[]

  const connected = async (late?: LateOptions) => {
    const changes = new ChangeSets(db)
    changes.install()
    const keeper = new FormulaKeeper(late === undefined ? {} : { late })
    const ctx: Ctx = { db, requestOrgSync: () => {}, formulas: keeper }
    keeper.open(ctx)
    await keeper.settled()
    changes.drain()
    const land = async () => {
      const body = changes.drain()
      if (body !== null) keeper.take(ctx, { ...body, results: [] })
      await keeper.settled()
    }
    const call = async (tool: string, args: Record<string, unknown>) => runTool(ctx, 'Claude', tool, args)
    const json = async <T>(tool: string, args: Record<string, unknown>) => JSON.parse((await call(tool, args)).text) as T
    /** One node added under `parent`, its change landed; its id. */
    const add = async (node: Record<string, unknown>, parent = PROJECT) => {
      const { made } = await json<Made>('add_nodes', { parent, nodes: [node] })
      await land()
      return made[0]?.id ?? ''
    }
    const step = (answer: ToolAnswer, way: 'undo' | 'redo') => applyStepOps(ctx, answer.step?.[way] ?? [], way === 'undo' ? null : 'Claude')
    return { ctx, keeper, land, call, json, add, read: (id: string) => json<Read>('read_node', { id }), step }
  }

  /** The index is what a load of the file it writes builds. */
  const loadsAlike = () => {
    const written = serializeWorkspace(db)
    const againDir = mkdtempSync(join(tmpdir(), 'aleph-connection-formula-again-'))
    const again = openDatabase(againDir)
    try {
      loadWorkspace(again, written)
      expect(serializeWorkspace(again)).toBe(written)
    } finally {
      again.close()
      rmSync(againDir, { recursive: true, force: true })
    }
    return written
  }

  it('becomes a formula as typing it does, sums the nodes before it, and reads as its value', async () => {
    const { json, call, land, read, step } = await connected()
    const trip =
      (await json<Made>('add_nodes', { parent: HOME, nodes: [{ text: 'Camping trip', children: [{ text: '12' }, { text: '8' }] }] })).made[0]?.id ?? ''
    await land()
    const answer = await call('add_nodes', { parent: trip, nodes: [{ text: '=sum(above)' }] })
    const sum = (JSON.parse(answer.text) as Made).made[0]
    // The answer comes before its value does, and says so; so does a read made at once.
    expect(sum).toMatchObject({ text: '=sum(above)', calculating: true })
    const id = sum?.id ?? ''
    expect(await read(id)).toMatchObject({ calculating: true })
    await land()
    expect(kindOf(id)).toBe(FORMULA_KIND)
    // Stored as the window stores it, last under the node it sums.
    expect(contentOf(id)).toBe('=SUM(ABOVE)')
    expect(under(trip).at(-1)).toBe(id)
    expect(await read(id)).toMatchObject({ text: '=SUM(ABOVE)', value: '20' })
    expect((await read(trip)).rows.at(-1)).toMatchObject({ id, value: '20' })
    expect(loadsAlike()).toContain(':KIND: formula')

    step(answer, 'undo')
    expect(under(trip)).toHaveLength(2)
    step(answer, 'redo')
    await land()
    expect(await read(id)).toMatchObject({ value: '20' })
  })

  it('reads as its error, with Aleph’s words', async () => {
    const { add, read } = await connected()
    const page = await read(await add({ text: 'Share =1/0' }))
    expect(page.error).toEqual({ token: '#DIV/0!', words: 'This formula divides by zero.' })
    expect(page.value).toBeUndefined()
    expect(page.calculating).toBeUndefined()
  })

  it('among several nodes and their child nodes, each by its own text', async () => {
    const { json, land, read } = await connected()
    const { made } = await json<Made>('add_nodes', {
      parent: PROJECT,
      nodes: [{ text: 'Costs', children: [{ text: 'Tent =800' }, { text: 'Food =2*60' }, { text: 'Total =SUM(ABOVE)' }] }, { text: 'Note: x = 5' }],
    })
    await land()
    expect(made.map((m) => [m.text, kindOf(m.id)])).toEqual([
      ['Costs', null],
      ['Tent =800', FORMULA_KIND],
      ['Food =2*60', FORMULA_KIND],
      ['Total =SUM(ABOVE)', FORMULA_KIND],
      ['Note: x = 5', null],
    ])
    expect((await read(made[0]?.id ?? '')).rows.map((r) => r.value)).toEqual(['800', '120', '920'])
  })

  it('stays text where typing leaves it text: as code, in a sentence, in a task, under a property', async () => {
    const { add, read } = await connected()
    const code = await add({ text: '~=SUM(ABOVE)~' })
    const texts = [
      code,
      await add({ text: 'Two tents make {=1+1} beds' }),
      await add({ text: '2+2=4' }),
      await add({ text: '=1+1', task: 'open' }),
      await add({ text: '=1+1' }, DIRECTOR),
    ]
    expect(texts.map(kindOf)).toEqual([null, null, null, null, null])
    expect(contentOf(code)).toBe('~=SUM(ABOVE)~')
    expect((await read(code)).calculating).toBeUndefined()
    loadsAlike()
  })

  it('by edit_node makes a plain node a formula and a formula plain again, each undone and redone with its kind', async () => {
    const { call, land, read, step } = await connected()
    const before = contentOf(STEP)
    const made = await call('edit_node', { id: STEP, text: 'Rent =800*12' })
    await land()
    expect(await read(STEP)).toMatchObject({ value: '9\u202f600' })
    step(made, 'undo')
    await land()
    expect([kindOf(STEP), contentOf(STEP)]).toEqual([null, before])
    step(made, 'redo')
    await land()
    expect(await read(STEP)).toMatchObject({ value: '9\u202f600' })

    // A formula given another formula stays one, whatever its name.
    await call('edit_node', { id: STEP, text: 'Rent (yearly) =800*2' })
    await land()
    expect(await read(STEP)).toMatchObject({ value: '1\u202f600' })

    const plain = await call('edit_node', { id: STEP, text: 'Groceries' })
    await land()
    expect([kindOf(STEP), contentOf(STEP)]).toEqual([null, 'Groceries'])
    expect((await read(STEP)).value).toBeUndefined()
    step(plain, 'undo')
    await land()
    expect([kindOf(STEP), contentOf(STEP)]).toEqual([FORMULA_KIND, 'Rent (yearly) =800*2'])
    loadsAlike()
  })

  it('in a property of numbers or text becomes a formula value, and reads as its result', async () => {
    reopen(INVOICES)
    const { add, call, land, read, step } = await connected()
    const loose = await add({ text: 'A lamp', properties: { Qty: '=2*3' } }, INVOICES_HOME)
    expect((await read(loose)).properties['Qty']).toEqual(['6'])
    const set = await call('set_property', { id: loose, property: 'Note', value: `=${Q}*10` })
    expect((await read(loose)).properties['Note']).toEqual([{ calculating: true }])
    await land()
    expect((await read(loose)).properties['Note']).toEqual(['60'])
    step(set, 'undo')
    await land()
    expect((await read(loose)).properties['Note'] ?? []).toEqual([])
    step(set, 'redo')
    await land()
    expect((await read(loose)).properties['Note']).toEqual(['60'])
    // A name before the = stays text in a value, as typed in its cell.
    await call('set_property', { id: loose, property: 'Note', value: 'Rent =800' })
    await land()
    expect((await read(loose)).properties['Note']).toContain('Rent =800')
    loadsAlike()
  })

  it('that is slow says so in a listing while it waits, and is worked out for a read of its own page', async () => {
    const time = lateClock()
    const { ctx, land, add, call, read } = await connected({
      clock: (work, ms) => time.late.clock(work, ms),
      get slow() {
        return time.late.slow
      },
    })
    const page = await add({ text: 'Costs', children: [{ text: '1' }, { text: '2' }] })
    const sum = await add({ text: '=SUM(ABOVE)' }, page)
    time.late.slow = -1
    // Its list is read by now: this evaluation is the one that times it.
    await call('edit_node', { id: sum, text: '=SUM(ABOVE)+0' })
    await land()
    await call('edit_node', { id: under(page)[0], text: '10' })
    await land()
    expect(ctx.formulas?.late.has(sum)).toBe(true)
    expect((await read(page)).rows.at(-1)).toMatchObject({ calculating: true })
    expect(await read(sum)).toMatchObject({ value: '12' })
    expect((await read(page)).rows.at(-1)).toMatchObject({ value: '12' })
  })

  it('is written as text by a caller that asks for no typing, as the backlog script is', () => {
    applyOp({ db, requestOrgSync: () => {} }, { op: 'add', parent: PROJECT, text: '=SUM(ABOVE)', id: 'fd000000-0000-4000-a000-0000000000f1' }, new Map())
    applyOp({ db, requestOrgSync: () => {} }, { op: 'text', id: STEP, text: '=1+1' }, new Map())
    expect([kindOf('fd000000-0000-4000-a000-0000000000f1'), kindOf(STEP)]).toEqual([null, null])
  })

  it('is told of where an app looks: how to write one, and that one summing a node’s child nodes goes last under it', () => {
    const add = TOOLS.find((t) => t.name === 'add_nodes')?.description ?? ''
    for (const words of [GUIDE, add]) {
      expect(words).toContain('=SUM(ABOVE)')
      expect(words).toContain('ABOVE covers the nodes before the formula under the same parent')
      expect(words).toContain('goes under that node, as its last child')
      expect(words).toContain('read_node gives its value')
    }
    expect(TOOLS.find((t) => t.name === 'edit_node')?.description).toContain('=SUM(ABOVE)')
  })
})
