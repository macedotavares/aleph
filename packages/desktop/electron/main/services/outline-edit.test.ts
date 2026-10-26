// A gesture made at the key (P4, docs/plans/p4-instant-row-move.md) is the
// window's prediction of what the main process will hold: over the org
// writer's workspace and its random walk (`test-support/writer-workspace.ts`),
// Tab and Shift+Tab on random rows, each edit computed from the lists the
// window would hold (`indentEdit`, `outdentEdit`) and landed on them
// (`applyOutlineOps`), then applied here (`applyOutlineEdit`): every list
// read again equals the window's, row for row, facts included. And an edit
// whose rows have moved since, or that a write would put elsewhere, is
// refused whole, with nothing written.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import {
  applyOutlineOps,
  generateKeyBetween,
  indentEdit,
  LIBRARY_BLOCK_ID,
  listKey,
  outdentEdit,
  TAGS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  movesInsideItself,
  ROOT_BLOCK_ID,
  type BlockWithPlacement,
  type KeyEdit,
  type OutlineEdit,
} from '@aleph/shared'
import { HOME, PROJECT, SOURCE, STEP, TASK, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { applyOutlineEdit } from './outline-edit.js'
import { wrapperFor } from '../../../src/services/outline-edit.js'
import { getChildren } from './placements.js'
import { reconcileAllLibraryFiling } from './library-filing.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-outline-edit-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctxOf = (): Ctx => ({ db, requestOrgSync: () => {} })

/** Every list a window could hold: each parent's rows, as its read gives them. */
function everyList(ctx: Ctx): Map<string, BlockWithPlacement[]> {
  // In the order the blocks were made, so the seed walks one path every run.
  const parents = db
    .prepare('SELECT b.id FROM blocks b WHERE b.id IN (SELECT parent_id FROM placements) ORDER BY b.rowid')
    .pluck()
    .all() as string[]
  return new Map(parents.map((p) => [listKey(p), getChildren(ctx, p)]))
}

/** The lists after the edit, as the window lands them: the edit's on top of the rest, and the lists it read. */
function landed(before: Map<string, BlockWithPlacement[]>, made: KeyEdit): Map<string, BlockWithPlacement[]> {
  const held = new Map<string, readonly BlockWithPlacement[]>(before)
  for (const [key, rows] of made.lists) if (!held.has(key)) held.set(key, rows)
  const out = new Map(before)
  for (const [key, rows] of applyOutlineOps(held, made.edit.ops)) out.set(key, rows)
  // A list the window holds empty reads as none.
  for (const [key, rows] of out) if (rows.length === 0) out.delete(key)
  return out
}

/**
 * The rows a gesture changes elsewhere, which land with its change set and
 * the window leaves as they were: a clone made a wrapper takes a place from
 * its node, whose other rows count one place less and may stop being clones,
 * and the nodes its text links to count one mention less (a mention counts
 * each place of the text holding it).
 */
function elsewhere(edit: OutlineEdit, before: Map<string, BlockWithPlacement[]>): Set<string> {
  const out = new Set<string>()
  for (const op of edit.ops) {
    if (op.kind !== 'reify') continue
    out.add(op.canonicalId)
    const node = [...before.values()].flat().find((r) => r.block.id === op.canonicalId)
    for (const target of [...(node?.block.content ?? '').matchAll(/\[\[id:([^\]]+)\]/g)].map((m) => m[1]!)) out.add(target)
  }
  return out
}

/** Each list whose read differs from the window's: its rows, and what differs in each. */
function differences(window: Map<string, BlockWithPlacement[]>, read: Map<string, BlockWithPlacement[]>, leave: Set<string> = new Set()) {
  const out: Array<{ key: string; rows: unknown }> = []
  const kept = (rows: BlockWithPlacement[]) => rows.filter((r) => !leave.has(r.block.id))
  for (const key of new Set([...window.keys(), ...read.keys()])) {
    const w = kept(window.get(key) ?? [])
    const r = kept(read.get(key) ?? [])
    if (JSON.stringify(w) === JSON.stringify(r)) continue
    const rows: unknown[] = []
    for (let i = 0; i < Math.max(w.length, r.length); i++) {
      const a = w[i] as unknown as Record<string, unknown> | undefined
      const b = r[i] as unknown as Record<string, unknown> | undefined
      if (JSON.stringify(a) === JSON.stringify(b)) continue
      if (a === undefined || b === undefined || (a['placement'] as { id: string }).id !== (b['placement'] as { id: string }).id) {
        rows.push({ at: i, window: a?.['placement'], read: b?.['placement'] })
        continue
      }
      const fields = Object.keys({ ...a, ...b }).filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]))
      rows.push({ at: i, block: (b['block'] as { id: string }).id, fields: Object.fromEntries(fields.map((f) => [f, { window: a[f], read: b[f] }])) })
    }
    out.push({ key, rows })
  }
  return out
}

/** The ancestors of a parent, up its first placement, to tell an outline row from a configuration one. */
function ancestorsOf(id: string): string[] {
  const out: string[] = []
  let at: string | null = id
  for (let i = 0; at !== null && i < 64; i++) {
    out.push(at)
    at = (db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY rowid LIMIT 1').pluck().get(at) as string | null | undefined) ?? null
  }
  return out
}

/**
 * A row the window makes gestures at the key on (`OutlineItem`'s
 * `atKeyRow`, and the guards before it): under a plain, live parent of the
 * outline, outside the Library's top level, the Tags page, Properties and
 * the calendar's own rows.
 */
function outlineRow(row: BlockWithPlacement): boolean {
  // A year, a month or a day stays in the calendar: the walk moves them
  // anywhere, where the outline leaves them be (their rows are read-only).
  if (/^\d{4}(-\d{2}){0,2}( |$)/.test(row.block.content)) return false
  const parent = row.placement.parentId
  // The anchors are pages, the Library's top level files itself, and the
  // pins are the sidebar's.
  if (parent === null || parent === ROOT_BLOCK_ID || parent === LIBRARY_BLOCK_ID || parent === FAVORITES_BLOCK_ID) return false
  const up = ancestorsOf(parent)
  if (up.includes(TAGS_BLOCK_ID) || up.includes(PROPERTIES_BLOCK_ID)) return false
  const kind = db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(parent) as string | null
  if (kind !== null) return false
  // The calendar, its years and months hold the calendar's own rows.
  if (up.includes(DAYS_BLOCK_ID) && up.indexOf(DAYS_BLOCK_ID) <= 2) return false
  return db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(parent) === undefined
}

describe('a gesture made at the key', () => {
  it('lands in the window as the main process holds it, over the random walk', () => {
    const ctx = ctxOf()
    const random = seeded(0x9a7e)
    const { ops, at, pick } = walkOps(ctx, random)
    let made = 0
    let reified = 0
    const refusals: string[] = []
    for (let step = 0; step < 300; step++) {
      at.n = step
      // The walk's own step moves the workspace on.
      try {
        pick(ops)()
      } catch {
        // A step the services refuse writes nothing.
      }
      // The walk tags and moves blocks as the app never does (a calendar's
      // own), and can leave a node's filing behind: the load's repair pass
      // puts it right, so each gesture is predicted from a workspace that
      // holds the filing rule, as a user's does.
      reconcileAllLibraryFiling(db)
      const before = everyList(ctx)
      const rows = [...before.values()].flat().filter(outlineRow)
      // A few rows tried, until one takes the gesture at the key.
      let made_: KeyEdit | null = null
      for (let tries = 0; tries < 20 && made_ === null && rows.length > 0; tries++) {
        const row = pick(rows)
        const list = before.get(listKey(row.placement.parentId))!
        if (random() < 0.5) {
          const target = list[list.findIndex((r) => r.placement.id === row.placement.id) - 1]
          if (target === undefined) continue
          // Half the time the target is closed: the window holds no list of it.
          const targetRows = random() < 0.5 ? (before.get(listKey(target.block.id)) ?? []) : null
          made_ = indentEdit(row, target, targetRows, target.isClone === true ? wrapperFor(target) : undefined)
        } else {
          const parentId = row.placement.parentId!
          const parentRows = [...before.values()].flat().filter((r) => r.block.id === parentId && outlineRow(r))
          if (parentRows.length === 0) continue
          const parentRow = pick(parentRows)
          const emptiesWrapper = list.length === 1 && /^\[\[id:[^\]]+\](\[[^\]]*\])?\]$/.test(parentRow.block.content.trim())
          made_ = outdentEdit(row, parentRow, before.get(listKey(parentRow.placement.parentId))!, emptiesWrapper)
        }
        // The window's own check, on every list it holds (`landEdit`).
        if (made_ !== null && movesInsideItself(before, made_.edit.ops)) made_ = null
      }
      if (made_ === null) continue
      const { edit } = made_
      const window = landed(before, made_)
      try {
        applyOutlineEdit(ctx, edit)
      } catch (err) {
        // Refused: nothing written, and the window reads its lists back.
        refusals.push(`step ${step}: ${String(err)}`)
        expect(differences(before, everyList(ctx))).toEqual([])
        continue
      }
      made++
      if (edit.ops.some((op) => op.kind === 'reify')) reified++
      const diff = differences(window, everyList(ctx), elsewhere(edit, before))
      expect(diff, `step ${step}: ${JSON.stringify(edit)}`).toEqual([])
    }
    // The walk made gestures enough to hold the rule, and the window
    // foresaw every refusal.
    expect(refusals).toEqual([])
    expect(made).toBeGreaterThan(150)
    // Clones above met often enough to hold the clone rule's wrapper.
    expect(reified).toBeGreaterThan(5)
  })

  it('refuses an edit whose row moved since it was made, writing nothing', () => {
    const ctx = ctxOf()
    const step = getChildren(ctx, PROJECT).find((r) => r.block.id === STEP)!
    const edit: OutlineEdit = {
      ops: [{ kind: 'move', placementId: step.placement.id, blockId: STEP, from: { parentId: HOME, position: step.placement.position }, to: { parentId: HOME, position: 'zz' } }],
    }
    const before = everyList(ctx)
    expect(() => applyOutlineEdit(ctx, edit)).toThrow(/moved since/)
    expect(differences(before, everyList(ctx))).toEqual([])
  })

  it('refuses an edit a write would put elsewhere, writing nothing', () => {
    const ctx = ctxOf()
    const step = getChildren(ctx, PROJECT).find((r) => r.block.id === STEP)!
    // Onto a tag, a row goes into its Template (C2): not where the edit put it.
    const edit: OutlineEdit = {
      ops: [{
        kind: 'move',
        placementId: step.placement.id,
        blockId: STEP,
        from: { parentId: PROJECT, position: step.placement.position },
        to: { parentId: TASK, position: generateKeyBetween(null, null) },
      }],
    }
    const before = everyList(ctx)
    expect(() => applyOutlineEdit(ctx, edit)).toThrow()
    expect(differences(before, everyList(ctx))).toEqual([])
  })
})
