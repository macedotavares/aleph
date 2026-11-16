// What a connection can do (docs/plans/mcp-and-api.md, `connection-tools.ts`):
// its reads answer from Aleph's own; each write runs as its app, so a row it
// makes says so, and answers with the step a window keeps: its undo puts the
// workspace back, its redo makes the change again.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, PROJECT, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { applyStepOps, runTool, TOOLS } from './connection-tools.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-connection-tools-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const text = (id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const live = (id: string) => db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(id) !== undefined

describe('a connection', () => {
  it('lists every tool with a schema', () => {
    expect(TOOLS.map((t) => t.name)).toContain('add_rows')
    for (const t of TOOLS) expect(t.inputSchema['type']).toBe('object')
  })

  it('reads a node with its rows, and finds it by its words', async () => {
    const page = JSON.parse((await runTool(ctx(), 'Claude', 'read_node', { id: PROJECT })).text) as { text: string; rows: Array<{ id: string; text: string }> }
    expect(page.text).toBe('Project')
    expect(page.rows.map((r) => r.id)).toContain(STEP)
    const found = JSON.parse((await runTool(ctx(), 'Claude', 'search', { query: 'project' })).text) as Array<{ id: string }>
    expect(found.map((r) => r.id)).toContain(PROJECT)
  })

  it('makes rows as the app, and its step takes them away and brings them back', async () => {
    const answer = await runTool(ctx(), 'Claude', 'add_rows', { parent: HOME, rows: [{ text: 'First from Claude' }, { text: 'Second', tags: ['task'] }] })
    expect(answer.step?.label).toBe('Claude: 2 rows under Home')
    const made = db.prepare("SELECT id, origin FROM blocks WHERE content IN ('First from Claude', 'Second') ORDER BY content").all() as Array<{ id: string; origin: string }>
    expect(made.map((m) => m.origin)).toEqual(['mcp Claude', 'mcp Claude'])
    expect(serializeWorkspace(db)).toContain(':ORIGIN: mcp Claude')
    applyStepOps(ctx(), answer.step!.undo, null)
    expect(made.every((m) => !live(m.id))).toBe(true)
    applyStepOps(ctx(), answer.step!.redo, 'Claude')
    expect(made.every((m) => live(m.id))).toBe(true)
  })

  it("edits a row of yours, marking it, and its undo puts your text back", async () => {
    const answer = await runTool(ctx(), 'Claude', 'edit_row', { id: STEP, text: 'A step, said better' })
    expect(text(STEP)).toBe('A step, said better')
    expect(db.prepare('SELECT changed_by FROM blocks WHERE id = ?').pluck().get(STEP)).toBe('Claude')
    applyStepOps(ctx(), answer.step!.undo, null)
    expect(text(STEP)).toBe('A step')
  })

  it('ticks, moves and trashes, each undone exactly', async () => {
    const tick = await runTool(ctx(), 'Claude', 'tick', { id: STEP })
    expect(db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(STEP)).toBe('done')
    applyStepOps(ctx(), tick.step!.undo, null)
    expect(db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(STEP)).toBeNull()
    const move = await runTool(ctx(), 'Claude', 'move_row', { id: STEP, to: HOME })
    expect(db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(STEP)).toContain(HOME)
    applyStepOps(ctx(), move.step!.undo, null)
    expect(db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(STEP)).toEqual([PROJECT])
    const trash = await runTool(ctx(), 'Claude', 'trash_row', { id: STEP })
    expect(live(STEP)).toBe(false)
    applyStepOps(ctx(), trash.step!.undo, null)
    expect(live(STEP)).toBe(true)
  })

  it('refuses a tool it has not, and a write missing what it needs', async () => {
    await expect(runTool(ctx(), 'Claude', 'drop_tables', {})).rejects.toThrow('no tool named')
    await expect(runTool(ctx(), 'Claude', 'add_rows', { parent: HOME, rows: [] })).rejects.toThrow('rows are needed')
  })
})
